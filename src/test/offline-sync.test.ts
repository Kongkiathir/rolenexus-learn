// @vitest-environment node
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { allQueued, clearUserData, enqueue, getLesson, listLessons, saveLesson, getMeta } from "@/lib/offline/store";
import { syncQueue } from "@/lib/offline/sync";
import { applyResult, isOnlineOnly, planBatch, SERVER_EVENT_WINDOW_MS, type QueuedEvent } from "@/lib/offline/sync-rules";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const L = "33333333-3333-4333-8333-333333333333";
const ev = (id: string, ageMs = 0) => ({ event_id: id, lesson_id: L, event_type: "lesson_open", client_time: new Date(Date.now() - ageMs).toISOString(), detail: {} });

/** Fake server: stores (user,event_id) once like record_learning_events. */
function fakeServer(user: string) {
  const stored = new Set<string>();
  let calls = 0;
  let failNext = 0;
  const rpc = async (events: unknown[]) => {
    calls++;
    if (failNext > 0) { failNext--; throw new Error("network down"); }
    let accepted = 0, duplicates = 0;
    for (const e of events as Array<{ event_id: string }>) { const k = `${user}:${e.event_id}`; if (stored.has(k)) duplicates++; else { stored.add(k); accepted++; } }
    return { data: { accepted, duplicates, rejected: [] as Array<{ i: number; code: string }> }, error: null };
  };
  return { rpc, stored, calls: () => calls, failNext: (n: number) => { failNext = n; } };
}

beforeEach(async () => { await clearUserData(U1); await clearUserData(U2); });

describe("offline queue & sync", () => {
  it("the same event id is queued only once", async () => {
    await enqueue(U1, [ev("e1"), ev("e1"), ev("e2")]);
    await enqueue(U1, [ev("e1")]);
    expect((await allQueued(U1)).map((e) => e.event_id).sort()).toEqual(["e1", "e2"]);
  });

  it("repeated reconnects never count progress twice", async () => {
    const s = fakeServer(U1);
    await enqueue(U1, [ev("a"), ev("b"), ev("c")]);
    s.failNext(1); // connection drops during the first attempt
    expect((await syncQueue(U1, s.rpc, async () => U1)).ok).toBe(false);
    expect(await allQueued(U1)).toHaveLength(3); // nothing lost
    for (let i = 0; i < 5; i++) await syncQueue(U1, s.rpc, async () => U1); // flapping connection
    expect(s.stored.size).toBe(3);
    expect(await allQueued(U1)).toHaveLength(0);
    expect(await getMeta(U1, "last_sync")).toBeTruthy();
  });

  it("a lost response (server stored, client did not hear back) is resent harmlessly", async () => {
    const s = fakeServer(U1);
    await enqueue(U1, [ev("x")]);
    await s.rpc([ev("x")]); // server already has it
    const r = await syncQueue(U1, s.rpc, async () => U1);
    expect(r.ok).toBe(true);
    expect(s.stored.size).toBe(1);
  });

  it("concurrent sync calls run once", async () => {
    const s = fakeServer(U1);
    await enqueue(U1, [ev("p"), ev("q")]);
    await Promise.all([syncQueue(U1, s.rpc, async () => U1), syncQueue(U1, s.rpc, async () => U1), syncQueue(U1, s.rpc, async () => U1)]);
    expect(s.calls()).toBe(1);
    expect(s.stored.size).toBe(2);
  });

  it("never sends one account's queue under another account's session", async () => {
    const s = fakeServer(U2);
    await enqueue(U1, [ev("m")]);
    const r = await syncQueue(U1, s.rpc, async () => U2);
    expect(r).toMatchObject({ ok: false, error: "session_mismatch" });
    expect(s.calls()).toBe(0);
    expect(await allQueued(U1)).toHaveLength(1);
  });

  it("events older than the server window become rejected instead of being sent", async () => {
    const s = fakeServer(U1);
    await enqueue(U1, [ev("old", SERVER_EVENT_WINDOW_MS + 60_000), ev("new")]);
    const r = await syncQueue(U1, s.rpc, async () => U1);
    expect(r.expired).toBe(1);
    const left = await allQueued(U1);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ event_id: "old", status: "rejected", reason: "invalid_time" });
    expect([...s.stored]).toEqual([`${U1}:new`]);
  });

  it("server rejections are kept with their reason and not retried", () => {
    const sent = [{ event_id: "1" }, { event_id: "2" }, { event_id: "3" }] as QueuedEvent[];
    const r = applyResult(sent, { accepted: 1, duplicates: 0, rejected: [{ i: 1, code: "not_authorized" }, { i: 2, code: "rate_limited" }] });
    expect(r.done).toEqual(["1"]);
    expect([...r.rejected]).toEqual([["2", "not_authorized"]]);
    expect(r.retry).toEqual(["3"]);
  });

  it("batches only the current account's pending events, oldest first", () => {
    const q = [
      { event_id: "b", user_id: U1, status: "pending", client_time: "2026-10-08T02:00:00Z" },
      { event_id: "a", user_id: U1, status: "pending", client_time: "2026-10-08T01:00:00Z" },
      { event_id: "z", user_id: U2, status: "pending", client_time: "2026-10-08T00:00:00Z" },
      { event_id: "r", user_id: U1, status: "rejected", client_time: "2026-10-08T00:00:00Z" },
    ] as QueuedEvent[];
    expect(planBatch(q, U1, Date.parse("2026-10-08T03:00:00Z")).send.map((e) => e.event_id)).toEqual(["a", "b"]);
  });

  it("each account has separate storage and logout deletes only that account", async () => {
    const lesson = { lesson_id: L, course_id: L, course_title: "C", title: "T", kind: "text" as const, body: "x", media_mime: null, media_size: null, offline_until: new Date(Date.now() + 86400_000).toISOString(), packaged_at: "", saved_at: "" };
    await saveLesson(U1, lesson, null);
    await enqueue(U1, [ev("u1")]);
    expect(await listLessons(U2)).toHaveLength(0);
    expect(await allQueued(U2)).toHaveLength(0);
    await saveLesson(U2, lesson, null);
    await clearUserData(U1);
    expect(await listLessons(U1)).toHaveLength(0);
    expect(await allQueued(U1)).toHaveLength(0);
    expect(await listLessons(U2)).toHaveLength(1);
  });

  it("expired offline copies are removed, not shown", async () => {
    await saveLesson(U1, { lesson_id: L, course_id: L, course_title: "C", title: "T", kind: "text", body: "x", media_mime: null, media_size: null, offline_until: new Date(Date.now() - 1000).toISOString(), packaged_at: "", saved_at: "" }, null);
    expect(await getLesson(U1, L)).toBeNull();
    expect(await listLessons(U1)).toHaveLength(0);
  });

  it("payment, exams, permissions and certificates are online-only", () => {
    for (const p of ["/checkout", "/orders/1", "/quiz/1", "/attempt/1", "/admin", "/certificates", "/manage", "/finance"]) expect(isOnlineOnly(p)).toBe(true);
    for (const p of ["/dashboard", "/learn/1", "/catalog"]) expect(isOnlineOnly(p)).toBe(false);
  });
});
