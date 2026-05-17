import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { CallTask, Patient } from "./types";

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

export function getAllPatients(): Patient[] {
  return load().patients;
}

export function getPatient(id: string): Patient | undefined {
  return load().patients.find((p) => p.id === id);
}

/**
 * Derive a fake call task for each patient based on their chart. Until Supabase
 * is wired up in Phase 2, this lets the queue feel real on first render.
 */
export function getCallQueue(): CallTask[] {
  return load().patients.map(deriveTask);
}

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
