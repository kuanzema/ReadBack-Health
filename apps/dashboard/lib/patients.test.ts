// patients.ts imports "server-only" which throws in a non-server context.
// We stub it out so the unit-under-test (deriveTask) can be imported cleanly.
import { vi } from "vitest";
vi.mock("server-only", () => ({}));

import { describe, expect, it } from "vitest";

import { deriveTask } from "./patients";
import type { Patient } from "./types";

function makePatient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: "pt-test",
    mrn: "MRN-00000",
    demographics: {
      firstName: "Test",
      lastName: "Patient",
      dateOfBirth: "1980-01-01",
      age: 45,
      sex: "female",
      gender: "female",
      race: "Other",
      ethnicity: "Not Hispanic or Latino",
      preferredLanguage: "English",
      maritalStatus: "Single",
    },
    contact: {
      phone: "555-0000",
      email: "t@example.com",
      address: { street: "1 Test", city: "T", state: "CA", zip: "00000" },
    },
    insurance: { provider: "Test", plan: "Test", memberId: "T" },
    careTeam: { primaryCareProvider: "Dr. T", specialists: [] },
    allergies: [],
    problemList: [],
    medications: [],
    vitals: {
      recordedDate: "2026-05-16",
      heightCm: 170,
      weightKg: 70,
      bmi: 24,
      bloodPressure: "120/80",
      heartRate: 70,
      respiratoryRate: 16,
      temperatureC: 36.6,
      oxygenSaturation: 99,
    },
    labResults: [],
    encounters: [],
    immunizations: [],
    carePlan: "",
    chartNote: "",
    callTranscripts: [],
    ...overrides,
  } as Patient;
}

describe("deriveTask", () => {
  it("defaults to follow-up call for patient with no flagged conditions", () => {
    const task = deriveTask(makePatient());
    expect(task.taskType).toBe("Follow-up call");
    expect(task.priority).toBe("normal");
    expect(task.hint).toBe("Routine check-in");
  });

  it("flags pregnancy as prenatal", () => {
    const task = deriveTask(
      makePatient({
        problemList: [
          {
            condition: "Pregnancy, 28 weeks gestation",
            icd10: "Z34.83",
            status: "Active",
            onsetDate: "2025-11-03",
          },
        ],
      }),
    );
    expect(task.taskType).toBe("Prenatal check-in");
  });

  it("flags stage 4 CKD as high-priority nephrology", () => {
    const task = deriveTask(
      makePatient({
        problemList: [
          {
            condition: "Chronic kidney disease, stage 4",
            icd10: "N18.4",
            status: "Active",
            onsetDate: "2024-08-15",
          },
        ],
      }),
    );
    expect(task.taskType).toBe("Nephrology follow-up");
    expect(task.priority).toBe("high");
    expect(task.hint).toBe("Dialysis planning discussion");
  });

  it("flags newly diagnosed diabetes as new diagnosis check-in", () => {
    const task = deriveTask(
      makePatient({
        problemList: [
          {
            condition: "Type 2 diabetes mellitus, newly diagnosed",
            icd10: "E11.9",
            status: "Active",
            onsetDate: "2026-03-30",
          },
        ],
      }),
    );
    expect(task.taskType).toBe("New diagnosis check-in");
  });

  it("flags HFrEF as high-priority cardiology", () => {
    const task = deriveTask(
      makePatient({
        problemList: [
          {
            condition: "Congestive heart failure (HFrEF)",
            icd10: "I50.22",
            status: "Active",
            onsetDate: "2021-06-04",
          },
        ],
      }),
    );
    expect(task.taskType).toBe("Cardiology follow-up");
    expect(task.priority).toBe("high");
  });

  it("flags ACL tear as surgical scheduling", () => {
    const task = deriveTask(
      makePatient({
        problemList: [
          {
            condition: "Anterior cruciate ligament tear, right knee",
            icd10: "S83.511A",
            status: "Active",
            onsetDate: "2026-03-22",
          },
        ],
      }),
    );
    expect(task.taskType).toBe("Surgical scheduling");
  });

  it("prepends language hint when not English", () => {
    const task = deriveTask(
      makePatient({
        demographics: { ...makePatient().demographics, preferredLanguage: "Spanish" },
      }),
    );
    expect(task.hint.startsWith("Spanish preferred —")).toBe(true);
    expect(task.preferredLanguage).toBe("Spanish");
  });

  it("uses most recent encounter as hint when no flagged condition", () => {
    const task = deriveTask(
      makePatient({
        encounters: [
          {
            date: "2026-05-01",
            type: "Primary care visit",
            provider: "Dr. T",
            chiefComplaint: "Annual physical",
            summary: "Healthy.",
          },
        ],
      }),
    );
    expect(task.hint).toBe("Annual physical");
  });

  it("builds a stable task id from patient id", () => {
    const task = deriveTask(makePatient({ id: "pt-0007" }));
    expect(task.id).toBe("task-pt-0007");
    expect(task.patientId).toBe("pt-0007");
  });

  it("starts in not_started status", () => {
    expect(deriveTask(makePatient()).status).toBe("not_started");
  });
});
