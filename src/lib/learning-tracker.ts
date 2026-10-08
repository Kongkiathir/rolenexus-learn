import { useCallback, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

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
  pct(duration: number) {
    if (!duration || !Number.isFinite(duration)) return 0;
    return Math.min(100, Math.round((this.seen.size / Math.floor(duration)) * 1000) / 10);
  }
}

export function isActive(now: number, lastInput: number, mediaPlaying: boolean) {
  return mediaPlaying || now - lastInput <= TRACKING.idleTimeoutMs;
}

export function useLearningTracker(lessonId: string, enabled: boolean) {
  const queue = useRef<Array<Record<string, unknown>>>([]);
  const lastInput = useRef(Date.now());
  const playing = useRef(false);
  const sent = useRef(new Set<string>());

  const flush = useCallback(async () => {
    if (!queue.current.length) return;
    const batch = queue.current.splice(0, 100);
    const { error } = await supabase.rpc("record_learning_events", { _events: batch as never });
    if (error) queue.current.unshift(...batch); // retried with the same event_id => no duplicates
  }, []);

  const track = useCallback((type: EventType, detail: Record<string, unknown> = {}, onceKey?: string) => {
    if (!enabled) return;
    if (onceKey) { if (sent.current.has(onceKey)) return; sent.current.add(onceKey); }
    queue.current.push({ event_id: crypto.randomUUID(), lesson_id: lessonId, event_type: type, client_time: new Date().toISOString(), detail });
  }, [enabled, lessonId]);

  useEffect(() => {
    if (!enabled) return;
    const session = crypto.randomUUID();
    const mark = () => { lastInput.current = Date.now(); };
    const evs = ["pointerdown", "keydown", "scroll", "wheel", "touchstart", "mousemove"] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    track("lesson_open", {}, "open");
    const beat = () => supabase.rpc("learning_heartbeat", {
      _session: session, _lesson: lessonId, _visible: document.visibilityState === "visible",
      _active: isActive(Date.now(), lastInput.current, playing.current),
    });
    void beat();
    const hb = window.setInterval(() => void beat(), TRACKING.heartbeatMs);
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

  return { track, flush, setPlaying: (p: boolean) => { playing.current = p; if (p) lastInput.current = Date.now(); } };
}
