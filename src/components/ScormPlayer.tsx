import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { createScormRuntime } from "@/lib/scorm-runtime";
import { scormLaunch } from "@/lib/content.functions";

/** Hosts a SCORM 1.2/2004 SCO in a same-origin iframe and exposes the runtime API on window. */
export function ScormPlayer({ lessonId, learner, readOnly }: { lessonId: string; learner: { id: string; name: string }; readOnly: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const launch = useServerFn(scormLaunch);
  const [saved, setSaved] = useState<string | null>(null);
  const runtime = useRef<ReturnType<typeof createScormRuntime> | null>(null);
  const q = useQuery({ queryKey: ["scorm-launch", lessonId], queryFn: () => launch({ data: { lessonId } }), staleTime: Infinity, gcTime: 0 });

  useEffect(() => {
    if (!q.data) return;
    const rt = createScormRuntime({
      version: q.data.version, saved: q.data.cmi ?? {}, learner, readOnly,
      commit: async (changed) => {
        const { data, error } = await supabase.rpc("scorm_commit", { _lesson: lessonId, _cmi: changed });
        if (error) throw error;
        setSaved(new Date().toLocaleTimeString(locale === "th" ? "th-TH" : "en-US"));
        if ((data as { completed?: boolean })?.completed) qc.invalidateQueries({ queryKey: ["outline"] });
      },
    });
    runtime.current = rt;
    const w = window as unknown as Record<string, unknown>;
    w["API"] = rt.api12; w["API_1484_11"] = rt.api2004;
    const flush = () => { void rt.flush(); };
    window.addEventListener("beforeunload", flush);
    return () => { flush(); window.removeEventListener("beforeunload", flush); delete w["API"]; delete w["API_1484_11"]; };
  }, [q.data, lessonId, learner, readOnly, locale, qc]);

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} />;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">SCORM {q.data!.version} · {q.data!.resumed ? (th ? "เรียนต่อจากครั้งก่อน" : "Resuming previous attempt") : (th ? "เริ่มครั้งแรก" : "First attempt")}
        {saved && ` · ${th ? "บันทึกล่าสุด" : "saved"} ${saved}`}{readOnly && ` · ${th ? "โหมดอ่านอย่างเดียว" : "read-only"}`}</p>
      <iframe title={q.data!.title} src={q.data!.url} className="h-[70vh] w-full rounded-lg border bg-background" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
    </div>
  );
}
