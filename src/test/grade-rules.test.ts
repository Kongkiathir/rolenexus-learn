import { describe, expect, it } from "vitest";
import { computeTotal, DEFAULT_ABSOLUTE, letterFor, parseScoreSheet, registrarCsv, validCutoffs, weightTotal, zScores } from "@/lib/grade-rules";

const comps = [
  { id: "m", name: "กลางภาค", weight: 40, max_score: 50 },
  { id: "f", name: "ปลายภาค", weight: 60, max_score: 100 },
];

describe("grade rules", () => {
  it("weights must total 100", () => {
    expect(weightTotal(comps)).toBe(100);
    expect(weightTotal([{ weight: 33.3 }, { weight: 33.3 }, { weight: 33.3 }])).toBe(99.9);
  });
  it("total = Σ score/max × weight", () => {
    expect(computeTotal(comps, { m: 45, f: 80 })).toBe(84);
    expect(computeTotal(comps, { m: 50 })).toBe(40);
  });
  it("absolute default cutoffs A≥80 … D≥50, else F", () => {
    expect(letterFor(80, DEFAULT_ABSOLUTE)).toBe("A");
    expect(letterFor(79.99, DEFAULT_ABSOLUTE)).toBe("B+");
    expect(letterFor(50, DEFAULT_ABSOLUTE)).toBe("D");
    expect(letterFor(49.99, DEFAULT_ABSOLUTE)).toBe("F");
  });
  it("curve z uses population SD; zero spread gives no z", () => {
    const r = zScores([84, 72, 39]);
    expect(r.mean).toBe(65);
    expect(r.z[0]!).toBeCloseTo(0.9986, 3);
    expect(zScores([70, 70]).z).toEqual([null, null]);
  });
  it("cutoffs must strictly descend", () => {
    expect(validCutoffs(DEFAULT_ABSOLUTE, [0, 100])).toBe(true);
    expect(validCutoffs({ ...DEFAULT_ABSOLUTE, B: 76 })).toBe(false);
    expect(validCutoffs({ ...DEFAULT_ABSOLUTE, A: 120 }, [0, 100])).toBe(false);
  });
  it("spreadsheet import flags bad rows and keeps good ones", () => {
    const sheet = [
      ["email", "ชื่อ", "กลางภาค", "ปลายภาค", "โบนัส"],
      ["A@x.th", "ก", 45, "80"],
      ["b@x.th", "ข", "abc", 120],
      ["zzz@x.th", "ค", 10, 10],
      ["a@x.th", "ก", 1, 1],
      [null, "ง", 1, 1],
      ["c@x.th", "จ", "", 70],
    ];
    const p = parseScoreSheet(sheet, comps, ["a@x.th", "b@x.th", "c@x.th"]);
    expect(p.rows).toEqual([
      { email: "a@x.th", component_id: "m", score: "45" },
      { email: "a@x.th", component_id: "f", score: "80" },
      { email: "c@x.th", component_id: "f", score: "70" },
    ]);
    expect(p.issues.map((i) => [i.row, i.code])).toEqual([[1, "unknown_column"], [3, "invalid_number"], [3, "out_of_range"], [4, "not_enrolled"], [5, "duplicate"], [6, "missing_email"]]);
    expect(parseScoreSheet([["name"]], comps, []).issues[0]?.code).toBe("no_header");
  });
  it("registrar CSV has BOM, header and neutralises formula injection", () => {
    const csv = registrarCsv([{ term: "1/2569", course_code: "ENG101", email: "a@x.th", full_name: "=cmd", total: 84, grade: "A", version: 1 }]);
    expect(csv.startsWith("\uFEFFterm,course_code,credits")).toBe(true);
    expect(csv).toContain(`"'=cmd"`);
  });
});
