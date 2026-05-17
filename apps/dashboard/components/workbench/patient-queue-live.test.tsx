import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PatientQueueLive } from "./patient-queue-live";
import type { CallTask } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/components/workbench/queue-status-badge", () => ({
  QueueStatusBadge: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const task: CallTask = {
  id: "task-pt-0001",
  patientId: "pt-0001",
  patientName: "Emily Carter",
  taskType: "Appointment follow-up",
  priority: "normal",
  status: "not_started",
  hint: "Confirm appointment",
  preferredLanguage: "English",
};

describe("PatientQueueLive", () => {
  it("renders the seed queue without Supabase browser env", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");

    render(<PatientQueueLive initialTasks={[task]} selectedId="pt-0001" />);

    expect(screen.getByText("Emily Carter")).toBeTruthy();
  });
});
