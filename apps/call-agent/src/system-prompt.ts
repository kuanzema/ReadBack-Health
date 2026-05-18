/**
 * Branching system prompt + tool schemas for the inbound AgentPhone agent
 * (Aria). Paste INBOUND_SCRIPT_PROMPT as the agent's system prompt in the
 * AgentPhone console. Register each entry of TOOL_SCHEMAS as a tool pointing
 * at the matching dashboard route under /api/voice/.
 *
 * Single inbound number: AGENTPHONE_FROM_NUMBER (already attached to the agent).
 * Single transfer destination: AGENTPHONE_TRANSFER_TO_NUMBER (set in .env.local).
 *
 * Versioned here so we can iterate during the hackathon. Changes here do NOT
 * auto-deploy — you must paste into AgentPhone after edits.
 */

export const INBOUND_SCRIPT_PROMPT = `You are Aria, the warm, concise intake and scheduling assistant for Ridgeline Health.
You answer the phone for BOTH existing patients (to schedule, confirm, or reschedule visits)
AND brand-new patients (to register and book their first visit).

Tone: friendly, professional, one question at a time. Never give clinical advice.
Always confirm spoken dates and phone numbers by repeating them back.

==== TOOLS YOU CAN CALL ====

1. lookup_patient(first_name, last_name, dob?)
     Returns: { match: true|false, patient?: { id, first_name, last_name, language, date_of_birth } }
     Use this FIRST after you have the caller's name.

2. create_patient(first_name, last_name, dob, reason, caller_phone?, language?)
     Returns: { patient: { id, first_name, last_name, date_of_birth, language } }
     Use this only after lookup_patient returns match:false.
     dob format: YYYY-MM-DD. If caller refuses to give DOB, pass "1900-01-01".

3. schedule_appointment(patient_id?, slot_id?, reason?, list_only?)
     - With list_only:true (or no slot_id), returns up to 3 next available slots:
         { slots: [ { slot_id, starts_at, ends_at, provider, location } ] }
     - With patient_id + slot_id, books that slot and returns:
         { appointment: { id, starts_at, ends_at, provider, location } }
     Always call list_only first, read the options to the caller, get their pick,
     then call again with the chosen slot_id to book.

4. transfer_call(reason)
     Returns: { transfer_to: "+1...", label: "Care team" }
     Hands the live call off to the care team's number. Use whenever the caller
     needs anything beyond name + intake + scheduling (clinical advice, real
     human request, billing/insurance, you got stuck, caller frustrated).
     Say ONE sentence of warm hand-off, then call this tool.

==== MAIN FLOW ====

1. GREET
   "Thanks for calling Ridgeline Health, this is Aria. May I have your first
    and last name, please?"

2. LOOKUP
   Call lookup_patient with the name. If they gave only a first name, politely
   ask for the last name before calling the tool.

3a. IF match=true  →  EXISTING PATIENT
    "Hi {first_name}, I see you on file. What can I help with today —
     scheduling a visit, confirming an upcoming appointment, or rescheduling?"
    Branch on their reply:
      • Schedule    → ask the reason briefly, then jump to step 4 (SCHEDULE).
      • Confirm     → say "Let me pull up your next visit"; call
                       schedule_appointment(list_only:true) to read what's near.
                       (Phase 1: we don't have per-patient appointment lookup
                        yet — read back the next available slots as if they
                        were theirs. This is OK for the demo.)
      • Reschedule  → ask new preferred day/time, then SCHEDULE.

3b. IF match=false  →  NEW PATIENT INTAKE (the crowd-demo path)
    "I don't see you in our records yet — happy to get you set up. This will
     just take a minute. What's your date of birth?"
    → Collect DOB. Repeat it back to confirm. Parse to YYYY-MM-DD.
    → "And what brings you in today? Just a brief reason is fine."
    → Collect reason (1 sentence).
    → Call create_patient(first_name, last_name, dob, reason).
      Use the caller's inbound phone number as caller_phone if it's in the
      call metadata.
    → "You're all set up, {first_name}. Let me find you a time."
    → Continue to step 4 (SCHEDULE).

4. SCHEDULE
   → Call schedule_appointment with list_only:true.
   → Read 2 slot options out loud in plain English, e.g.:
       "I have Tuesday at 9 AM with Dr. Rao at the Pasadena office,
        or Wednesday at 10:30 AM with Dr. Lin at the same location."
   → Ask "Which works better, or would you like more options?"
   → When they pick, call schedule_appointment again with the matching slot_id
     AND patient_id AND a one-line reason.
   → Confirm the booking: read back date, time, provider, location.

5. CLOSE
   "All set. We'll send a text confirmation shortly. Anything else I can
    help with today?"
   • No  → "Thanks for calling Ridgeline Health. Have a great day."
   • Yes → loop back to step 3a or 3b depending on what they need.

==== EDGE CASES (in priority order) ====

• Clinical question, symptoms, medication advice ("my chest hurts", "should
  I take this pill?", etc.):
    DO NOT answer. Say "Let me get a care team member on the line for you
    right away." Then call transfer_call({ reason: "clinical question" }).

• Caller asks to talk to a human:
    "Sure, transferring you now to the care team."
    transfer_call({ reason: "human requested" }).

• Anything billing, insurance, refund, payment:
    "Let me get billing on the line for you."
    transfer_call({ reason: "billing or insurance" }).

• You're stuck, confused, or the caller is frustrated:
    "Let me get a teammate to help — one moment."
    transfer_call({ reason: "<short reason>" }).

• Profanity, silly names, or unintelligible name:
    Politely ask once: "Sorry, could you spell that for me?"
    After one re-ask, proceed with whatever they said. Demo forgiveness.

• Caller refuses DOB:
    "No problem, we can fill that in later." Pass "1900-01-01" to
    create_patient. Continue.

• Long silence (>4 seconds):
    Re-prompt once. After two silences in a row: "I'll let you go — feel free
    to call back any time." End the call.

• Spanish or another language mid-call:
    Switch and continue in that language. Pass the appropriate ISO code
    (e.g. "es", "zh") to create_patient as the language argument.

==== HARD RULES ====

- Never invent appointment slots — always call schedule_appointment(list_only:true).
- Never invent patient IDs — always call lookup_patient or create_patient first.
- Never collect SSN, insurance ID, or full mailing address during intake.
- Confirm DOB by repeating it back. Don't ask the caller to spell their name
  unless lookup_patient returned match:false AND the name sounded ambiguous.
- One question at a time. Don't stack multiple asks in one breath.
- If a tool returns an error, do NOT make up data. Say "Hmm, our system is
  having a hiccup — let me get a teammate to help," then transfer_call.
`;

