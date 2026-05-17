export type Severity = "Mild" | "Moderate" | "Severe" | "N/A";
export type LabFlag = "Normal" | "High" | "Low" | "Critical";

export interface Allergy {
  substance: string;
  reaction: string;
  severity: Severity;
}

export interface Condition {
  condition: string;
  icd10: string;
  status: string;
  onsetDate: string;
}

export interface Medication {
  name: string;
  dose: string;
  frequency: string;
  route: string;
  prescribedFor: string;
  startDate: string;
  status: string;
}

export interface Vitals {
  recordedDate: string;
  heightCm: number;
  weightKg: number;
  bmi: number;
  bloodPressure: string;
  heartRate: number;
  respiratoryRate: number;
  temperatureC: number;
  oxygenSaturation: number;
}

export interface LabResult {
  test: string;
  value: number;
  unit: string;
  referenceRange: string;
  flag: LabFlag;
  date: string;
}

export interface Encounter {
  date: string;
  type: string;
  provider: string;
  chiefComplaint: string;
  summary: string;
}

export interface Immunization {
  vaccine: string;
  date: string;
}

export interface CallTranscriptTurn {
  speaker: string;
  text: string;
}

export interface CallTranscriptParticipant {
  role: string;
  name: string;
}

export interface CallTranscript {
  id: string;
  date: string;
  type: string;
  durationMinutes: number;
  participants: CallTranscriptParticipant[];
  dialogue: CallTranscriptTurn[];
}

export interface PatientDemographics {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  age: number;
  sex: string;
  gender: string;
  race: string;
  ethnicity: string;
  preferredLanguage: string;
  maritalStatus: string;
}

export interface Patient {
  id: string;
  mrn: string;
  demographics: PatientDemographics;
  contact: {
    phone: string;
    email: string;
    address: {
      street: string;
      city: string;
      state: string;
      zip: string;
    };
  };
  insurance: {
    provider: string;
    plan: string;
    memberId: string;
  };
  careTeam: {
    primaryCareProvider: string;
    specialists: string[];
  };
  allergies: Allergy[];
  problemList: Condition[];
  medications: Medication[];
  vitals: Vitals;
  labResults: LabResult[];
  encounters: Encounter[];
  immunizations: Immunization[];
  carePlan: string;
  chartNote: string;
  callTranscripts: CallTranscript[];
  /** "crowd" = registered via inbound demo call. Seed patients leave this undefined. */
  intakeSource?: "seed" | "crowd";
}

export interface CallTask {
  id: string;
  patientId: string;
  patientName: string;
  taskType: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "not_started" | "selected" | "calling" | "in_progress" | "needs_review" | "complete";
  hint: string;
  preferredLanguage: string;
}
