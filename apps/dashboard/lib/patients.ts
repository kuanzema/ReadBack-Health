import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  listCrowdPatients,
  rowToCallTask,
  rowToPatient,
  type CrowdPatientRow,
} from "@/lib/patient-store";
import type { CallTask, Patient } from "@/lib/types";

interface PatientsFile {
  _meta: {
    description: string;
    asOfDate: string;
    patientCount: number;
  };
  patients: Patient[];
}

let cache: PatientsFile | null = null;

function load(): PatientsFile {
  if (cache) return cache;
  const path = join(process.cwd(), "..", "..", "data", "patients.json");
  const raw = readFileSync(path, "utf8");
  cache = JSON.parse(raw) as PatientsFile;
  return cache;
}

/** Pre-seeded demo patients (10 rows from data/patients.json). */
export function getSeedPatients(): Patient[] {
  return load().patients;
}

/** Pre-seeded demo patient by id. */
export function getSeedPatient(id: string): Patient | undefined {
  return load().patients.find((p) => p.id === id);
}

/**
 * All patients — seed (JSON) + crowd intakes (Supabase). Async because crowd
 * data lives in Supabase and may grow during the demo as callers register.
 */
export async function getAllPatients(): Promise<Patient[]> {
  let crowd: CrowdPatientRow[] = [];
  try {
    crowd = await listCrowdPatients();
  } catch (err) {
    // Don't crash the dashboard if Supabase is unavailable during a demo —
    // we still want the seed patients to render.
    console.warn("[patients] listCrowdPatients failed, returning seed-only:", err);
  }

  return [...crowd.map(rowToPatient), ...getSeedPatients()];
}

export async function getPatient(id: string): Promise<Patient | undefined> {
  // Hot path: seed patients are always in memory.
  const seed = getSeedPatient(id);
  if (seed) return seed;

  // Crowd patients: look them up in the merged list.
  const all = await getAllPatients();
  return all.find((p) => p.id === id);
}

/**
 * Build the left-rail call queue. Crowd intakes appear at the top (most recent
 * first), then the original 10 seeded tasks. Each crowd row gets a "New patient
 * intake" task type via {@link rowToCallTask}.
 */
export async function getCallQueue(): Promise<CallTask[]> {
  let crowd: CrowdPatientRow[] = [];
  try {
    crowd = await listCrowdPatients();
  } catch (err) {
    console.warn("[patients] listCrowdPatients failed, returning seed-only queue:", err);
  }

  const seedTasks = load().patients.map(deriveTask);
  return [...crowd.map(rowToCallTask), ...seedTasks];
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
