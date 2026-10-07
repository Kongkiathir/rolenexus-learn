// Pure guest-preview rules (shared by server code and tests).

export const GUEST_COOKIE = "rus_guest";
export const CLAIM_GRACE_MS = 24 * 60 * 60 * 1000;

export interface GuestSessionRow {
  id: string;
  expires_at: string;
  claimed_by: string | null;
  created_at: string;
}

export function isSessionActive(s: GuestSessionRow, now = Date.now()) {
  return !s.claimed_by && new Date(s.expires_at).getTime() > now;
}

/**
 * A guest session may be merged into an account only when:
 * - the caller presents its secret token (proved by lookup via token hash),
 * - it was never claimed before,
 * - it is within the grace window after expiry.
 */
export function canClaim(s: GuestSessionRow | null, now = Date.now()): { ok: true } | { ok: false; error: string } {
  if (!s) return { ok: false, error: "no_session" };
  if (s.claimed_by) return { ok: false, error: "already_claimed" };
  if (new Date(s.expires_at).getTime() + CLAIM_GRACE_MS < now) return { ok: false, error: "too_old" };
  return { ok: true };
}

export function canViewMore(viewedIds: string[], lessonId: string, maxLessons: number) {
  return viewedIds.includes(lessonId) || viewedIds.length < maxLessons;
}
