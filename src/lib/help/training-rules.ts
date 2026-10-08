// Training register compliance rules (TOR): only sessions that really took place count.
export const TRAINING_RULES = {
  admin: { minSessions: 2, minAttendeesPerSession: 3 },
  instructor: { minSessions: 2, minAttendeesPerSession: 1 },
  maxVideoSeconds: 300,
} as const;

export type SessionLite = { id: string; audience: "admin" | "instructor"; status: string; ends_at: string };
export type AttendeeLite = { session_id: string; attended: boolean | null };

export function attendedCount(sessionId: string, attendees: AttendeeLite[]) {
  return attendees.filter((a) => a.session_id === sessionId && a.attended === true).length;
}

/** A session counts only when held, already ended, and has enough attended participants. */
export function sessionCounts(s: SessionLite, attendees: AttendeeLite[], now = new Date()) {
  const rule = TRAINING_RULES[s.audience];
  return s.status === "held" && new Date(s.ends_at) <= now && attendedCount(s.id, attendees) >= rule.minAttendeesPerSession;
}

export function trainingCompliance(audience: "admin" | "instructor", sessions: SessionLite[], attendees: AttendeeLite[], now = new Date()) {
  const counted = sessions.filter((s) => s.audience === audience && sessionCounts(s, attendees, now)).length;
  const need = TRAINING_RULES[audience].minSessions;
  return { counted, need, met: counted >= need };
}

export function videoDurationOk(seconds: number) {
  return Number.isInteger(seconds) && seconds >= 1 && seconds <= TRAINING_RULES.maxVideoSeconds;
}

export const TOR_STATUS = {
  not_started: { th: "Not Started", cls: "bg-muted text-muted-foreground" },
  in_progress: { th: "In Progress", cls: "bg-accent text-accent-foreground" },
  blocked: { th: "Blocked", cls: "bg-destructive text-destructive-foreground" },
  verified: { th: "Verified", cls: "bg-primary text-primary-foreground" },
} as const;
export type TorStatus = keyof typeof TOR_STATUS;

/** Mirrors the database guard: Verified needs requirement, test result and evidence. */
export function canVerify(item: { requirement?: string | null; test_ref?: string | null; evidence?: string | null }) {
  return [item.requirement, item.test_ref, item.evidence].every((v) => !!v && v.trim().length > 0);
}
