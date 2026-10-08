// Pure offline-sync rules (unit tested). The server is the authority:
// - every event has a unique client-generated event_id; the server stores (user_id, event_id) once, so re-sending is harmless;
// - completion is monotonic on the server (a completed lesson stays completed); progress takes the furthest value;
// - events older than the server window (7 days) or for lessons the user can no longer open are rejected and kept
//   on the device as "rejected" with the reason, never silently dropped or re-counted;
// - offline time is NOT credited as active study time (active time needs live heartbeats).

export const SERVER_EVENT_WINDOW_MS = 7 * 24 * 3600_000;
export const BATCH = 100;

export interface QueuedEvent {
  event_id: string;
  user_id: string;
  lesson_id: string;
  event_type: string;
  client_time: string;
  detail: Record<string, unknown>;
  status: "pending" | "rejected";
  reason?: string;
  attempts: number;
}

export interface ServerResult { accepted: number; duplicates: number; rejected: Array<{ i: number; code: string }> }

/** Retryable = transient; everything else the server rejected is final for that event. */
const RETRYABLE = new Set(["rate_limited", "temporarily_unavailable"]);

export function planBatch(queue: QueuedEvent[], userId: string, now = Date.now()) {
  const mine = queue.filter((e) => e.status === "pending" && e.user_id === userId).sort((a, b) => a.client_time.localeCompare(b.client_time));
  const expired = mine.filter((e) => now - Date.parse(e.client_time) > SERVER_EVENT_WINDOW_MS);
  const send = mine.filter((e) => !expired.includes(e)).slice(0, BATCH);
  return { send, expired };
}

/** After a successful RPC: which event ids leave the queue, which become rejected (with reason). */
export function applyResult(sent: QueuedEvent[], r: ServerResult) {
  const rejected = new Map<string, string>();
  const retry: string[] = [];
  for (const x of r.rejected ?? []) {
    const e = sent[x.i];
    if (!e) continue;
    if (RETRYABLE.has(x.code)) retry.push(e.event_id);
    else rejected.set(e.event_id, x.code);
  }
  const done = sent.filter((e) => !rejected.has(e.event_id) && !retry.includes(e.event_id)).map((e) => e.event_id);
  return { done, rejected, retry };
}

export function toWire(e: QueuedEvent) {
  return { event_id: e.event_id, lesson_id: e.lesson_id, event_type: e.event_type, client_time: e.client_time, detail: e.detail };
}

/** Actions that must never run without a live connection (also enforced server-side by needing the network). */
export const ONLINE_ONLY_PATHS = [/^\/checkout/, /^\/orders/, /^\/receipts/, /^\/quiz\//, /^\/attempt\//, /^\/assignment\//, /^\/admin/, /^\/certificates/, /^\/manage/, /^\/finance/, /^\/grades\//, /^\/requests/, /^\/ops/];
export const isOnlineOnly = (path: string) => ONLINE_ONLY_PATHS.some((r) => r.test(path));

export function isExpired(offlineUntil: string, now = Date.now()) { return Date.parse(offlineUntil) <= now; }
