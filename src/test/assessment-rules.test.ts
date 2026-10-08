import { describe, expect, it } from "vitest";
import { buildQuestion, countBlanks, crossedWarnings, fmtClock, isAnswered, remainingSeconds, type QuestionDraft } from "@/lib/assessment-rules";

const base: QuestionDraft = { kind: "mcq", prompt: "Q", choices: [], correct: [], tf: true, accepted: "", blanks: "", left: [], right: [], pairs: {} };

describe("assessment rules", () => {
  it("uses the server clock offset for remaining time", () => {
    const now = Date.parse("2026-10-08T03:00:00Z");
    expect(remainingSeconds("2026-10-08T03:10:00Z", 0, now)).toBe(600);
    expect(remainingSeconds("2026-10-08T03:10:00Z", 60_000, now)).toBe(540); // client clock 1 min behind server
    expect(remainingSeconds("2026-10-08T02:00:00Z", 0, now)).toBe(0);
    expect(fmtClock(3725)).toBe("1:02:05");
    expect(fmtClock(59)).toBe("00:59");
  });
  it("fires 5-minute and 1-minute warnings once", () => {
    expect(crossedWarnings(301, 300)).toEqual([300]);
    expect(crossedWarnings(300, 299)).toEqual([]);
    expect(crossedWarnings(61, 60)).toEqual([60]);
    expect(crossedWarnings(400, 50)).toEqual([300, 60]);
  });
  it("validates question drafts like the server", () => {
    expect(buildQuestion({ ...base, choices: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct: [] })).toEqual({ error: "invalid_answer_key" });
    expect(buildQuestion({ ...base, choices: [{ id: "a", text: "1" }], correct: ["a"] })).toEqual({ error: "invalid_choices" });
    expect(buildQuestion({ ...base, kind: "fill", prompt: "[___] + [___]", blanks: "1" })).toEqual({ error: "invalid_blanks" });
    expect(buildQuestion({ ...base, kind: "fill", prompt: "[___] + [___]", blanks: "1|one\n2" })).toEqual({ content: {}, answer_key: { blanks: [["1", "one"], ["2"]] } });
    expect(buildQuestion({ ...base, kind: "matching", left: [{ id: "l1", text: "A" }, { id: "l2", text: "B" }], right: [{ id: "r1", text: "1" }], pairs: {} })).toEqual({ error: "invalid_matching" });
    expect(buildQuestion({ ...base, prompt: " " })).toEqual({ error: "prompt_required" });
    expect(countBlanks("a [___] b [___]")).toBe(2);
  });
  it("detects answered questions for the exam map", () => {
    expect(isAnswered("tf", { value: false })).toBe(true);
    expect(isAnswered("short", { text: "  " })).toBe(false);
    expect(isAnswered("fill", { blanks: ["1", ""] }, 2)).toBe(false);
    expect(isAnswered("matching", { pairs: { l1: "r1", l2: "r2" } }, 0, 2)).toBe(true);
  });
});