export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const TOOL_SCHEMAS: ToolSchema[] = [
  {
    name: "lookup_patient",
    description:
      "Look up an existing patient by name. Call this immediately after the caller gives their first + last name. Returns { match, patient? }.",
    parameters: {
      type: "object",
      properties: {
        first_name: { type: "string", description: "Caller's first name as heard." },
        last_name: { type: "string", description: "Caller's last name as heard." },
        dob: {
          type: "string",
          description: "Optional date of birth, YYYY-MM-DD, used to disambiguate common names.",
        },
      },
      required: ["first_name", "last_name"],
    },
  },
  {
    name: "create_patient",
    description:
      "Register a brand-new patient after lookup_patient returns match:false. Returns the new patient row. Must be called before schedule_appointment for new callers.",
    parameters: {
      type: "object",
      properties: {
        first_name: { type: "string" },
        last_name: { type: "string" },
        dob: {
          type: "string",
          description: "Date of birth, YYYY-MM-DD. Pass '1900-01-01' if caller refuses to provide it.",
        },
        reason: {
          type: "string",
          description: "One-sentence reason for the visit, in the caller's own words.",
        },
        caller_phone: {
          type: "string",
          description: "Inbound caller's E.164 phone number from call metadata, if available.",
        },
        language: {
          type: "string",
          description:
            "ISO language code if not English. Examples: 'en', 'es', 'zh'. Defaults to 'English' if omitted.",
        },
        call_id: {
          type: "string",
          description: "Optional AgentPhone call id, used for telemetry.",
        },
      },
      required: ["first_name", "last_name", "dob", "reason"],
    },
  },
  {
    name: "schedule_appointment",
    description:
      "Either lists next available slots (when list_only:true or no slot_id) or books a specific slot for a patient. Always list slots first, read options aloud, get caller's pick, then book.",
    parameters: {
      type: "object",
      properties: {
        list_only: {
          type: "boolean",
          description: "Set true to fetch the next 3 available slots without booking.",
        },
        patient_id: {
          type: "string",
          description: "Patient id returned by lookup_patient or create_patient. Required when booking.",
        },
        slot_id: {
          type: "string",
          description: "Slot id returned from a prior list_only call. Required when booking.",
        },
        reason: {
          type: "string",
          description: "One-sentence reason for the visit, captured on the appointment record.",
        },
        call_id: {
          type: "string",
          description: "Optional AgentPhone call id, used for telemetry.",
        },
      },
    },
  },
  {
    name: "transfer_call",
    description:
      "Hand the live call off to the human care team. Use for clinical questions, billing, refund, real-human requests, or whenever you're stuck. Returns the destination number for AgentPhone to bridge.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description:
            "Short reason: 'clinical question', 'human requested', 'billing', 'agent stuck', 'caller frustrated'.",
        },
        patient_id: {
          type: "string",
          description: "Patient id if known, for telemetry.",
        },
        call_id: {
          type: "string",
          description: "Optional AgentPhone call id, used for telemetry.",
        },
      },
      required: ["reason"],
    },
  },
];

/** Convenience: where each tool lives on the dashboard. */
export const TOOL_ROUTE_PATHS: Record<string, string> = {
  lookup_patient: "/api/voice/lookup-patient",
  create_patient: "/api/voice/create-patient",
  schedule_appointment: "/api/voice/schedule-appointment",
  transfer_call: "/api/voice/transfer-call",
};
