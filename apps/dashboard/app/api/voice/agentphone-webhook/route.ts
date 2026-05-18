import { NextResponse, type NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";

import { sendMessage } from "@/lib/agentmail";
import { bookAppointment, createCrowdPatient, logCallEvent } from "@/lib/patient-store";
import { getServerSupabase } from "@/lib/supabase/server";
import { fetchOfferedSlots, type OfferedSlot } from "@/lib/voice/offered-slots";

/**
 * AgentPhone post-call webhook receiver.
 *
 * Hosted-mode AgentPhone agents can't invoke tool calls during a live call, so
 * Aria collects intake verbally but can't write to Supabase mid-conversation.
 * This route runs AFTER the caller hangs up: it pulls the final transcript
 * from AgentPhone, extracts {first_name, last_name, email, reason} with a tiny
 * LLM call, then performs the same Supabase write + AgentMail confirmation
 * that the (now-unused) `create_patient` tool would have done.
 *
 * Registered against AgentPhone via POST /v1/agents/{id}/webhook. The webhook
 * URL goes into AGENTPHONE_WEBHOOK_URL and the secret AgentPhone returns at
 * registration goes into AGENTPHONE_WEBHOOK_SECRET.
 *
 * Idempotency: action_logs.call_session_id stores AgentPhone's callId; we
 * skip if we've already processed it (AgentPhone retries on 5xx).
 */

export const dynamic = "force-dynamic";

interface TranscriptTurn {
  role: string;
  content: string;
  createdAt?: string;
}

interface ExtractedIntake {
  first_name: string;
  last_name: string;
  email: string;
  reason: string;
  language: string;
  /** 1-indexed slot the caller picked, or null if they declined / unclear. */
  chosen_slot_index: number | null;
}

function extractCallId(event: unknown): string | null {
  if (!event || typeof event !== "object") return null;
  const e = event as Record<string, unknown>;
  const candidates: unknown[] = [
    e.callId,
    e.call_id,
    (e.call as Record<string, unknown> | undefined)?.id,
    (e.data as Record<string, unknown> | undefined)?.callId,
    (e.data as Record<string, unknown> | undefined)?.call_id,
    (e.data as Record<string, unknown> | undefined)?.id,
    (e.payload as Record<string, unknown> | undefined)?.callId,
    (e.payload as Record<string, unknown> | undefined)?.call_id,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.length > 0) return c;
  }
  return null;
}

function extractEventType(event: unknown): string {
  if (!event || typeof event !== "object") return "";
  const e = event as Record<string, unknown>;
  return String(e.type ?? e.event ?? e.eventType ?? e.event_type ?? "");
}

function verifySignature(
  rawBody: string,
  signatureHeader: string | null,
  timestamp: string | null,
): boolean {
  const secret = process.env.AGENTPHONE_WEBHOOK_SECRET;
  if (!secret) return true; // dev: allow unsigned events
  if (!signatureHeader) return false;
  const provided = signatureHeader.replace(/^sha256=/, "").trim();

  // Try a few canonical signing layouts; AgentPhone's docs are thin and the
  // common providers (Stripe, Svix, Twilio, AWS SNS) all pick a different one.
  const secretsToTry = [secret, secret.replace(/^whsec_/, "")];
  const payloadsToTry = [rawBody];
  if (timestamp) {
    payloadsToTry.push(`${timestamp}.${rawBody}`);
    payloadsToTry.push(`${timestamp}${rawBody}`);
  }

  for (const s of secretsToTry) {
    for (const p of payloadsToTry) {
      const expected = createHmac("sha256", s).update(p).digest("hex");
      if (provided.length !== expected.length) continue;
      try {
        const eq = timingSafeEqual(Buffer.from(provided, "hex"), Buffer.from(expected, "hex"));
        if (eq) return true;
      } catch {
        // fall through to next combination
      }
    }
  }
  return false;
}

