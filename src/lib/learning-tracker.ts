import { useCallback, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { enqueue, setActiveUser } from "@/lib/offline/store";
import { queueChanged, syncQueue } from "@/lib/offline/sync";

/** Client rules mirrored on the server (record_learning_events / learning_heartbeat). */
export const TRACKING = {
  heartbeatMs: 30_000,
  idleTimeoutMs: 5 * 60_000, // no input/media for 5 min => idle, heartbeat earns nothing
  flushMs: 15_000,
  videoCompletePct: 90, // share of the video actually played (seeking ahead does not count)
};

type EventType = "lesson_open" | "video_progress" | "video_complete" | "pdf_page" | "lesson_complete";

/** Tracks watched seconds; skipping ahead is not counted as watched. */
export class WatchCoverage {
  private seen = new Set<number>();
  private last: number | null = null;
  update(t: number) {
    if (this.last != null && t > this.last && t - this.last <= 2) {
      for (let s = Math.floor(this.last); s < Math.floor(t); s++) this.seen.add(s);
    }
    this.last = t;
  }
  reset() { this.last = null; }
  restore(ranges: number[][]) {
    for (const [a, b] of ranges) {
      if (a === undefined || b === undefined) continue;
      for (let s = a; s < b; s++) this.seen.add(s);
    }
  }
  ranges(): number[][] {
    const result: number[][] = [];
    for (const s of [...this.seen].sort((a, b) => a - b)) {
      const last = result[result.length - 1];
      if (last && last[1] === s) last[1] = s + 1;
      else result.push([s, s + 1]);
    }
    return result;
  }
  pct(duration: number) {
    if (!duration || !Number.isFinite(duration)) return 0;
    return Math.min(100, Math.round((this.seen.size / Math.floor(duration)) * 1000) / 10);
  }
}

export function isActive(now: number, lastInput: number, mediaPlaying: boolean) {
  return mediaPlaying || now - lastInput <= TRACKING.idleTimeoutMs;
}

/** Queue events in this account's IndexedDB (unique event_id) and sync when online; works the same offline. */
export async function trackEvent(uid: string, lessonId: string, type: EventType, detail: Record<string, unknown> = {}) {
  await enqueue(uid, [{ event_id: crypto.randomUUID(), lesson_id: lessonId, event_type: type, client_time: new Date().toISOString(), detail }]);
  queueChanged();
  if (navigator.onLine) void syncQueue(uid);
}

export function useLearningTracker(lessonId: string, enabled: boolean) {
  const lastInput = useRef(Date.now());
  const playing = useRef(false);
  const sent = useRef(new Set<string>());
  const uid = useRef<string | null>(null);

  const flush = useCallback(async () => { if (uid.current && navigator.onLine) await syncQueue(uid.current); }, []);

  const track = useCallback((type: EventType, detail: Record<string, unknown> = {}, onceKey?: string) => {
    if (!enabled) return;
    if (onceKey) { if (sent.current.has(onceKey)) return; sent.current.add(onceKey); }
    void (async () => {
      uid.current ??= (await supabase.auth.getSession()).data.session?.user.id ?? null;
      if (uid.current) { setActiveUser(uid.current); await trackEvent(uid.current, lessonId, type, detail); }
    })();
  }, [enabled, lessonId]);

  useEffect(() => {
    if (!enabled) return;
    const session = crypto.randomUUID();
    const mark = () => { lastInput.current = Date.now(); };
    const evs = ["pointerdown", "keydown", "scroll", "wheel", "touchstart", "mousemove"] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    track("lesson_open", {}, "open");
    // active time is credited only from live heartbeats; nothing is credited while offline
    const beat = () => { if (navigator.onLine) void supabase.rpc("learning_heartbeat", {
      _session: session, _lesson: lessonId, _visible: document.visibilityState === "visible",
      _active: isActive(Date.now(), lastInput.current, playing.current),
    }); };
    beat();
    const hb = window.setInterval(beat, TRACKING.heartbeatMs);
    const fl = window.setInterval(() => void flush(), TRACKING.flushMs);
    const vis = () => { if (document.visibilityState === "hidden") void flush(); };
    document.addEventListener("visibilitychange", vis);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, mark));
      document.removeEventListener("visibilitychange", vis);
      window.clearInterval(hb); window.clearInterval(fl);
      void flush();
    };
  }, [enabled, lessonId, flush, track]);

  const setPlaying = useCallback((p: boolean) => { playing.current = p; if (p) lastInput.current = Date.now(); }, []);
  return { track, flush, setPlaying };
}
