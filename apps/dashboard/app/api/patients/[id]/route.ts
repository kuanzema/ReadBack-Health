import { NextResponse, type NextRequest } from "next/server";

import { deleteCrowdPatient, logCallEvent } from "@/lib/patient-store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "missing_id" }, { status: 400 });
  }

  try {
    const deleted = await deleteCrowdPatient(id);
    if (!deleted) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    await logCallEvent(null, null, "patient_deleted", "Crowd intake deleted", {
      patient_id: deleted.id,
      first_name: deleted.first_name,
      last_name: deleted.last_name,
    });

    return NextResponse.json({ deleted: { id: deleted.id } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    const status = message.includes("Refusing to delete seed") ? 403 : 500;
    console.error("[/api/patients/[id] DELETE]", err);
    return NextResponse.json({ error: "delete_failed", message }, { status });
  }
}
