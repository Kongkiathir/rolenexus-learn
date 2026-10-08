import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const AUD: Record<string, { th: string; en: string }> = {
  course: { th: "ทั้งรายวิชา", en: "Course" }, run: { th: "รอบการสอน", en: "Run" }, faculty: { th: "ทั้งคณะ", en: "Faculty" }, all: { th: "ทั้งมหาวิทยาลัย", en: "Everyone" },
};
const ROLE: Record<string, { th: string; en: string }> = { all: { th: "ทุกคน", en: "Everyone" }, learner: { th: "ผู้เรียน", en: "Learners" }, staff: { th: "บุคลากร", en: "Staff" } };

export interface ComposeScope { audiences: Array<"course" | "run" | "faculty" | "all">; courseId?: string; runs?: Array<{ id: string; term: string }>; faculties?: Array<{ id: string; name_th: string }> }

export function AnnouncementComposer({ scope, onDone }: { scope: ComposeScope; onDone: () => void }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [f, setF] = useState({ audience: scope.audiences[0] ?? "course", run: "", faculty: "", role: "all", title: "", body: "", when: "" });
  const m = useMutation({
    mutationFn: async () => {
      if (f.title.trim().length < 3) throw new Error(th ? "หัวข้ออย่างน้อย 3 ตัวอักษร" : "Title ≥ 3 chars");
      if (!f.body.trim()) throw new Error(th ? "กรุณาพิมพ์เนื้อหา" : "Body required");
      if (f.audience === "run" && !f.run) throw new Error(th ? "เลือกรอบการสอน" : "Pick run");
      if (f.audience === "faculty" && !f.faculty) throw new Error(th ? "เลือกคณะ" : "Pick faculty");
      const publish = f.when ? new Date(f.when + ":00+07:00").toISOString() : null;
      const { error } = await supabase.rpc("post_announcement", {
        _audience: f.audience, _course: (scope.courseId ?? null) as string, _run: (f.run || null) as string, _faculty: (f.faculty || null) as string,
        _role: f.role, _title: f.title, _body: f.body, _publish_at: publish as string,
      });
      if (error) throw error;
      return !!publish;
    },
    onSuccess: (scheduled) => { toast.success(scheduled ? (th ? "ตั้งเวลาประกาศแล้ว (ส่งภายใน 1 ชั่วโมงหลังเวลาที่กำหนด)" : "Scheduled") : (th ? "ประกาศแล้ว" : "Published")); setF({ ...f, title: "", body: "", when: "" }); onDone(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <form className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div><Label>{th ? "กลุ่มเป้าหมาย" : "Audience"}</Label><select className={sel} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value as typeof f.audience })}>{scope.audiences.map((a) => <option key={a} value={a}>{AUD[a]![locale]}</option>)}</select></div>
      {f.audience === "run" && <div><Label>{th ? "รอบการสอน" : "Run"}</Label><select className={sel} value={f.run} onChange={(e) => setF({ ...f, run: e.target.value })}><option value="">—</option>{scope.runs?.map((r) => <option key={r.id} value={r.id}>{r.term}</option>)}</select></div>}
      {f.audience === "faculty" && <div><Label>{th ? "คณะ" : "Faculty"}</Label><select className={sel} value={f.faculty} onChange={(e) => setF({ ...f, faculty: e.target.value })}><option value="">—</option>{scope.faculties?.map((x) => <option key={x.id} value={x.id}>{x.name_th}</option>)}</select></div>}
      <div><Label>{th ? "ส่งถึง" : "Recipients"}</Label><select className={sel} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v[locale]}</option>)}</select></div>
      <div><Label>{th ? "ตั้งเวลาเผยแพร่ (เว้นว่าง = ทันที)" : "Publish at (blank = now)"}</Label><Input type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></div>
      <div className="sm:col-span-2"><Label>{th ? "หัวข้อ" : "Title"}</Label><Input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div className="sm:col-span-2"><Label>{th ? "เนื้อหา" : "Body"}</Label><Textarea value={f.body} maxLength={10000} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
      <div className="sm:col-span-2"><Button type="submit" disabled={m.isPending}>{th ? "ประกาศ" : "Publish"}</Button>
        <span className="ml-3 text-xs text-muted-foreground">{th ? "แจ้งในระบบทันทีตามการตั้งค่าของผู้รับ · อีเมล/Web Push บันทึกว่ายังไม่ส่ง (ยังไม่เชื่อมผู้ให้บริการ)" : "In-app now; email/push recorded as not sent (not connected)"}</span></div>
    </form>
  );
}

export function AnnouncementList({ courseId }: { courseId?: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["announcements", courseId ?? "all"],
    queryFn: async () => {
      let qb = supabase.from("announcements").select("*").order("publish_at", { ascending: false }).limit(100);
      if (courseId) qb = qb.eq("course_id", courseId);
      const { data, error } = await qb;
      if (error) throw error;
      return data;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState message={th ? "ยังไม่มีประกาศ" : "No announcements"} />;
  return (
    <ul className="space-y-3">{q.data!.map((a) => (
      <li key={a.id} className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{a.title}</h3><Badge variant="outline">{AUD[a.audience]?.[locale]} · {ROLE[a.target_role]?.[locale]}</Badge>{a.is_demo && <DemoBadge />}
          {new Date(a.publish_at) > new Date() && <Badge variant="secondary">{th ? "ตั้งเวลา" : "Scheduled"}</Badge>}
          <span className="ml-auto text-xs text-muted-foreground">{fmtBangkok(a.publish_at, locale)}</span></div>
        <p className="mt-2 whitespace-pre-wrap text-sm">{a.body}</p>
      </li>
    ))}</ul>
  );
}
