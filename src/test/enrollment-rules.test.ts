import { describe, expect, it } from "vitest";
import { isActive, minutesLeft } from "@/lib/enrollment-rules";

describe("enrollment rules", () => {
  it("pending, confirmed and waitlisted are active; others are not", () => {
    expect(["pending", "confirmed", "waitlisted"].every((s) => isActive(s as any))).toBe(true);
    expect(["ineligible", "withdrawn", "cancelled"].some((s) => isActive(s as any))).toBe(false);
  });
  it("reservation countdown", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    expect(minutesLeft("2027-01-01T00:15:00Z", now)).toBe(15);
    expect(minutesLeft("2026-12-31T23:59:00Z", now)).toBe(0);
  });
});
