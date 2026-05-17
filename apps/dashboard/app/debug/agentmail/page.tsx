import { getAllPatients } from "@/lib/patients";
import { AgentMailDebugger } from "./agentmail-debugger";

export const metadata = {
  title: "AgentMail Debug · CareOps",
};

export default async function AgentMailDebugPage() {
  const patients = (await getAllPatients()).map((p) => ({
    id: p.id,
    name: `${p.demographics.firstName} ${p.demographics.lastName}`,
    email: p.contact.email ?? "",
    phone: p.contact.phone ?? "",
    language: p.demographics.preferredLanguage === "Spanish" ? "en" : "en",
  }));

  const publicFollowupUrl =
    process.env.NEXT_PUBLIC_FOLLOWUP_URL ?? "http://localhost:3002";
  const serverFollowupUrl =
    process.env.FOLLOWUP_URL ?? process.env.NEXT_PUBLIC_FOLLOWUP_URL ?? "http://localhost:3002";

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">AgentMail Debug</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          End-to-end probe for the follow-up service email path: health,
          send via AgentMail provider, optionally fall back to SMS via AgentPhone.
        </p>
      </header>
      <AgentMailDebugger
        patients={patients}
        publicFollowupUrl={publicFollowupUrl}
        serverFollowupUrl={serverFollowupUrl}
      />
    </main>
  );
}
