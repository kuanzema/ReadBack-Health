"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCallSession } from "@/lib/call-session";
import { formatDate } from "@/lib/format";
import type { CallTranscript, CallTranscriptTurn, Patient } from "@/lib/types";

interface TranscriptPanelProps {
  patient: Patient;
}

const UTTERANCE_INTERVAL_MS = 1800;

export function TranscriptPanel({ patient }: TranscriptPanelProps) {
  const session = useCallSession();
  const isThisPatient = session.patientId === patient.id;
  const isLive = isThisPatient && session.status === "in_progress";

  // Remount the live subview on each new session so state resets cleanly and
  // no leftover interval/effect can leak utterances into the wrong call.
  if (isLive && session.sessionId) {
    return <LiveTranscript key={session.sessionId} patient={patient} />;
  }
  return <HistoricalTranscript patient={patient} />;
}

// ----------------------------------------------------- historical (idle) view

function HistoricalTranscript({ patient }: { patient: Patient }) {
  const historical = patient.callTranscripts[0];

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Most Recent Call</CardTitle>
          <Badge variant="outline" className="text-[10px]">
            {historical ? formatDate(historical.date) : "—"}
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {historical?.type ?? "No prior call on file"}
        </p>
      </CardHeader>
      <CardContent className="flex-1 min-h-0">
        {!historical ? (
          <div className="flex h-full items-center">
            <p className="text-sm text-muted-foreground">
              When a call starts, transcript will stream here in real time.
            </p>
          </div>
        ) : (
          <TranscriptList turns={historical.dialogue} patient={patient} live={false} />
        )}
      </CardContent>
    </Card>
  );
}

// ----------------------------------------------------- live (in_progress) view

function LiveTranscript({ patient }: { patient: Patient }) {
  const { publishUtterance, simulated } = useCallSession();
  const historical = patient.callTranscripts[0];
  const liveScript = useMemo(
    () => buildLiveScript(patient, historical),
    [patient, historical],
  );

  const [count, setCount] = useState(1);

  // Stream one new utterance every UTTERANCE_INTERVAL_MS. No setState in the
  // effect body — only inside the timer callback.
  useEffect(() => {
    if (liveScript.length <= 1) return;
    const t = window.setInterval(() => {
      setCount((c) => (c < liveScript.length ? c + 1 : c));
    }, UTTERANCE_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [liveScript.length]);

  // Publish the latest revealed turn to the CallSession so LiveContext can
  // semantic-search against it. Clear on unmount.
  useEffect(() => {
    const turn = liveScript[count - 1];
    if (!turn) return;
    const isPatient = turn.speaker.includes(patient.demographics.lastName);
    publishUtterance({
      speaker: turn.speaker,
      text: turn.text,
      isPatient,
      index: count - 1,
    });
  }, [count, liveScript, patient.demographics.lastName, publishUtterance]);

  useEffect(() => {
    return () => publishUtterance(null);
  }, [publishUtterance]);

  const liveTurns = liveScript.slice(0, count);

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Live Transcript</CardTitle>
          <Badge className="text-[10px]">
            <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-current align-middle" />
            streaming
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {simulated
            ? "Simulated live transcript (no AgentPhone agent provisioned yet)"
            : "Transcript streaming from AgentPhone"}
        </p>
      </CardHeader>
      <CardContent className="flex-1 min-h-0">
        <TranscriptList turns={liveTurns} patient={patient} live />
      </CardContent>
    </Card>
  );
}

// ----------------------------------------------------- shared list

function TranscriptList({
  turns,
  patient,
  live,
}: {
  turns: CallTranscriptTurn[];
  patient: Patient;
  live: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!live) return;
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns.length, live]);

  return (
    <ScrollArea className="h-full pr-4">
      <div ref={scrollRef} className="h-full">
        {turns.length === 0 ? (
          <p className="text-sm text-muted-foreground">Connecting…</p>
        ) : (
          <ul className="space-y-3">
            {turns.map((turn, i) => {
              const isPatient = turn.speaker.includes(patient.demographics.lastName);
              return (
                <li key={i} className="text-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {turn.speaker}
                  </p>
                  <p
                    className={
                      "mt-0.5 leading-snug " + (isPatient ? "text-foreground" : "text-muted-foreground")
                    }
                  >
                    {turn.text}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ScrollArea>
  );
}

function buildLiveScript(
  patient: Patient,
  historical: CallTranscript | undefined,
): CallTranscriptTurn[] {
  if (historical && historical.dialogue.length > 0) return historical.dialogue;
  const lastName = patient.demographics.lastName;
  return [
    { speaker: "Staff", text: `Hi, this is the scheduling team calling for ${patient.demographics.firstName}.` },
    { speaker: lastName, text: "Hello, this is them. Thanks for calling." },
    { speaker: "Staff", text: "I'm calling about your upcoming visit. Is now a good time?" },
    { speaker: lastName, text: "Yes, go ahead." },
  ];
}
