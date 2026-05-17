import { describe, expect, it } from "vitest";

import { formatDate, formatPhone, initials } from "./format";

describe("formatDate", () => {
  it("formats a YYYY-MM-DD date in en-US short format", () => {
    expect(formatDate("2026-05-16")).toMatch(/May 1[56], 2026/);
  });

  it("formats an ISO timestamp", () => {
    expect(formatDate("2026-05-16T18:32:00Z")).toMatch(/May 1[67], 2026/);
  });

  it("passes through invalid input unchanged", () => {
    expect(formatDate("not-a-date")).toBe("not-a-date");
  });
});

describe("formatPhone", () => {
  it("formats a 10-digit US number", () => {
    expect(formatPhone("5555550148")).toBe("(555) 555-0148");
  });

  it("strips non-digits before formatting", () => {
    expect(formatPhone("555-555-0148")).toBe("(555) 555-0148");
    expect(formatPhone("(555) 555.0148")).toBe("(555) 555-0148");
  });

  it("returns the raw input when not 10 digits", () => {
    expect(formatPhone("555-0148")).toBe("555-0148");
    expect(formatPhone("+15555550148")).toBe("+15555550148");
  });
});

describe("initials", () => {
  it("returns uppercased first letters", () => {
    expect(initials("Harold", "Whitman")).toBe("HW");
    expect(initials("teresa", "alvarado")).toBe("TA");
  });

  it("handles single-character names", () => {
    expect(initials("A", "B")).toBe("AB");
  });

  it("handles empty strings without crashing", () => {
    expect(initials("", "")).toBe("");
    expect(initials("Harold", "")).toBe("H");
  });
});
