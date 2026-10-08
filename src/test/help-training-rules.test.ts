import { describe, expect, it } from "vitest";
import { canVerify, sessionCounts, trainingCompliance, videoDurationOk } from "@/lib/help/training-rules";

const now = new Date("2026-10-08T05:00:00Z");
const past = "2026-10-01T09:00:00Z";
const future = "2026-11-01T09:00:00Z";
const att = (sid: string, n: number) => Array.from({ length: n }, () => ({ session_id: sid, attended: true }));

describe("training register", () => {
  it("admin needs 2 held sessions with at least 3 attendees each", () => {
    const s = [{ id: "1", audience: "admin" as const, status: "held", ends_at: past }, { id: "2", audience: "admin" as const, status: "held", ends_at: past }];
    expect(trainingCompliance("admin", s, [...att("1", 3), ...att("2", 2)], now)).toEqual({ counted: 1, need: 2, met: false });
    expect(trainingCompliance("admin", s, [...att("1", 3), ...att("2", 3)], now).met).toBe(true);
  });
  it("planned or future sessions never count as evidence", () => {
    expect(sessionCounts({ id: "1", audience: "admin", status: "planned", ends_at: past }, att("1", 5), now)).toBe(false);
    expect(sessionCounts({ id: "1", audience: "admin", status: "held", ends_at: future }, att("1", 5), now)).toBe(false);
  });
  it("instructor needs 2 held sessions", () => {
    const s = [{ id: "1", audience: "instructor" as const, status: "held", ends_at: past }];
    expect(trainingCompliance("instructor", s, att("1", 1), now).met).toBe(false);
  });
  it("how-to videos are at most 5 minutes", () => {
    expect(videoDurationOk(300)).toBe(true);
    expect(videoDurationOk(301)).toBe(false);
  });
  it("TOR item cannot be Verified without test result and evidence", () => {
    expect(canVerify({ requirement: "x", test_ref: "", evidence: "y" })).toBe(false);
    expect(canVerify({ requirement: "x", test_ref: "t", evidence: "y" })).toBe(true);
  });
});
