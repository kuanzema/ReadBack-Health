import Link from "next/link";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = {
  title: "Debug · CareOps",
};

const tools: { title: string; description: string; href: string }[] = [
  {
    title: "Supermemory",
    description:
      "Health, fetch, search, and save probes against the Supermemory-backed API.",
    href: "/debug/supermemory",
  },
  {
    title: "AgentMail",
    description:
      "Send a templated follow-up email (or SMS via AgentPhone) through the follow-up service end-to-end.",
    href: "/debug/agentmail",
  },
  {
    title: "Voice",
    description:
      "Browser WebRTC tester for OpenAI gpt-realtime-2. Auto-detects language. LiveKit / Vapi / AgentPhone provider stubs prove the abstraction.",
    href: "/debug/voice",
  },
];

export default function DebugIndexPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Debug</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Internal probes and inspectors for verifying integrations end-to-end.
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        {tools.map((tool) => (
          <li key={tool.href}>
            <Link
              href={tool.href}
              className="block transition hover:ring-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 rounded-xl"
            >
              <Card className="h-full hover:bg-muted/30">
                <CardHeader>
                  <CardTitle>{tool.title}</CardTitle>
                  <CardDescription>{tool.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
