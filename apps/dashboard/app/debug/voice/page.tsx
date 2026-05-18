import { getAllPatients } from "@/lib/patients";

import { VoiceDebugger } from "./voice-debugger";

export const metadata = {
  title: "Voice Debug · CareOps",
};

export const dynamic = "force-dynamic";

export default async function VoiceDebugPage() {
  const patients = (await getAllPatients()).map((p) => ({
    id: p.id,
    firstName: p.demographics.firstName,
    lastName: p.demographics.lastName,
    preferredLanguage: p.demographics.preferredLanguage,
    dateOfBirth: p.demographics.dateOfBirth,
    allergies: (p.allergies ?? []).map((a) => a.substance),
    problems: (p.problemList ?? []).map((c) => c.condition),
    phone: p.contact.phone,
  }));

  const defaultModel = process.env.OPENAI_REALTIME_MODEL ?? "gpt-realtime-2";
  const defaultVoice = process.env.OPENAI_REALTIME_VOICE ?? "marin";

  return (
    <main className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold">Voice Debug</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            In-browser tester for the voice agent. The OpenAI Realtime path
            talks to <code>{defaultModel}</code> directly over WebRTC and
            auto-detects the caller&apos;s language. LiveKit, Vapi, and
            AgentPhone are wired through the same VoiceProvider interface —
            switch the dropdown to see each one&apos;s status.
          </p>
        </header>
        <VoiceDebugger
          patients={patients}
          defaultModel={defaultModel}
          defaultVoice={defaultVoice}
        />
      </div>
    </main>
  );
}
