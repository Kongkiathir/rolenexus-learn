import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAccount } from "@/hooks/use-account";
import { WatchCoverage } from "@/lib/learning-tracker";
import { getVideoProgress, saveVideoProgress } from "@/lib/video-progress.functions";

export function useVideoProgress(lessonId: string, readOnly: boolean, video: RefObject<HTMLVideoElement | null>, coverage: RefObject<WatchCoverage>) {
  const { data: account } = useAccount();
  const uid = account?.profile?.id;
  const load = useServerFn(getVideoProgress);
  const save = useServerFn(saveVideoProgress);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["video-resume", uid, lessonId], enabled: !readOnly && !!uid,
    queryFn: () => load({ data: { lessonId } }), staleTime: 0 });
  const [percent, setPercent] = useState(0);
  const [position, setPosition] = useState(0);
  const [status, setStatus] = useState<"saved" | "saving" | "error" | "idle">("idle");
  const restored = useRef(false);
  const [ready, setReady] = useState(readOnly);
  const dirty = useRef(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  const snapshot = useRef<{ position: number; duration: number; ranges: number[][] } | null>(null);
  const resume = useCallback(() => {
    const v = video.current;
    if (readOnly || restored.current || !q.data || !v || !Number.isFinite(v.duration) || v.duration < 1) return;
    coverage.current.restore(q.data.ranges);
    coverage.current.reset();
    v.currentTime = Math.min(q.data.position, Math.max(0, v.duration - 0.25));
    restored.current = true;
    setReady(true);
    setPercent(coverage.current.pct(v.duration));
    setPosition(v.currentTime);
    setStatus(q.data.duration ? "saved" : "idle");
  }, [q.data, readOnly, video, coverage]);
  useEffect(resume, [resume]);

  const flush = useCallback(async () => {
    const v = video.current;
    if (v && Number.isFinite(v.duration) && v.duration >= 1) snapshot.current = { position: v.ended ? 0 : v.currentTime, duration: v.duration, ranges: coverage.current.ranges() };
    if (readOnly || !restored.current || !dirty.current || saving.current || !snapshot.current) return;
    const payload = { lessonId, ...snapshot.current };
    dirty.current = false;
    saving.current = true;
    if (mounted.current) setStatus("saving");
    try {
      await save({ data: payload });
      void qc.invalidateQueries({ queryKey: ["outline"] });
      if (mounted.current) setStatus("saved");
    } catch {
      dirty.current = true;
      if (mounted.current) setStatus("error");
    } finally { saving.current = false; }
  }, [lessonId, readOnly, video, coverage, save, qc]);
  const latestFlush = useRef(flush);
  latestFlush.current = flush;
  useEffect(() => {
    mounted.current = true;
    const interval = window.setInterval(() => void latestFlush.current(), 10000);
    const hide = () => { if (document.visibilityState === "hidden") void latestFlush.current(); };
    const leave = () => void latestFlush.current();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => {
      void latestFlush.current();
      mounted.current = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  const update = (v: HTMLVideoElement) => {
    if (readOnly || !restored.current) return;
    dirty.current = true;
    if (Number.isFinite(v.duration) && v.duration >= 1) snapshot.current = { position: v.ended ? 0 : v.currentTime, duration: v.duration, ranges: coverage.current.ranges() };
    setPosition(v.currentTime);
    setPercent(coverage.current.pct(v.duration));
  };
  return { percent, position, status, ready, loading: !readOnly && (!uid || q.isPending), error: q.error, retry: () => q.refetch(), resume, update, flush };
}