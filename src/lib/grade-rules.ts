// Gradebook rules shared by UI and tests. The database (gb_compute) is the authority for official
// results; these helpers mirror its formulas for previews/explanations and validate spreadsheets
// before they are sent (the server re-validates every row).

export const LETTERS = ["A", "B+", "B", "C+", "C", "D+", "D"] as const; // anything below D is F
export const LETTER_SCALE = [...LETTERS, "F"] as const;
export const SU_SCALE = ["S", "U"] as const;
export type Cutoffs = Record<(typeof LETTERS)[number], number>;

/** Provisional defaults — must be confirmed against university regulations. */
export const DEFAULT_ABSOLUTE: Cutoffs = { A: 80, "B+": 75, B: 70, "C+": 65, C: 60, "D+": 55, D: 50 };
export const DEFAULT_CURVE: Cutoffs = { A: 1.5, "B+": 1.0, B: 0.5, "C+": 0, C: -0.5, "D+": -1.0, D: -1.5 };

export const FORMULAS = {
  total: "คะแนนรวม = Σ (คะแนนที่ได้ ÷ คะแนนเต็ม) × น้ำหนัก%   (0–100)",
  absolute: "Absolute: ได้เกรดแรกที่ คะแนนรวม ≥ เกณฑ์ (A → D) ต่ำกว่า D = F",
  curve: "Curve: z = (คะแนนรวม − ค่าเฉลี่ย) ÷ SD (ส่วนเบี่ยงเบนมาตรฐานประชากรของผู้ลงทะเบียนที่ต้องมีผล) ได้เกรดแรกที่ z ≥ เกณฑ์ ต่ำกว่า D = F",
  su: "S/U: S เมื่อคะแนนรวม ≥ เกณฑ์ผ่าน มิฉะนั้น U",
};

export interface Component { id: string; name: string; weight: number; max_score: number }

export function weightTotal(cs: Pick<Component, "weight">[]) {
  return Math.round(cs.reduce((s, c) => s + Number(c.weight), 0) * 1000) / 1000;
}

export function computeTotal(cs: Component[], scores: Record<string, number | undefined>) {
  let t = 0;
  for (const c of cs) {
    const s = scores[c.id];
    if (s == null) continue;
    t += (Math.min(s, c.max_score) / c.max_score) * c.weight;
  }
  return Math.round(t * 100) / 100;
}

export function letterFor(value: number, cut: Cutoffs): string {
  for (const k of LETTERS) if (value >= cut[k]) return k;
  return "F";
}

export function zScores(totals: number[]) {
  const n = totals.length;
  if (!n) return { mean: null, sd: null, z: [] as Array<number | null> };
  const mean = totals.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { mean, sd, z: totals.map((t) => (sd > 0 ? (t - mean) / sd : null)) };
}

export function validCutoffs(cut: Partial<Cutoffs>, range?: [number, number]) {
  let prev = Infinity;
  for (const k of LETTERS) {
    const v = cut[k];
    if (v == null || !Number.isFinite(v) || v >= prev) return false;
    if (range && (v < range[0] || v > range[1])) return false;
    prev = v;
  }
  return true;
}

// ===== spreadsheet import =====
export type SheetCell = string | number | boolean | Date | null | undefined;
export type ImportIssue = { row: number; code: "missing_email" | "unknown_column" | "not_enrolled" | "invalid_number" | "out_of_range" | "duplicate" | "no_header"; detail?: string };
export interface ParsedImport {
  rows: Array<{ email: string; component_id: string; score: string }>;
  issues: ImportIssue[];
  matched: string[];
}

/**
 * Template: first column "email", one column per component name (exact match, case-insensitive).
 * Blank cells are skipped (they never overwrite existing scores).
 */
export function parseScoreSheet(sheet: SheetCell[][], components: Component[], enrolledEmails: string[]): ParsedImport {
  const issues: ImportIssue[] = [];
  const rows: ParsedImport["rows"] = [];
  if (!sheet.length) return { rows, issues: [{ row: 0, code: "no_header" }], matched: [] };
  const header = (sheet[0] ?? []).map((h) => String(h ?? "").trim());
  const emailCol = header.findIndex((h) => h.toLowerCase() === "email" || h === "อีเมล");
  if (emailCol < 0) return { rows, issues: [{ row: 1, code: "no_header", detail: "email" }], matched: [] };
  const byName = new Map(components.map((c) => [c.name.trim().toLowerCase(), c]));
  const cols: Array<{ idx: number; c: Component }> = [];
  header.forEach((h, idx) => {
    if (idx === emailCol || !h || /^(name|ชื่อ|ชื่อ-สกุล)$/i.test(h)) return;
    const c = byName.get(h.toLowerCase());
    if (c) cols.push({ idx, c });
    else issues.push({ row: 1, code: "unknown_column", detail: h });
  });
  const enrolled = new Set(enrolledEmails.map((e) => e.toLowerCase()));
  const seen = new Set<string>();
  sheet.slice(1).forEach((r, i) => {
    const rowNo = i + 2;
    if (r.every((x) => x == null || String(x).trim() === "")) return;
    const email = String(r[emailCol] ?? "").trim().toLowerCase();
    if (!email) { issues.push({ row: rowNo, code: "missing_email" }); return; }
    if (!enrolled.has(email)) { issues.push({ row: rowNo, code: "not_enrolled", detail: email }); return; }
    if (seen.has(email)) { issues.push({ row: rowNo, code: "duplicate", detail: email }); return; }
    seen.add(email);
    for (const { idx, c } of cols) {
      const raw = r[idx];
      if (raw == null || String(raw).trim() === "") continue;
      const n = typeof raw === "number" ? raw : Number(String(raw).trim().replace(",", "."));
      if (!Number.isFinite(n)) { issues.push({ row: rowNo, code: "invalid_number", detail: `${c.name}: ${String(raw)}` }); continue; }
      if (n < 0 || n > c.max_score) { issues.push({ row: rowNo, code: "out_of_range", detail: `${c.name}: ${n} (0–${c.max_score})` }); continue; }
      rows.push({ email, component_id: c.id, score: String(n) });
    }
  });
  return { rows, issues, matched: cols.map((x) => x.c.name) };
}

// ===== registrar export (provisional format until the registrar supplies its spec) =====
export const REGISTRAR_FORMAT = "RUS-REG-CSV v0 (ชั่วคราว รอสเปกจากงานทะเบียน)";
export const REGISTRAR_COLUMNS = ["term", "course_code", "credits", "email", "full_name", "total", "grade", "version", "published_at"] as const;
export type RegistrarRow = Record<(typeof REGISTRAR_COLUMNS)[number], string | number | null>;

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s;
}
export function registrarCsv(rows: Partial<RegistrarRow>[]) {
  const lines = [REGISTRAR_COLUMNS.join(","), ...rows.map((r) => REGISTRAR_COLUMNS.map((k) => csvCell(r[k])).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
