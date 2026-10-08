import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, type Locale } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { APPEAL_STATUS } from "./gb-shared";
import type { GbCtx } from "./types";

export async function openEvidence(path: string) {
  const { data, error } = await supabase.storage.from("appeal-evidence").createSignedUrl(path, 120);
  if (error) { toast.error(error.message); return; }
  window.open(data.signedUrl, "_blank", "noopener");
}

export function AppealTimeline({ events, locale }: { events: Array<{ id: string; kind: string; note: string | null; created_at: string }>; locale: Locale }) {
  return (
    <ol className="ml-2 border-l pl-3 text-xs">
      {events.map((e) => (
        <li key={e.id} className="mb-1"><span className="font-medium">{APPEAL_STATUS[e.kind]?.[locale] ?? e.kind}</span> · {fmtBangkok(e.created_at, locale)}{e.note ? ` — ${e.note}` : ""}</li>
      ))}
    </ol>
  );
}

export function AppealsPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, isStaff } = ctx;
  const q = useQuery({
    queryKey: ["gbx", runId, "appeals"],
    queryFn: async () => {
      const a = await supabase.from("grade_appeals").select("*, grade_appeal_events(id, kind, note, created_at)").eq("run_id", runId).order("created_at", { ascending: false });
      if (a.error) throw a.error;
      const ids = [...new Set(a.data.map((x) => x.user_id))];
      const p = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
      return { appeals: a.data, names: Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name])) };
    },
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const review = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: string }) => {
      const { error } = await supabase.rpc("gb_review_appeal", { _id: id, _action: action, _note: notes[id] ?? "" });
      if (error) throw error;
    },
    onSuccess: (_d, v) => { setNotes({ ...notes, [v.id]: "" }); toast.success(th ? "บันทึกแล้ว" : "Saved"); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { appeals, names } = q.data!;
  if (!appeals.length) return <EmptyState message={th ? "ยังไม่มีคำขออุทธรณ์" : "No appeals"} />;
  return (
    <ul className="space-y-3">
      {appeals.map((a) => {
        const open = a.status === "submitted" || a.status === "under_review";
        const ev = [...(a.grade_appeal_events ?? [])].sort((x, y) => x.created_at.localeCompare(y.created_at));
        return (
          <li key={a.id} className="space-y-2 rounded-xl border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{names[a.user_id] ?? a.user_id.slice(0, 8)}</span>
              <Badge variant={a.status === "upheld" ? "default" : a.status === "rejected" ? "destructive" : "outline"}>{APPEAL_STATUS[a.status]?.[locale]}</Badge>
              <span className="text-xs text-muted-foreground">{fmtBangkok(a.created_at, locale)}</span></div>
            <p className="whitespace-pre-wrap">{a.reason}</p>
            {(a.evidence as Array<{ path: string; name?: string }>).map((f) => (
              <button key={f.path} type="button" className="mr-3 inline-flex items-center text-brand-ink hover:underline" onClick={() => openEvidence(f.path)}><Paperclip className="mr-1 h-3 w-3" />{f.name ?? f.path.split("/").pop()}</button>
            ))}
            <AppealTimeline events={ev} locale={locale} />
            {a.decision && <p><b>{th ? "ผลพิจารณา" : "Decision"}:</b> {a.decision}</p>}
            {isStaff && open && (
              <div className="space-y-2">
                <Textarea placeholder={th ? "ความเห็น / เหตุผลการพิจารณา" : "Comment / decision reason"} value={notes[a.id] ?? ""} maxLength={2000} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  {a.status === "submitted" && <Button size="sm" variant="outline" onClick={() => review.mutate({ id: a.id, action: "start_review" })}>{th ? "รับเรื่องพิจารณา" : "Start review"}</Button>}
                  <Button size="sm" variant="outline" onClick={() => review.mutate({ id: a.id, action: "comment" })}>{th ? "บันทึกความเห็น" : "Comment"}</Button>
                  <Button size="sm" onClick={() => review.mutate({ id: a.id, action: "uphold" })}>{th ? "รับคำอุทธรณ์" : "Uphold"}</Button>
                  <Button size="sm" variant="destructive" onClick={() => review.mutate({ id: a.id, action: "reject" })}>{th ? "ไม่รับ" : "Reject"}</Button>
                </div>
                <p className="text-xs text-muted-foreground">{th ? "หากรับคำอุทธรณ์และต้องเปลี่ยนเกรด ให้ส่งคำขอแก้ไขในแท็บผลทางการ โดยอ้างอิงคำอุทธรณ์นี้" : "If upheld and the grade changes, file a change request referencing this appeal"}</p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
