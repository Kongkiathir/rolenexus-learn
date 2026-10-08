import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { allQueued, bumpAttempts, getMeta, markRejected, removeQueued, setMeta } from "./store";
import { applyResult, planBatch, toWire, type ServerResult } from "./sync-rules";

type Rpc = (events: unknown[]) => Promise<{ data: ServerResult | null; error: { message: string } | null }>;
const defaultRpc: Rpc = async (events) => {
  const { data, error } = await supabase.rpc("record_learning_events", { _events: events as never });
  return { data: data as ServerResult | null, error };
};

const listeners = new Set<() => void>();
let version = 0;
const notify = () => { version++; listeners.forEach((l) => l()); };
export const subscribeQueue = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const queueVersion = () => version;
export const queueChanged = notify;

const running = new Map<string, Promise<SyncReport>>();
export interface SyncReport { sent: number; rejected: number; expired: number; ok: boolean; error?: string }

/**
 * Send this account's pending events. Safe to call any number of times concurrently or after reconnects:
 * one run per account at a time, events are removed only after the server answered, and the server ignores repeats.
 */
export function syncQueue(uid: string, rpc: Rpc = defaultRpc, sessionUser?: () => Promise<string | null>): Promise<SyncReport> {
  const cur = running.get(uid);
  if (cur) return cur;
  const p = (async (): Promise<SyncReport> => {
    // never send one account's queue under another account's session
    const who = sessionUser ? await sessionUser() : (await supabase.auth.getSession()).data.session?.user.id ?? null;
    if (who !== uid) return { sent: 0, rejected: 0, expired: 0, ok: false, error: "session_mismatch" };
    let sent = 0, rejected = 0, expiredN = 0;
    for (let guard = 0; guard < 50; guard++) {
      const { send, expired } = planBatch(await allQueued(uid), uid);
      if (expired.length) { await markRejected(uid, new Map(expired.map((e) => [e.event_id, "invalid_time"]))); expiredN += expired.length; }
      if (!send.length) break;
      let res;
      try { res = await rpc(send.map(toWire)); } catch (e) { res = { data: null, error: { message: e instanceof Error ? e.message : "network" } }; }
      if (res.error || !res.data) { await bumpAttempts(uid, send.map((e) => e.event_id)); notify(); return { sent, rejected, expired: expiredN, ok: false, error: res.error?.message ?? "network" }; }
      const r = applyResult(send, res.data);
      await removeQueued(uid, r.done);
      if (r.rejected.size) await markRejected(uid, r.rejected);
      sent += r.done.length; rejected += r.rejected.size;
      if (r.retry.length) break;
    }
    await setMeta(uid, "last_sync", new Date().toISOString());
    notify();
    return { sent, rejected, expired: expiredN, ok: true };
  })().finally(() => running.delete(uid));
  running.set(uid, p);
  return p;
}

export function useOnline() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine,
    () => true,
  );
}

export function useQueueStatus(uid: string | null) {
  const v = useSyncExternalStore(subscribeQueue, queueVersion, () => 0);
  const [s, setS] = useState<{ pending: number; rejected: number; lastSync: string | null; reasons: Record<string, number> }>({ pending: 0, rejected: 0, lastSync: null, reasons: {} });
  useEffect(() => {
    if (!uid) return;
    let off = false;
    void (async () => {
      const q = await allQueued(uid);
      const reasons: Record<string, number> = {};
      for (const e of q) if (e.status === "rejected") reasons[e.reason ?? "rejected"] = (reasons[e.reason ?? "rejected"] ?? 0) + 1;
      const lastSync = (await getMeta<string>(uid, "last_sync")) ?? null;
      if (!off) setS({ pending: q.filter((e) => e.status === "pending").length, rejected: q.filter((e) => e.status === "rejected").length, lastSync, reasons });
    })();
    return () => { off = true; };
  }, [uid, v]);
  return s;
}
