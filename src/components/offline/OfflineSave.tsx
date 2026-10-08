import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { downloadLessonForOffline } from "@/lib/offline/save-lesson";
import { getLesson } from "@/lib/offline/store";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

/** Save-for-offline (learners) and allow-offline switch (teachers). Server decides both. */
export function OfflineSave({ lessonId, courseId, kind, allowOffline, uid, onChanged }: { lessonId: string; courseId: string; kind: string; allowOffline: boolean; uid: string; onChanged: () => void }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { void getLesson(uid, lessonId).then((d) => setSaved(d?.lesson.offline_until ?? null)); }, [uid, lessonId]);
  const teach = useQuery({ queryKey: ["can-teach", courseId], queryFn: async () => !!(await supabase.rpc("can_teach_course", { _uid: uid, _course: courseId })).data });
  const dl = useMutation({ mutationFn: () => downloadLessonForOffline(lessonId), onSuccess: (until) => { setSaved(until); toast.success(th ? "บันทึกไว้ในเครื่องแล้ว" : "Saved for offline"); }, onError: (e) => toast.error(friendlyError(e, locale)) });
  const toggle = useMutation({
    mutationFn: async () => { const { error } = await supabase.from("lessons").update({ allow_offline: !allowOffline }).eq("id", lessonId); if (error) throw error; },
    onSuccess: onChanged, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (!["text", "pdf", "video"].includes(kind)) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {allowOffline && (saved
        ? <span className="text-xs text-muted-foreground">{th ? "เก็บในเครื่องแล้ว · หมดอายุ" : "Saved · expires"} {fmtBangkok(saved, locale)}</span>
        : <Button size="sm" variant="outline" onClick={() => dl.mutate()} disabled={dl.isPending}><Download className="mr-1 h-4 w-4" />{dl.isPending ? (th ? "กำลังดาวน์โหลด…" : "Downloading…") : (th ? "เก็บไว้เรียนออฟไลน์" : "Save offline")}</Button>)}
      {teach.data && (
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={allowOffline} onChange={() => toggle.mutate()} />{th ? "อนุญาตให้ผู้เรียนเก็บบทนี้ไว้ในเครื่อง" : "Allow offline copies"}</label>
      )}
    </div>
  );
}
