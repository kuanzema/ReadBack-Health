import "server-only";

import {
  getPatientById,
  listAllPatients,
  rowToCallTask,
  rowToPatient,
  type PatientRow,
} from "@/lib/patient-store";
import type { CallTask, Patient } from "@/lib/types";

/**
 * All patients — seed + crowd intakes — pulled from Supabase. Ordering is
 * driven by {@link listAllPatients}: crowd intakes first (most recent), then
 * seed patients by id.
 */
export async function getAllPatients(): Promise<Patient[]> {
  try {
    const rows = await listAllPatients();
    return rows.map(rowToPatient);
  } catch (err) {
    console.warn("[patients] listAllPatients failed, returning empty list:", err);
    return [];
  }
}

export async function getPatient(id: string): Promise<Patient | undefined> {
  try {
    const row = await getPatientById(id);
    return row ? rowToPatient(row) : undefined;
  } catch (err) {
    console.warn(`[patients] getPatientById(${id}) failed:`, err);
    return undefined;
  }
}

/**
 * Build the left-rail call queue. Crowd intakes appear at the top with a
 * "New patient intake" task; seed patients get a derived task based on their
 * chart (see {@link deriveTask}).
 */
export async function getCallQueue(): Promise<CallTask[]> {
  let rows: PatientRow[] = [];
  try {
    rows = await listAllPatients();
  } catch (err) {
    console.warn("[patients] listAllPatients failed, returning empty queue:", err);
  }

  return rows.map((r) =>
    r.intake_source === "crowd" ? rowToCallTask(r) : deriveTask(rowToPatient(r)),
  );
}

/**
 * Derive a fake call task for each seeded patient based on their chart. Crowd
 * intakes use {@link rowToCallTask} instead — no chart yet.
 */
export function deriveTask(p: Patient): CallTask {
  const language = p.demographics.preferredLanguage;
  const conditions = p.problemList.map((c) => c.condition.toLowerCase());
  const recent = p.encounters[0];

  let taskType = "Follow-up call";
  let hint = "Routine check-in";
  let priority: CallTask["priority"] = "normal";

  if (conditions.some((c) => c.includes("pregnancy"))) {
    taskType = "Prenatal check-in";
    hint = `Prenatal visit follow-up`;
  } else if (conditions.some((c) => c.includes("cruciate ligament") || c.includes("acl tear"))) {
    taskType = "Surgical scheduling";
    hint = "Confirm pre-op instructions";
  } else if (conditions.some((c) => c.includes("kidney disease, stage 4"))) {
    taskType = "Nephrology follow-up";
    hint = "Dialysis planning discussion";
    priority = "high";
  } else if (conditions.some((c) => c.includes("newly diagnosed"))) {
    taskType = "New diagnosis check-in";
    hint = "Diabetes education follow-up";
  } else if (conditions.some((c) => c.includes("copd"))) {
    taskType = "COPD follow-up";
    hint = "Post-exacerbation check-in";
  } else if (conditions.some((c) => c.includes("heart failure"))) {
    taskType = "Cardiology follow-up";
    hint = "Weight + symptom review";
    priority = "high";
  } else if (conditions.some((c) => c.includes("asthma"))) {
    taskType = "Pediatric asthma check-in";
    hint = "Controller adherence";
  } else if (conditions.some((c) => c.includes("coronary artery"))) {
    taskType = "Cardiac rehab check-in";
    hint = "Post-MI rehab progress";
  } else if (recent) {
    hint = recent.chiefComplaint;
  }

  if (language && language !== "English") {
    hint = `${language} preferred — ${hint}`;
  }

  return {
    id: `task-${p.id}`,
    patientId: p.id,
    patientName: `${p.demographics.firstName} ${p.demographics.lastName}`,
    taskType,
    priority,
    status: "not_started",
    hint,
    preferredLanguage: language,
  };
}
