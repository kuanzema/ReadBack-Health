import { NextResponse } from "next/server";

import { listCrowdPatients } from "@/lib/patient-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await listCrowdPatients();
    return NextResponse.json({
      intakes: rows.map((r) => ({
        id: r.id,
        name: `${r.first_name} ${r.last_name}`,
        intake_at: r.intake_at ?? r.created_at ?? new Date().toISOString(),
        reason: r.intake_reason ?? "New patient intake",
        email: r.email,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    return NextResponse.json({ error: "fetch_failed", message }, { status: 502 });
  }
}
