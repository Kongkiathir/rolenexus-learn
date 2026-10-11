import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Clock, FileText, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import {
  COURSE_TYPES, COURSE_TYPE_LABEL, FIELD_LABEL, STATUS_LABEL, availableActions, checkPdf, diffRevisions,
  isCourseReady, isOverdue, requestDataSchema, type RequestAction, type RequestData,
} from "@/lib/request-rules";
import { runProvisioning } from "@/lib/provisioning.functions";
import { StatusBadge } from "@/components/request-ui";
import { CourseThumbnailInput } from '@/components/CourseThumbnailInput';

export const Route = createFileRoute("/_authenticated/requests/$requestId")({
  head: () => ({
    meta: [
      { title: "รายละเอียดคำขอเปิดรายวิชา — RUS-EdX" },
      { name: "description", content: "แบบฟอร์ม การพิจารณา timeline และสถานะการเตรียมรายวิชา" },
      { property: "og:title", content: "รายละเอียดคำขอเปิดรายวิชา — RUS-EdX" },
      { property: "og:description", content: "ติดตามคำขอเปิดรายวิชา" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RequestDetail,
});

type Draft = Partial<Record<keyof RequestData, any>>;

const ACTION_LABEL: Record<RequestAction, { th: string; en: string }> = {
  submit: { th: "ส่งคำขอ", en: "Submit" },
  start_review: { th: "รับเรื่องตรวจสอบ (คณะ)", en: "Start faculty review" },
  faculty_approve: { th: "คณะอนุมัติ ส่งต่อส่วนกลาง", en: "Faculty approve" },
  central_approve: { th: "อนุมัติขั้นสุดท้าย (ส่วนกลาง)", en: "Final approval" },
  return: { th: "ส่งกลับแก้ไข", en: "Return" },
  reject: { th: "ไม่อนุมัติ", en: "Reject" },
};

const fmt = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v == null || v === "" ? "—" : String(v));

function RequestDetail() {
  const { requestId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const { data: account } = useAccount();
  const provision = useServerFn(runProvisioning);
  const [form, setForm] = useState<Draft>({});
  const [comment, setComment] = useState("");
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);

  const q = useQuery({
    queryKey: ["request", requestId],
    queryFn: async () => {
      const [r, rev, ev, job, fac] = await Promise.all([
        supabase.from("course_requests").select("*").eq("id", requestId).maybeSingle(),
        supabase.from("course_request_revisions").select("revision, data, created_at").eq("request_id", requestId).order("revision"),
        supabase.from("course_request_events").select("*").eq("request_id", requestId).order("created_at"),
        supabase.from("provisioning_jobs").select("*").eq("request_id", requestId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("faculties").select("id, name_th, name_en"),
      ]);
      const err = r.error ?? rev.error ?? ev.error ?? job.error ?? fac.error;
      if (err) throw err;
      return { req: r.data, revisions: rev.data ?? [], events: ev.data ?? [], job: job.data, faculties: fac.data ?? [] };
    },
  });

  useEffect(() => { if (q.data?.req) setForm((q.data.req.draft ?? {}) as Draft); }, [q.data?.req?.updated_at]);

  const refresh = () => { qc.invalidateQueries({ queryKey: ["request", requestId] }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["notifications"] }); };

  const normalized = (): Draft => ({
    ...form,
    code: (form.code ?? "").toString().trim().toUpperCase(),
    hours: form.hours === "" || form.hours == null ? undefined : Number(form.hours),
    capacity: form.capacity === "" || form.capacity == null ? undefined : Number(form.capacity),
    lessons: Array.isArray(form.lessons) ? form.lessons.filter((s: string) => s.trim()) : [],
  });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("course_requests").update({ draft: normalized() as any }).eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกฉบับร่างแล้ว" : "Draft saved"); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const bad = checkPdf(file);
      if (bad) throw new Error(bad === "too_large" ? (th ? "ไฟล์ต้องไม่เกิน 10 MB" : "Max 10 MB") : th ? "รองรับเฉพาะไฟล์ PDF" : "PDF only");
      const path = `${requestId}/${Date.now()}.pdf`;
      const { error } = await supabase.storage.from("syllabi").upload(path, file, { contentType: "application/pdf" });
      if (error) throw error;
      const next = { ...normalized(), syllabus_path: path };
      const { error: ue } = await supabase.from("course_requests").update({ draft: next as any }).eq("id", requestId);
      if (ue) throw ue;
    },
    onSuccess: () => { toast.success(th ? "อัปโหลดแผนการสอนแล้ว" : "Syllabus uploaded"); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const act = useMutation({
    mutationFn: async (action: RequestAction) => {
      if (action === "submit") {
        const parsed = requestDataSchema.safeParse(normalized());
        if (!parsed.success) {
          const f = parsed.error.issues[0]?.path[0] as keyof RequestData;
          setFieldErr(f ?? null);
          throw new Error((th ? "ข้อมูลไม่ครบหรือไม่ถูกต้อง: " : "Invalid field: ") + (f ? FIELD_LABEL[f][locale] : ""));
        }
        const { error } = await supabase.from("course_requests").update({ draft: parsed.data as any }).eq("id", requestId);
        if (error) throw error;
      }
      if ((action === "return" || action === "reject") && comment.trim().length < 5) throw new Error(th ? "กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร" : "Reason (5+ chars) required");
      const { error } = await supabase.rpc("request_transition", { _id: requestId, _action: action, _comment: comment });
      if (error) throw error;
      if (action === "central_approve") {
        const { data: job } = await supabase.from("provisioning_jobs").select("id").eq("request_id", requestId).maybeSingle();
        if (job) await provision({ data: { jobId: job.id } }).catch(() => undefined);
      }
    },
    onSuccess: () => { setComment(""); setFieldErr(null); toast.success(th ? "ดำเนินการแล้ว" : "Done"); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const retry = useMutation({
    mutationFn: async (jobId: string) => provision({ data: { jobId } }),
    onSuccess: (r) => { r.status === "succeeded" ? toast.success(th ? "เตรียมรายวิชาสำเร็จ ✓" : "Course prepared ✓") : toast.error(friendlyError(r.error, locale)); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const openPdf = async (path: string) => {
    const { data, error } = await supabase.storage.from("syllabi").createSignedUrl(path, 300);
    if (error) { toast.error(friendlyError(error, locale)); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  if (q.isLoading || !account) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { req, revisions, events, job, faculties } = q.data!;
  if (!req) return <main className="mx-auto max-w-3xl px-4 py-10"><ErrorState message={th ? "ไม่พบคำขอ หรือคุณไม่มีสิทธิ์เข้าถึง" : "Not found or no access"} /></main>;

  const editable = req.requester_id === account.user.id && (req.status === "draft" || req.status === "returned");
  const actions = availableActions(req, {
    userId: account.user.id,
    isAdmin: account.isAdmin,
    facultyAdminOf: account.roles.filter((r) => r.role === "faculty_admin" && r.faculty_id).map((r) => r.faculty_id!),
  });
  const fac = faculties.find((f) => f.id === req.faculty_id);
  const late = isOverdue(req.status, req.deadline_at);
  const set = (k: keyof RequestData, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const inputCls = (k: keyof RequestData) => (fieldErr === k ? "border-destructive" : "");

  const field = (k: keyof RequestData, el: React.ReactNode) => (
    <div className="space-y-1"><Label>{FIELD_LABEL[k][locale]}</Label>{el}</div>
  );

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <Link to="/requests" className="text-sm text-brand-ink hover:underline">← {th ? "คำขอทั้งหมด" : "All requests"}</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold">{form.code || (th ? "คำขอใหม่" : "New request")}</h1>
        <StatusBadge status={req.status} />
        {req.is_demo && <DemoBadge />}
        {req.deadline_at && (
          <Badge variant={late ? "destructive" : "outline"} className="gap-1">
            <Clock className="h-3 w-3" />{th ? "กำหนด " : "Due "}{new Date(req.deadline_at).toLocaleDateString(th ? "th-TH" : "en-GB")}{late && (th ? " (เกินกำหนด)" : " (overdue)")}
          </Badge>
        )}
        <span className="text-sm text-muted-foreground">{fac ? (th ? fac.name_th : fac.name_en) : ""} · {th ? "ฉบับที่ " : "Revision "}{req.current_revision}</span>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="space-y-4 rounded-lg border bg-card p-5">
          <h2 className="font-display text-lg font-semibold">{th ? "ข้อมูลคำขอ" : "Request details"}</h2>
          <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
            {field("code", <Input className={inputCls("code")} value={form.code ?? ""} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="ENG301" maxLength={20} />)}
            {field("course_type", (
              <select className={`h-9 w-full rounded-md border bg-background px-3 text-sm ${inputCls("course_type")}`} value={form.course_type ?? ""} onChange={(e) => set("course_type", e.target.value)}>
                <option value="">—</option>
                {COURSE_TYPES.map((c) => <option key={c} value={c}>{COURSE_TYPE_LABEL[c][locale]}</option>)}
              </select>
            ))}
            {field("title_th", <Input className={inputCls("title_th")} value={form.title_th ?? ""} onChange={(e) => set("title_th", e.target.value)} maxLength={200} />)}
            {field("title_en", <Input className={inputCls("title_en")} value={form.title_en ?? ""} onChange={(e) => set("title_en", e.target.value)} maxLength={200} />)}
            <div className="sm:col-span-2">{field("target_group", <Textarea className={inputCls("target_group")} rows={2} value={form.target_group ?? ""} onChange={(e) => set("target_group", e.target.value)} maxLength={500} />)}</div>
            {field("hours", <Input className={inputCls("hours")} type="number" min={1} max={500} value={form.hours ?? ""} onChange={(e) => set("hours", e.target.value)} />)}
            {field("capacity", <Input className={inputCls("capacity")} type="number" min={1} max={10000} value={form.capacity ?? ""} onChange={(e) => set("capacity", e.target.value)} />)}
            {field("term", <Input className={inputCls("term")} value={form.term ?? ""} onChange={(e) => set("term", e.target.value)} placeholder="1/2570" />)}
            <div className="grid grid-cols-2 gap-2">
              {field("start_date", <Input className={inputCls("start_date")} type="date" value={form.start_date ?? ""} onChange={(e) => set("start_date", e.target.value)} />)}
              {field("end_date", <Input className={inputCls("end_date")} type="date" value={form.end_date ?? ""} onChange={(e) => set("end_date", e.target.value)} />)}
            </div>
            <div className="sm:col-span-2">{field("lessons", (
              <Textarea className={inputCls("lessons")} rows={5} placeholder={th ? "หนึ่งบรรทัดต่อหนึ่งบทเรียน" : "One lesson per line"}
                value={Array.isArray(form.lessons) ? form.lessons.join("\n") : ""} onChange={(e) => set("lessons", e.target.value.split("\n"))} />
            ))}</div>
          </fieldset>
          <CourseThumbnailInput alt={form.thumbnail_alt} onAltChange={alt => set('thumbnail_alt', alt)} value={form.thumbnail_url ?? null} focus={form.thumbnail_focus} onFocusChange={focus => set('thumbnail_focus', focus)} onChange={url => set('thumbnail_url', url)} onBusy={setCoverBusy} disabled={!editable || save.isPending || act.isPending || upload.isPending} />
          <div className="space-y-2">
            <Label>{FIELD_LABEL.syllabus_path[locale]}</Label>
            <div className="flex flex-wrap items-center gap-2">
              {form.syllabus_path ? (
                <Button variant="outline" size="sm" onClick={() => openPdf(form.syllabus_path)}><FileText className="mr-1 h-4 w-4" />{th ? "เปิดไฟล์" : "Open file"}</Button>
              ) : <span className={`text-sm ${fieldErr === "syllabus_path" ? "text-destructive" : "text-muted-foreground"}`}>{th ? "ยังไม่มีไฟล์" : "No file"}</span>}
              {editable && (
                <Input type="file" accept="application/pdf,.pdf" className="max-w-xs" disabled={upload.isPending}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
              )}
            </div>
            <p className="text-xs text-muted-foreground">{th ? "PDF ไม่เกิน 10 MB" : "PDF up to 10 MB"}</p>
          </div>
          {editable && (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending || coverBusy}>{th ? "บันทึกฉบับร่าง" : "Save draft"}</Button>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          {actions.length > 0 && (
            <section className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="font-semibold">{th ? "ดำเนินการ" : "Actions"}</h2>
              <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000}
                placeholder={th ? "ความเห็น (จำเป็นเมื่อส่งกลับ/ไม่อนุมัติ)" : "Comment (required to return/reject)"} />
              <div className="flex flex-col gap-2">
                {actions.map((a) => (
                  <Button key={a} disabled={act.isPending || coverBusy} variant={a === "reject" ? "destructive" : a === "return" ? "outline" : "default"} onClick={() => act.mutate(a)}>
                    {ACTION_LABEL[a][locale]}
                  </Button>
                ))}
              </div>
            </section>
          )}
          <section className="space-y-2 rounded-lg border bg-card p-4">
            <h2 className="font-semibold">{th ? "การเตรียมรายวิชา" : "Course preparation"}</h2>
            {!job ? (
              <p className="text-sm text-muted-foreground">{th ? "จะสร้างงานหลังได้รับอนุมัติขั้นสุดท้าย" : "Created after final approval"}</p>
            ) : (
              <>
                <Badge className={isCourseReady(job) ? "bg-success text-success-foreground hover:bg-success" : job.status === "provisioning_failed" ? "bg-destructive text-destructive-foreground hover:bg-destructive" : "bg-info text-info-foreground hover:bg-info"}>{job.status}</Badge>
                <p className="text-sm">
                  {isCourseReady(job)
                    ? (th ? `สร้างสำเร็จ (${job.external_id}) รอบสอนถูกสร้างเป็นฉบับร่าง` : `Created (${job.external_id}); run created as draft`)
                    : (th ? "รายวิชายังไม่พร้อมเรียน" : "Course is not ready yet")}
                </p>
                {job.last_error && <p className="break-words text-xs text-destructive">{friendlyError(job.last_error, locale)}</p>}
                <p className="text-xs text-muted-foreground">{th ? "จำนวนครั้งที่พยายาม: " : "Attempts: "}{job.attempts}</p>
                {account.isAdmin && (job.status === "provisioning_failed" || job.status === "pending") && (
                  <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(job.id)}><RefreshCw className="mr-1 h-4 w-4" />{th ? "ลองใหม่" : "Retry"}</Button>
                )}
              </>
            )}
          </section>
          <p className="text-xs text-muted-foreground">{th ? "เก็บประวัติถึง " : "History kept until "}{new Date(req.retention_until).toLocaleDateString(th ? "th-TH" : "en-GB")}</p>
        </aside>
      </div>

      <section className="space-y-3 rounded-lg border bg-card p-5">
        <h2 className="font-display text-lg font-semibold">Timeline</h2>
        {events.length === 0 ? <p className="text-sm text-muted-foreground">{th ? "ยังไม่มีการดำเนินการ" : "No activity yet"}</p> : (
          <ol className="space-y-4 border-l pl-4">
            {events.map((e) => {
              const rev = e.action === "submit" ? revisions.find((r) => r.revision === e.revision) : null;
              const prev = rev ? revisions.find((r) => r.revision === rev.revision - 1) : null;
              const changes = rev ? diffRevisions((prev?.data as any) ?? null, rev.data as any) : [];
              return (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{(ACTION_LABEL as any)[e.action]?.[locale] ?? e.action}</span>
                    {e.to_status && e.action !== "provisioning_failed" && e.action !== "provisioning_succeeded" && <span className="text-muted-foreground">→ {STATUS_LABEL[e.to_status][locale]}</span>}
                    <span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString(th ? "th-TH" : "en-GB")}</span>
                    {e.actor_id === account.user.id && <Badge variant="outline">{th ? "คุณ" : "You"}</Badge>}
                  </div>
                  {e.comment && <p className="mt-1 whitespace-pre-wrap rounded bg-muted p-2 text-sm">{friendlyError(e.comment, locale)}</p>}
                  {changes.length > 0 && (
                    <div className="mt-2 overflow-x-auto">
                      <p className="text-xs font-medium">{th ? `เปลี่ยนแปลงจากฉบับที่ ${rev!.revision - 1}` : `Changes since revision ${rev!.revision - 1}`}</p>
                      <table className="mt-1 w-full text-xs">
                        <tbody>
                          {changes.map((c) => (
                            <tr key={c.field} className="border-t align-top">
                              <td className="py-1 pr-2 font-medium">{(FIELD_LABEL as any)[c.field]?.[locale] ?? c.field}</td>
                              <td className="py-1 pr-2 text-destructive line-through">{fmt(c.before)}</td>
                              <td className="py-1 text-success">{fmt(c.after)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </main>
  );
}
