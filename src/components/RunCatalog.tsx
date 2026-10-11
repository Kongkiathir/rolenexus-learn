import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Heart, PlayCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { FacultyMark } from "@/components/catalog-ui";
import { CourseThumbnail } from './CourseThumbnail';
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { ENROLLMENT_STATUS_LABEL, REASON_LABEL, isActive, minutesLeft, type MyEnrollment } from "@/lib/enrollment-rules";
import {
  LEVELS, LEVEL_LABEL, effectivePrice, enrollmentPhase, fmtBangkok, matchesFilter, videoEmbedUrl, type CatalogFilter,
} from "@/lib/run-rules";

const sel = "h-9 rounded-md border bg-background px-2 text-sm";

export function RunCatalog() {
  const { pick, locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [mode, setMode] = useState<"open" | "coming_soon">("open");
  const [video, setVideo] = useState<{ title: string; url: string } | null>(null);
  const [f, setF] = useState<CatalogFilter>({ q: "", faculty: "", category: "", level: "", price: "", startFrom: "" });

  const q = useQuery({
    queryKey: ["run-catalog"],
    queryFn: async () => {
      const [courses, runs, faculties, mine, interests, prereqs, covers, focus, descriptions] = await Promise.all([
        supabase.rpc("catalog_courses"),
        supabase.from("course_runs").select("*").in("status", ["open", "suspended"]).order("starts_on"),
        supabase.from("faculties").select("id, code, name_th, name_en, color, logo_url").order("code"),
        supabase.rpc("my_enrollments"),
        supabase.from("run_interests").select("run_id"),
        supabase.from("course_prerequisites").select("course_id, prereq_course_id"),
        supabase.rpc('catalog_course_thumbnails'),
        supabase.rpc('catalog_course_cover_focus'),
        supabase.rpc('catalog_course_cover_alt'),
      ]);
      const err = [courses, runs, faculties, mine, interests, prereqs, covers, focus, descriptions].find((r) => r.error)?.error;
      if (err) throw err;
      return {
        courses: (courses.data ?? []).map(c => ({ ...c, thumbnail_url: covers.data?.find(v => v.id === c.id)?.thumbnail_url ?? null, thumbnail_alt: descriptions.data?.find(v => v.id === c.id)?.thumbnail_alt ?? '', thumbnail_focus: focus.data?.find(v => v.id === c.id)?.thumbnail_focus ?? 'center' })), runs: runs.data ?? [], faculties: faculties.data ?? [],
        mine: new Map(((mine.data ?? []) as unknown as MyEnrollment[]).map((e) => [e.run_id, e])),
        interested: new Set((interests.data ?? []).map((r) => r.run_id)),
        prereqs: prereqs.data ?? [],
      };
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["run-catalog"] });
  const enroll = useMutation({
    mutationFn: async (runId: string) => { const { data, error } = await supabase.rpc("enroll_in_run", { _run: runId }); if (error) throw error; return data as unknown as MyEnrollment; },
    onSuccess: (st) => {
      const label = ENROLLMENT_STATUS_LABEL[st.status][locale];
      if (st.status === "ineligible") toast.error(`${label}: ${REASON_LABEL[st.reason ?? ""]?.[locale] ?? st.reason}`);
      else toast.success(st.status === "waitlisted" ? `${label} #${st.waitlist_position}` : label);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const withdraw = useMutation({
    mutationFn: async (runId: string) => { const { error } = await supabase.rpc("withdraw_enrollment", { _run: runId }); if (error) throw error; },
    onSuccess: () => { toast.success(th ? "ถอนการลงทะเบียนแล้ว" : "Withdrawn"); qc.invalidateQueries(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const interest = useMutation({
    mutationFn: async ({ runId, on }: { runId: string; on: boolean }) => {
      const { data: u } = await supabase.auth.getUser();
      const res = on
        ? await supabase.from("run_interests").insert({ run_id: runId, user_id: u.user!.id })
        : await supabase.from("run_interests").delete().eq("run_id", runId).eq("user_id", u.user!.id);
      if (res.error) throw res.error;
      return on;
    },
    onSuccess: (on) => { toast.success(on ? (th ? "บันทึกความสนใจแล้ว" : "Marked interested") : (th ? "ยกเลิกความสนใจแล้ว" : "Interest removed")); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const d = q.data;
  const courseById = useMemo(() => new Map((d?.courses ?? []).map((c) => [c.id, c])), [d]);
  const categories = useMemo(() => Array.from(new Set((d?.runs ?? []).map((r) => r.category).filter(Boolean))).sort(), [d]);

  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const now = new Date();
  const rows = d!.runs.filter((r) => {
    const ph = enrollmentPhase(r, now);
    const inMode = mode === "coming_soon" ? ph === "coming_soon" : ph !== "coming_soon" && (ph !== "suspended" || d!.mine.get(r.id)?.status === "confirmed");
    return inMode && matchesFilter(r, courseById.get(r.course_id), f, now);
  });
  const courseName = (id: string) => { const c = courseById.get(id); return c ? c.code : th ? "(วิชาที่ไม่อยู่ในแคตตาล็อก)" : "(unlisted)"; };

  return (
    <div className="mt-4 space-y-4">
      <div className="flex gap-2">
        <Button variant={mode === "open" ? "default" : "outline"} size="sm" onClick={() => setMode("open")}>{th ? "เปิดรับสมัคร" : "Open now"}</Button>
        <Button variant={mode === "coming_soon" ? "default" : "outline"} size="sm" onClick={() => setMode("coming_soon")}><CalendarClock className="mr-1 h-4 w-4" />Coming Soon</Button>
      </div>
      <div className="grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="relative lg:col-span-2">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder={th ? "ค้นหารหัสหรือชื่อวิชา" : "Search code or title"} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} maxLength={100} />
        </label>
        <select className={sel} aria-label={th ? "คณะ" : "Faculty"} value={f.faculty} onChange={(e) => setF({ ...f, faculty: e.target.value })}>
          <option value="">{th ? "ทุกคณะ" : "All faculties"}</option>
          {d!.faculties.map((x) => <option key={x.id} value={x.id}>{pick(x.name_th, x.name_en)}</option>)}
        </select>
        <select className={sel} aria-label={th ? "หมวดหมู่" : "Category"} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          <option value="">{th ? "ทุกหมวดหมู่" : "All categories"}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className={sel} aria-label={th ? "ระดับ" : "Level"} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>
          <option value="">{th ? "ทุกระดับ" : "Any level"}</option>
          {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l][locale]}</option>)}
        </select>
        <select className={sel} aria-label={th ? "ราคา" : "Price"} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value as CatalogFilter["price"] })}>
          <option value="">{th ? "ทุกราคา" : "Any price"}</option>
          <option value="free">{th ? "ฟรี" : "Free"}</option>
          <option value="paid">{th ? "มีค่าใช้จ่าย" : "Paid"}</option>
          <option value="early_bird">Early Bird</option>
        </select>
        <label className="flex items-center gap-2 text-sm lg:col-span-2">
          {th ? "เริ่มเรียนตั้งแต่" : "Starts from"}
          <Input type="date" value={f.startFrom} onChange={(e) => setF({ ...f, startFrom: e.target.value })} />
        </label>
        <p className="self-center text-xs text-muted-foreground lg:col-span-4">{th ? "เวลาทั้งหมดเป็นเวลาประเทศไทย (Asia/Bangkok)" : "All times in Asia/Bangkok (ICT)"}</p>
      </div>

      {!rows.length ? <EmptyState message={mode === "coming_soon" ? (th ? "ยังไม่มีรายวิชาที่กำลังจะเปิด" : "Nothing coming soon") : (th ? "ไม่พบรายวิชาตามเงื่อนไข" : "No courses match")} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => {
            const c = courseById.get(r.course_id);
            const fac = c ? d!.faculties.find((x) => x.id === c.faculty_id) : undefined;
            const ph = enrollmentPhase(r, now);
            const price = effectivePrice(r, now);
            const my = d!.mine.get(r.id);
            const active = !!my && isActive(my.status);
            const enrolled = my?.status === "confirmed";
            const liked = d!.interested.has(r.id);
            const pre = d!.prereqs.filter((p) => p.course_id === r.course_id);
            const embed = videoEmbedUrl(r.preview_video_url);
            return (
              <article key={r.id} className="flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-card">
                <CourseThumbnail alt={c?.thumbnail_alt} url={c?.thumbnail_url} focus={c?.thumbnail_focus} title={c ? pick(c.title_th, c.title_en) : (th ? 'ภาพรายวิชา' : 'Course image')} className="-mx-5 -mt-5 mb-4 rounded-t-xl" />
                <div className="flex items-center gap-2">
                  {fac && <FacultyMark color={fac.color} logo={fac.logo_url} name={fac.name_th} />}
                  <span className="font-mono text-xs text-muted-foreground">{c?.code} · {r.term}</span>
                  {r.is_demo && <DemoBadge className="ml-auto" />}
                </div>
                <h3 className="mt-3 font-semibold">{c ? pick(c.title_th, c.title_en) : "—"}</h3>
                <div className="mt-2 flex flex-wrap gap-1">
                  {r.category && <Badge variant="outline">{r.category}</Badge>}
                  <Badge variant="outline">{LEVEL_LABEL[r.level as keyof typeof LEVEL_LABEL]?.[locale] ?? r.level}</Badge>
                  {ph === "coming_soon" && <Badge className="bg-info text-info-foreground hover:bg-info">Coming Soon</Badge>}
                  {ph === "closed" && <Badge variant="secondary">{th ? "ปิดรับสมัคร" : "Closed"}</Badge>}
                  {ph === "suspended" && <Badge variant="destructive">{th ? "พักการสอน" : "Suspended"}</Badge>}
                </div>
                <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <div>{th ? "เรียน" : "Runs"}: {fmtBangkok(r.starts_on, locale, false)} – {fmtBangkok(r.ends_on, locale, false)}</div>
                  {r.enroll_opens_at && <div>{th ? "เปิดรับ" : "Opens"}: {fmtBangkok(r.enroll_opens_at, locale)}</div>}
                  {r.enroll_closes_at && <div>{th ? "ปิดรับ" : "Closes"}: {fmtBangkok(r.enroll_closes_at, locale)}</div>}
                  {r.capacity && <div>{th ? "รับ" : "Seats"}: {r.capacity}</div>}
                  {pre.length > 0 && <div>{th ? "ต้องผ่านก่อน" : "Prerequisites"}: {pre.map((p) => courseName(p.prereq_course_id)).join(", ")}</div>}
                  {ph === "suspended" && <div className="text-destructive">{r.status_reason}{r.expected_reopen_on && ` · ${th ? "คาดว่าเปิด" : "reopens"} ${fmtBangkok(r.expected_reopen_on, locale, false)}`}</div>}
                </dl>
                <div className="mt-3 text-sm">
                  {r.access === "restricted" ? <Badge variant="outline">{th ? "จำกัดกลุ่ม" : "Restricted"}</Badge>
                    : price.price === 0 ? <span className="font-semibold text-success">{th ? "ฟรี" : "Free"}</span>
                    : <span className="font-semibold">฿{price.price.toLocaleString()}{price.earlyBird && <> <s className="text-muted-foreground">฿{Number(r.price).toLocaleString()}</s> <Badge className="bg-accent text-accent-foreground hover:bg-accent">Early Bird {th ? "ถึง" : "until"} {fmtBangkok(r.early_bird_until, locale, false)}</Badge></>}</span>}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {embed && <Button variant="outline" size="sm" onClick={() => setVideo({ title: c?.code ?? "", url: embed })}><PlayCircle className="mr-1 h-4 w-4" />Preview</Button>}
                  {!active && ph !== "suspended" && (
                    <Button variant="ghost" size="sm" aria-pressed={liked} disabled={interest.isPending} onClick={() => interest.mutate({ runId: r.id, on: !liked })}>
                      <Heart className={`mr-1 h-4 w-4 ${liked ? "fill-destructive text-destructive" : ""}`} />{liked ? (th ? "เลิกสนใจ" : "Uninterest") : (th ? "สนใจ" : "Interested")}
                    </Button>
                  )}
                  {my && (
                    <div className="w-full rounded-md bg-muted p-2 text-xs">
                      <span className="font-semibold">{ENROLLMENT_STATUS_LABEL[my.status][locale]}{my.waitlist_position ? ` #${my.waitlist_position}` : ""}</span>
                      {my.reason && my.status !== "confirmed" && <span> · {REASON_LABEL[my.reason]?.[locale] ?? my.reason}</span>}
                      {my.status === "pending" && my.reserved_until && (
                        <div className="mt-1">{th ? `กันที่นั่งไว้ถึง ${fmtBangkok(my.reserved_until, locale)} (อีก ${minutesLeft(my.reserved_until)} นาที) · ยอด ฿${Number(my.amount_due).toLocaleString()}` : `Seat held until ${fmtBangkok(my.reserved_until, locale)} (${minutesLeft(my.reserved_until)} min) · ฿${Number(my.amount_due).toLocaleString()}`}
                          <Button asChild size="sm" className="mt-1 w-full"><Link to="/checkout" search={{ runs: r.id }}>{th ? "ชำระเงิน" : "Pay now"}</Link></Button>
                        </div>
                      )}
                      {active && <Button size="sm" variant="ghost" className="mt-1 h-7 px-2 text-destructive" disabled={withdraw.isPending} onClick={() => withdraw.mutate(r.id)}>{th ? "ถอนการลงทะเบียน" : "Withdraw"}</Button>}
                    </div>
                  )}
                  <div className="w-full">
                    {enrolled ? (
                      <Button asChild variant="outline" className="w-full"><Link to="/courses/$courseId" params={{ courseId: r.course_id }}>{th ? "เข้าเรียน" : "Open course"}</Link></Button>
                    ) : ph !== "open" || active ? null : (
                      r.access === "paid" ? (
                        <Button asChild className="w-full"><Link to="/checkout" search={{ runs: r.id }}>{th ? "ซื้อและลงทะเบียน" : "Buy & enroll"}</Link></Button>
                      ) : (
                        <Button className="w-full" disabled={enroll.isPending} onClick={() => enroll.mutate(r.id)}>{th ? "ลงทะเบียนเรียน" : "Enroll"}</Button>
                      )
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Dialog open={!!video} onOpenChange={(o) => !o && setVideo(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>Preview · {video?.title}</DialogTitle></DialogHeader>
          {video && <div className="aspect-video"><iframe title="preview" src={video.url} className="h-full w-full rounded" allow="encrypted-media; picture-in-picture" allowFullScreen sandbox="allow-scripts allow-same-origin allow-presentation" /></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