async function alreadyProcessed(callId: string): Promise<string | null> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("action_logs")
    .select("patient_id")
    .eq("call_session_id", callId)
    .eq("action_type", "patient_created")
    .eq("status", "success")
    .limit(1)
    .maybeSingle();
  if (error) {
    console.warn("[agentphone-webhook] idempotency lookup failed:", error.message);
    return null;
  }
  return (data?.patient_id as string | null) ?? null;
}

async function fetchTranscript(callId: string): Promise<{
  transcript: TranscriptTurn[];
  fromNumber: string | null;
} | null> {
  const apiKey = process.env.AGENTPHONE_API_KEY;
  if (!apiKey) {
    console.error("[agentphone-webhook] AGENTPHONE_API_KEY missing");
    return null;
  }
  const res = await fetch(`https://api.agentphone.ai/v1/calls/${callId}/transcript`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
  });
  if (!res.ok) {
    console.warn(`[agentphone-webhook] transcript fetch ${callId} -> HTTP ${res.status}`);
    return null;
  }
  const body = (await res.json()) as {
    transcript?: TranscriptTurn[];
    fromNumber?: string;
  };
  return {
    transcript: body.transcript ?? [],
    fromNumber: body.fromNumber ?? null,
  };
}

async function extractIntakeFromTranscript(
  transcript: TranscriptTurn[],
  offeredSlots: OfferedSlot[],
): Promise<ExtractedIntake | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("[agentphone-webhook] OPENAI_API_KEY missing");
    return null;
  }
  const conversation = transcript
    .map((t) => `${t.role.toUpperCase()}: ${t.content.trim()}`)
    .join("\n");
  const slotMenu = offeredSlots.length
    ? offeredSlots.map((s, i) => `   ${i + 1}. ${s.pretty_label}`).join("\n")
    : "   (no slot was offered on this call)";

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "You extract structured patient intake from a phone call transcript between Aria (a Ridgeline Health intake agent) and a caller.",
            "Return ONLY a JSON object with this exact shape:",
            "{",
            '  "first_name": string (the caller\'s first name, empty if not captured),',
            '  "last_name": string (the caller\'s last name, empty if not captured),',
            '  "email": string (caller email, lowercased, no spaces, empty if not captured),',
            '  "reason": string (the caller\'s one-sentence reason for visit, empty if not captured. Symptoms / body-part complaints like "my back hurts" ARE valid reasons.),',
            '  "language": string (ISO code: "en", "es", "zh", etc. Default "en"),',
            '  "chosen_slot_index": integer 1 if the caller AGREED to the FIRST offered time, integer 2 if they DECLINED the first and AGREED to the SECOND (fallback) time. null if they declined both, never agreed, or no slot was offered.',
            "}",
            "",
            "The appointment slots Aria offered on this call (in order — slot 1 is the primary offer, slot 2 is offered only if the caller declined slot 1):",
            slotMenu,
            "",
            "Spoken emails like 'jon dot smith at gmail dot com' must be normalized to 'jon.smith@gmail.com'.",
            "Spelled-out emails like 'j-o-n at gmail' should be joined to 'jon@gmail.com'.",
            "If Aria read the email back letter-by-letter and the caller confirmed (\"yes\"), use Aria's readback.",
            "If a field was never captured, return an empty string for that field — do not invent.",
          ].join("\n"),
        },
        {
          role: "user",
          content: `Transcript:\n${conversation}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    console.warn(`[agentphone-webhook] openai extract -> HTTP ${res.status}`);
    return null;
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = data.choices?.[0]?.message?.content ?? "{}";
  let parsed: Partial<ExtractedIntake>;
  try {
    parsed = JSON.parse(raw) as Partial<ExtractedIntake>;
  } catch {
    console.warn("[agentphone-webhook] openai returned non-JSON:", raw.slice(0, 200));
    return null;
  }
  const rawSlot = parsed.chosen_slot_index;
  let chosenSlotIndex: number | null = null;
  if (typeof rawSlot === "number" && (rawSlot === 1 || rawSlot === 2)) {
    chosenSlotIndex = rawSlot;
  }
  return {
    first_name: (parsed.first_name ?? "").trim(),
    last_name: (parsed.last_name ?? "").trim(),
    email: (parsed.email ?? "").toLowerCase().trim(),
    reason: (parsed.reason ?? "").trim(),
    language: (parsed.language ?? "en").trim() || "en",
    chosen_slot_index: chosenSlotIndex,
  };
}

async function sendConfirmation(
  firstName: string,
  email: string,
  reason: string,
  bookedSlot: OfferedSlot | null,
): Promise<{ sent: boolean; messageId?: string; error?: string }> {
  const slotLine = bookedSlot
    ? `Appointment: ${bookedSlot.pretty_label}`
    : "Appointment: our front desk will text you with a few options shortly.";
  try {
    const res = await sendMessage({
      to: [email],
      subject: bookedSlot
        ? `Ridgeline Health — appointment confirmed for ${bookedSlot.pretty_label}`
        : "Ridgeline Health — we got your call",
      text: [
        `Hi ${firstName},`,
        "",
        "Thanks for calling Ridgeline Health. Here's what we have on file:",
        "",
        `Reason: ${reason}`,
        slotLine,
        "",
        bookedSlot
          ? "We'll see you then. If you need to reschedule, just reply to this email."
          : "If anything looks off, just reply to this email and we'll sort it out.",
        "",
        "— Ridgeline Health",
        "1280 Sequoia Ave, Suite 200, Pasadena, CA 91101",
      ].join("\n"),
    });
    return { sent: true, messageId: res.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    return { sent: false, error: message };
  }
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  const sig =
    request.headers.get("x-webhook-signature") ||
    request.headers.get("x-agentphone-signature") ||
    request.headers.get("agentphone-signature") ||
    request.headers.get("x-signature");
  const ts = request.headers.get("x-webhook-timestamp");

  if (!verifySignature(raw, sig, ts)) {
    // First-time debug: log every header + a sample of the body so we can
    // see what AgentPhone actually sends. Remove once we've confirmed the
    // signature scheme.
    const allHeaders: Record<string, string> = {};
    request.headers.forEach((v, k) => {
      allHeaders[k] = v;
    });
    console.warn("[agentphone-webhook] signature verification failed");
    console.warn("[agentphone-webhook] headers:", JSON.stringify(allHeaders));
    console.warn("[agentphone-webhook] body sample:", raw.slice(0, 500));
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventType = extractEventType(event);
  const callId = extractCallId(event);

  // Log every payload so we can iterate on the schema without re-deploying.
  console.log(
    "[agentphone-webhook] event",
    JSON.stringify({ eventType, callId, sample: typeof event === "object" ? Object.keys(event as object) : null }),
  );

  // We only act on call-ended-style events. Everything else (e.g. call.started,
  // call.in_progress, message.received) we ACK with 200 so AgentPhone doesn't retry.
  const isCallEnded =
    /(call[._-]?(ended|completed|complete|finished))|call\.end/i.test(eventType);
  if (!isCallEnded) {
    return NextResponse.json({ ok: true, skipped: "not a call-ended event", eventType });
  }
  if (!callId) {
    return NextResponse.json({ ok: true, skipped: "no call id in payload" });
  }

  const existing = await alreadyProcessed(callId);
  if (existing) {
    return NextResponse.json({ ok: true, skipped: "already processed", patient_id: existing });
  }

  const transcriptResult = await fetchTranscript(callId);
  if (!transcriptResult || transcriptResult.transcript.length === 0) {
    console.warn(`[agentphone-webhook] no transcript for ${callId} — skipping`);
    return NextResponse.json({ ok: true, skipped: "no transcript yet", call_id: callId });
  }

  // Re-fetch the same 2 slots the prompt offered (slot 1 = first pick,
  // slot 2 = fallback if the caller declines slot 1). The seed pool is
  // dense enough that the next-available slots stay stable across
  // sync → call → webhook within the demo window.
  let offeredSlots: OfferedSlot[] = [];
  try {
    offeredSlots = await fetchOfferedSlots(getServerSupabase(), { count: 2 });
  } catch (err) {
    console.warn("[agentphone-webhook] offered slots fetch failed:", err);
  }

  const intake = await extractIntakeFromTranscript(transcriptResult.transcript, offeredSlots);
  if (!intake || (!intake.first_name && !intake.last_name)) {
    console.warn(`[agentphone-webhook] could not extract name from ${callId}`);
    return NextResponse.json({ ok: true, skipped: "no name extracted", call_id: callId });
  }

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const cleanEmail = EMAIL_RE.test(intake.email) ? intake.email : null;
  const cleanReason = intake.reason || "Walk-in (reason not stated)";
  const cleanFirst = intake.first_name || "Unknown";
  const cleanLast = intake.last_name || "Caller";

  try {
    const row = await createCrowdPatient({
      first_name: cleanFirst,
      last_name: cleanLast,
      reason: cleanReason,
      email: cleanEmail,
      caller_phone: transcriptResult.fromNumber,
      language: intake.language || "English",
    });

    await logCallEvent(row.id, callId, "patient_created", "Crowd intake (post-call webhook)", {
      first_name: cleanFirst,
      last_name: cleanLast,
      reason: cleanReason,
      email: cleanEmail,
      via: "agentphone_webhook",
      event_type: eventType,
    });

    // Book the chosen slot, if any. We trust the LLM's index but fall back
    // gracefully if the row was already taken between sync and webhook.
    let bookedSlot: OfferedSlot | null = null;
    let bookingError: string | null = null;
    if (intake.chosen_slot_index && offeredSlots[intake.chosen_slot_index - 1]) {
      const candidate = offeredSlots[intake.chosen_slot_index - 1];
      try {
        await bookAppointment(candidate.id, row.id, cleanReason);
        bookedSlot = candidate;
        await logCallEvent(row.id, callId, "appointment_booked", "Slot booked", {
          slot_id: candidate.id,
          starts_at: candidate.starts_at,
          provider: candidate.provider_name,
          location: candidate.location_name,
          chosen_slot_index: intake.chosen_slot_index,
        });
      } catch (err) {
        bookingError = err instanceof Error ? err.message : "unknown";
        console.warn(
          `[agentphone-webhook] booking failed for ${row.id} slot ${candidate.id}:`,
          bookingError,
        );
      }
    }

    let confirmation: { sent: boolean; messageId?: string; error?: string } = {
      sent: false,
    };
    if (cleanEmail) {
      confirmation = await sendConfirmation(cleanFirst, cleanEmail, cleanReason, bookedSlot);
      if (confirmation.sent) {
        await logCallEvent(row.id, callId, "email_sent", "Confirmation email", {
          to: cleanEmail,
          message_id: confirmation.messageId,
          booked_slot_id: bookedSlot?.id ?? null,
        });
      } else {
        console.error(`[agentphone-webhook] mail send failed for ${row.id}:`, confirmation.error);
      }
    }

    return NextResponse.json({
      ok: true,
      patient_id: row.id,
      email: row.email,
      appointment: bookedSlot
        ? {
            slot_id: bookedSlot.id,
            starts_at: bookedSlot.starts_at,
            provider: bookedSlot.provider_name,
            location: bookedSlot.location_name,
          }
        : null,
      booking_error: bookingError,
      confirmation,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    console.error(`[agentphone-webhook] create failed for ${callId}:`, message);
    // Return 200 — we don't want AgentPhone retrying forever on a permanent error
    // (e.g. malformed transcript). Inspect logs to fix and re-trigger manually.
    return NextResponse.json({ ok: false, error: message, call_id: callId });
  }
}

// GET is handy for the "is this endpoint reachable" smoke test from AgentPhone's UI.
export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "agentphone-webhook",
    accepts: "POST application/json",
    notes:
      "Sends 200 on every successful processing step (including no-ops) so AgentPhone doesn't retry.",
  });
}
