import { getAllPatients } from "@/lib/patients";
import { MemoryDebugger } from "./memory-debugger";

export const metadata = {
  title: "Supermemory Debug · CareOps",
};

export default async function DebugPage() {
  const patients = (await getAllPatients()).map((p) => ({
    id: p.id,
    name: `${p.demographics.firstName} ${p.demographics.lastName}`,
  }));

  const serverApiUrl =
    process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Supermemory Debug</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          End-to-end probe for the Supermemory integration: list, semantic search, and save.
        </p>
      </header>
      <MemoryDebugger
        patients={patients}
        serverApiUrl={serverApiUrl}
        publicApiUrl={publicApiUrl}
      />
    </main>
  );
}
