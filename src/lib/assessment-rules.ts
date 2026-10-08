// Pure client helpers for assessments. Scoring and time limits are decided by the server; these only shape UI.

export type QuestionKind = "mcq" | "tf" | "short" | "fill" | "matching";
export const KINDS: QuestionKind[] = ["mcq", "tf", "short", "fill", "matching"];
export const KIND_LABEL: Record<QuestionKind, { th: string; en: string }> = {
  mcq: { th: "ปรนัย (Multiple Choice)", en: "Multiple choice" },
  tf: { th: "ถูก/ผิด", en: "True/False" },
  short: { th: "ตอบสั้น", en: "Short answer" },
  fill: { th: "เติมคำ", en: "Fill in the blank" },
  matching: { th: "จับคู่", en: "Matching" },
};
export const DIFFICULTY_LABEL = {
  easy: { th: "ง่าย", en: "Easy" },
  medium: { th: "ปานกลาง", en: "Medium" },
  hard: { th: "ยาก", en: "Hard" },
} as const;
export const BLANK = "[___]";
export const AUTOSAVE_MS = 30_000;
export const WARN_AT_SECONDS = [300, 60] as const;

export function countBlanks(prompt: string): number {
  return prompt.split(BLANK).length - 1;
}
export function splitBlanks(prompt: string): string[] {
  return prompt.split(BLANK);
}

/** Remaining whole seconds using the server clock offset (serverNow - clientNow at fetch time). */
export function remainingSeconds(deadlineIso: string, offsetMs: number, clientNow = Date.now()): number {
  return Math.max(0, Math.floor((new Date(deadlineIso).getTime() - (clientNow + offsetMs)) / 1000));
}
export function fmtClock(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
/** Warning thresholds crossed between two ticks (each fires once). */
export function crossedWarnings(prevSec: number, nowSec: number): number[] {
  return WARN_AT_SECONDS.filter((t) => prevSec > t && nowSec <= t);
}

export type Answer = { choice?: string[]; value?: boolean; text?: string; blanks?: string[]; pairs?: Record<string, string> };
export function isAnswered(kind: QuestionKind, a: Answer | undefined, blanks = 0, leftCount = 0): boolean {
  if (!a) return false;
  switch (kind) {
    case "mcq": return (a.choice?.length ?? 0) > 0;
    case "tf": return typeof a.value === "boolean";
    case "short": return !!a.text?.trim();
    case "fill": return (a.blanks ?? []).filter((x) => x?.trim()).length === blanks && blanks > 0;
    case "matching": return Object.values(a.pairs ?? {}).filter(Boolean).length === leftCount && leftCount > 0;
  }
}

export type Choice = { id: string; text: string };
export type QuestionDraft = {
  kind: QuestionKind; prompt: string; choices: Choice[]; correct: string[]; tf: boolean;
  accepted: string; blanks: string; left: Choice[]; right: Choice[]; pairs: Record<string, string>;
};

/** Build content/answer_key for storage; returns an error code matching server validation names. */
export function buildQuestion(d: QuestionDraft): { content: object; answer_key: object } | { error: string } {
  const prompt = d.prompt.trim();
  if (!prompt) return { error: "prompt_required" };
  switch (d.kind) {
    case "mcq": {
      const choices = d.choices.map((c) => ({ id: c.id, text: c.text.trim() }));
      if (choices.length < 2 || choices.length > 10 || choices.some((c) => !c.text)) return { error: "invalid_choices" };
      const correct = d.correct.filter((id) => choices.some((c) => c.id === id));
      if (!correct.length) return { error: "invalid_answer_key" };
      return { content: { choices }, answer_key: { correct } };
    }
    case "tf": return { content: {}, answer_key: { value: d.tf } };
    case "short": {
      const accepted = d.accepted.split("\n").map((s) => s.trim()).filter(Boolean);
      if (!accepted.length || accepted.length > 20) return { error: "invalid_answer_key" };
      return { content: {}, answer_key: { accepted } };
    }
    case "fill": {
      const rows = d.blanks.split("\n").map((l) => l.split("|").map((s) => s.trim()).filter(Boolean)).filter((r) => r.length);
      if (countBlanks(prompt) < 1 || rows.length !== countBlanks(prompt)) return { error: "invalid_blanks" };
      return { content: {}, answer_key: { blanks: rows } };
    }
    case "matching": {
      const left = d.left.map((c) => ({ id: c.id, text: c.text.trim() }));
      const right = d.right.map((c) => ({ id: c.id, text: c.text.trim() }));
      if (left.length < 2 || left.length > 10 || right.length < left.length || [...left, ...right].some((c) => !c.text)) return { error: "invalid_matching" };
      const pairs: Record<string, string> = {};
      for (const l of left) {
        const r = d.pairs[l.id];
        if (!r || !right.some((x) => x.id === r)) return { error: "invalid_answer_key" };
        pairs[l.id] = r;
      }
      return { content: { left, right }, answer_key: { pairs } };
    }
  }
}

export type RubricRow = { id: string; criterion: string; description?: string; max_points: number };
export function rubricTotal(r: RubricRow[]): number {
  return r.reduce((s, x) => s + (Number(x.max_points) || 0), 0);
}
