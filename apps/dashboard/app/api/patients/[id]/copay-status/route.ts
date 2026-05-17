import { NextResponse, type NextRequest } from "next/server";

import { getLatestCopayStatusForPatient } from "@/lib/billing-store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "missing_id" }, { status: 400 });
  }

  try {
    const copay = await getLatestCopayStatusForPatient(id);
    return NextResponse.json({ copay });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    console.error("[/api/patients/[id]/copay-status GET]", err);
    return NextResponse.json(
      { error: "copay_status_failed", message },
      { status: 500 },
    );
  }
}
