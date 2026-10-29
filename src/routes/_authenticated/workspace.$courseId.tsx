import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Play, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { bangkokLocalToIso, fmtBangkok, isoToBangkokLocal } from "@/lib/run-rules";
import { classifyUpload, EXTERNAL_KEY_RE, KIND_LABEL, MEDIA_STATUS_LABEL } from "@/lib/content-rules";
import { getContentAdapters, processScormPackage, runTranscodeJob, syncFromStudio } from "@/lib/content.functions";

export const Route = createFileRoute("/_authenticated/workspace/$courseId")({
  head: () => ({
    meta: [
      { title: "Course Workspace — RUS-EdX" },
      { name: "description", content: "จัดโครงสร้างบทเรียน สื่อ วิดีโอ PDF SCORM สอนสด และการเชื่อมระบบจัดการเนื้อหา" },
      { property: "og:title", content: "Course Workspace — RUS-EdX" },
      { property: "og:description", content: "พื้นที่จัดการเนื้อหารายวิชาสำหรับผู้สอน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WorkspacePage,
});

const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm";

function WorkspacePage() {
  const { courseId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const adaptersFn = useServerFn(getContentAdapters);
  const q = useQuery({
    queryKey: ["workspace", courseId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [course, teach] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en, faculty_id, external_course_key, content_source, last_synced_at, sync_error, is_demo").eq("id", courseId).maybeSingle(),
        supabase.rpc("can_teach_course", { _uid: uid, _course: courseId }),
      ]);
      if (course.error) throw course.error;
      return { course: course.data, canTeach: !!teach.data };
    },
  });
  const adapters = useQuery({ queryKey: ["content-adapters"], queryFn: () => adaptersFn() });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  if (!q.data?.course || !q.data.canTeach) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "เฉพาะผู้สอน/ผู้ดูแลของรายวิชานี้" : "Course staff only"} /></div>;
  const c = q.data.course;
  const studio = c.content_source === "openedx";
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><Link to="/courses/$courseId" params={{ courseId }} className="text-sm text-muted-foreground hover:text-brand-ink">{c.code}</Link>
          <h1 className="font-display text-2xl font-bold text-brand-ink">Course Workspace · {th ? c.title_th : c.title_en}</h1></div>
        <div className="flex items-center gap-2 text-sm">{c.is_demo && <DemoBadge />}<Badge>{studio ? (th ? "ระบบจัดการเนื้อหา" : "Content system") : (th ? "บทเรียนในระบบ" : "Portal lessons")}</Badge></div>
      </div>
      {studio && <p className="rounded-md border bg-muted p-3 text-sm">{th ? "โครงสร้างและเนื้อหาเป็นของระบบต้นทาง (ซิงก์ทางเดียวเข้าพอร์ทัล) แก้ไขที่ต้นทางแล้วกดซิงก์ใหม่ พอร์ทัลเก็บเฉพาะข้อมูลของผู้เรียน (โน้ต bookmark annotation ความก้าวหน้า)" : "Structure and content are owned by the source system (one-way sync into the portal). Edit at the source and re-sync; the portal owns only learner data."}</p>}
      <Tabs defaultValue="structure">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="structure">{th ? "โครงสร้างบทเรียน" : "Structure"}</TabsTrigger>
          <TabsTrigger value="media">{th ? "สื่อ/ไฟล์" : "Media"}</TabsTrigger>
          <TabsTrigger value="live">{th ? "สอนสด" : "Live"}</TabsTrigger>
          <TabsTrigger value="settings">{th ? "การเชื่อมต่อ/สิทธิ์" : "Integration & access"}</TabsTrigger>
        </TabsList>
        <TabsContent value="structure"><StructureTab courseId={courseId} locked={studio} /></TabsContent>
        <TabsContent value="media"><MediaTab courseId={courseId} transcoder={!!adapters.data?.transcoder} /></TabsContent>
        <TabsContent value="live"><LiveTab courseId={courseId} zoom={!!adapters.data?.zoom} gmeet={!!adapters.data?.gmeet} /></TabsContent>
        <TabsContent value="settings"><SettingsTab course={c} adapters={adapters.data} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------- structure ----------------
function StructureTab({ courseId, locked }: { courseId: string; locked: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [chTitle, setChTitle] = useState("");
  const blank = { title_th: "", title_en: "", kind: "text", chapter_id: "", body: "", video_url: "", asset_id: "", release_at: "", prerequisite_lesson_id: "" };
  const [f, setF] = useState(blank);
  const q = useQuery({
    queryKey: ["ws-structure", courseId],
    queryFn: async () => {
      const [ch, ls, as] = await Promise.all([
        supabase.from("course_chapters").select("*").eq("course_id", courseId).order("position"),
        supabase.from("lessons").select("id, title_th, title_en, kind, status, position, chapter_id, release_at, prerequisite_lesson_id, block_id, source, asset_id, video_url").eq("course_id", courseId).order("position"),
        supabase.from("media_assets").select("id, kind, original_name, status").eq("course_id", courseId).order("created_at", { ascending: false }),
      ]);
      if (ch.error || ls.error || as.error) throw ch.error ?? ls.error ?? as.error;
      return { chapters: ch.data, lessons: ls.data, assets: as.data };
    },
  });
  const inv = () => { qc.invalidateQueries({ queryKey: ["ws-structure", courseId] }); qc.invalidateQueries({ queryKey: ["outline", courseId] }); };
  const onErr = (e: unknown) => toast.error(friendlyError(e, locale));
  const addChapter = useMutation({
    mutationFn: async () => {
      if (!chTitle.trim()) throw new Error(th ? "กรอกชื่อบท" : "Chapter title required");
      const { error } = await supabase.from("course_chapters").insert({ course_id: courseId, title_th: chTitle.trim(), position: (q.data?.chapters.length ?? 0) + 1 });
      if (error) throw error;
    },
    onSuccess: () => { setChTitle(""); inv(); }, onError: onErr,
  });
  const addLesson = useMutation({
    mutationFn: async () => {
      if (f.title_th.trim().length < 2) throw new Error(th ? "ชื่อบทเรียนอย่างน้อย 2 ตัวอักษร" : "Title min 2 chars");
      if (f.video_url && !/^https:\/\//.test(f.video_url)) throw new Error(th ? "ลิงก์วิดีโอต้องขึ้นต้นด้วย https://" : "Video URL must be https://");
      const siblings = (q.data?.lessons ?? []).filter((l) => (l.chapter_id ?? "") === f.chapter_id);
      const { error } = await supabase.from("lessons").insert({
        course_id: courseId, title_th: f.title_th.trim(), title_en: f.title_en.trim(), kind: f.kind, body: f.body, status: "draft",
        chapter_id: f.chapter_id || null, video_url: f.video_url || null, asset_id: f.asset_id || null,
        release_at: f.release_at ? bangkokLocalToIso(f.release_at) : null, prerequisite_lesson_id: f.prerequisite_lesson_id || null,
        position: siblings.length + 1,
      });
      if (error) throw error;
    },
    onSuccess: () => { setF(blank); toast.success(th ? "เพิ่มบทเรียน (ฉบับร่าง) แล้ว" : "Lesson added as draft"); inv(); }, onError: onErr,
  });
  const update = useMutation({
    mutationFn: async (v: { table: "lessons" | "course_chapters"; id: string; patch: Record<string, unknown> }) => {
      const { error } = await supabase.from(v.table).update(v.patch as never).eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: inv, onError: onErr,
  });
  const remove = useMutation({
    mutationFn: async (v: { table: "lessons" | "course_chapters"; id: string }) => { const { error } = await supabase.from(v.table).delete().eq("id", v.id); if (error) throw error; },
    onSuccess: inv, onError: onErr,
  });
  const swap = (table: "lessons" | "course_chapters", a: { id: string; position: number }, b?: { id: string; position: number }) => {
    if (!b) return;
    update.mutate({ table, id: a.id, patch: { position: b.position } });
    update.mutate({ table, id: b.id, patch: { position: a.position === b.position ? a.position + 1 : a.position } });
  };

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} />;
  const { chapters, lessons, assets } = q.data!;
  const groups = [...chapters.map((c) => ({ ch: c as (typeof chapters)[number] | null })), { ch: null }];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {groups.map(({ ch }, gi) => {
          const items = lessons.filter((l) => l.chapter_id === (ch?.id ?? null));
          if (!ch && items.length === 0) return null;
          return (
            <div key={ch?.id ?? "none"} className="rounded-lg border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
                <span className="font-semibold">{ch ? ch.title_th : (th ? "ไม่อยู่ในบท" : "No chapter")} {ch && <Badge variant={ch.status === "published" ? "default" : "secondary"}>{ch.status === "published" ? (th ? "เผยแพร่" : "Published") : (th ? "ฉบับร่าง" : "Draft")}</Badge>}
                  {ch?.block_id && <span className="ml-2 font-mono text-xs text-muted-foreground">{ch.block_id}</span>}</span>
                {ch && !locked && <span className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label="up" onClick={() => swap("course_chapters", ch, chapters[gi - 1])}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="down" onClick={() => swap("course_chapters", ch, chapters[gi + 1])}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" onClick={() => update.mutate({ table: "course_chapters", id: ch.id, patch: { status: ch.status === "published" ? "draft" : "published" } })}>{ch.status === "published" ? (th ? "ยกเลิกเผยแพร่" : "Unpublish") : (th ? "เผยแพร่" : "Publish")}</Button>
                  <Button size="icon" variant="ghost" aria-label="delete" onClick={() => remove.mutate({ table: "course_chapters", id: ch.id })}><Trash2 className="h-4 w-4" /></Button>
                </span>}
              </div>
              {items.length === 0 ? <p className="p-3 text-sm text-muted-foreground">{th ? "ยังไม่มีบทเรียน" : "No lessons"}</p> : (
                <ul className="divide-y">{items.map((l, i) => (
                  <li key={l.id} className="space-y-1 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2"><Link to="/learn/$lessonId" params={{ lessonId: l.id }} className="font-medium hover:text-brand-ink">{l.title_th}</Link> <Badge variant="outline">{KIND_LABEL[l.kind]?.[locale]}</Badge> <Badge variant={l.status === "published" ? "default" : "secondary"}>{l.status === "published" ? (th ? "เผยแพร่" : "Published") : (th ? "ฉบับร่าง" : "Draft")}</Badge> {l.kind === "video" && l.status === "published" && <Button asChild size="sm" aria-label={th ? `เปิดวิดีโอ: ${l.title_th}` : `Watch video: ${l.title_th}`}><Link to="/learn/$lessonId" params={{ lessonId: l.id }}><Play className="h-4 w-4" aria-hidden="true" />{th ? "เปิดวิดีโอ" : "Watch video"}</Link></Button>}</span>
                      {!locked && <span className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label="up" onClick={() => swap("lessons", l, items[i - 1])}><ArrowUp className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label="down" onClick={() => swap("lessons", l, items[i + 1])}><ArrowDown className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" onClick={() => update.mutate({ table: "lessons", id: l.id, patch: { status: l.status === "published" ? "draft" : "published" } })}>{l.status === "published" ? (th ? "ยกเลิกเผยแพร่" : "Unpublish") : (th ? "เผยแพร่" : "Publish")}</Button>
                        <Button size="icon" variant="ghost" aria-label="delete" onClick={() => remove.mutate({ table: "lessons", id: l.id })}><Trash2 className="h-4 w-4" /></Button>
                      </span>}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span className="font-mono">{l.block_id}</span>
                      {l.release_at && <span>{th ? "ปล่อย" : "Release"} {fmtBangkok(l.release_at, locale)}</span>}
                      {l.prerequisite_lesson_id && <span>{th ? "ต้องจบ" : "Requires"}: {lessons.find((x) => x.id === l.prerequisite_lesson_id)?.title_th}</span>}
                    </div>
                  </li>
                ))}</ul>
              )}
            </div>
          );
        })}
        {chapters.length === 0 && lessons.length === 0 && <EmptyState message={th ? "เริ่มจากเพิ่มบท (Chapter) ทางขวา" : "Start by adding a chapter"} />}
      </div>
      {!locked && (
        <aside className="space-y-4">
          <form className="space-y-2 rounded-lg border bg-card p-3" onSubmit={(e) => { e.preventDefault(); addChapter.mutate(); }}>
            <Label htmlFor="cht">{th ? "เพิ่มบท (Chapter)" : "Add chapter"}</Label>
            <div className="flex gap-2"><Input id="cht" value={chTitle} maxLength={300} onChange={(e) => setChTitle(e.target.value)} /><Button type="submit">{th ? "เพิ่ม" : "Add"}</Button></div>
          </form>
          <form className="space-y-2 rounded-lg border bg-card p-3" onSubmit={(e) => { e.preventDefault(); addLesson.mutate(); }}>
            <h3 className="font-semibold">{th ? "เพิ่มบทเรียน" : "Add lesson"}</h3>
            <Input placeholder={th ? "ชื่อบทเรียน (ไทย)" : "Title (Thai)"} value={f.title_th} maxLength={200} onChange={(e) => setF({ ...f, title_th: e.target.value })} />
            <Input placeholder="Title (English)" value={f.title_en} maxLength={200} onChange={(e) => setF({ ...f, title_en: e.target.value })} />
            <select className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="kind">
              {["text", "video", "pdf", "scorm", "live"].map((k) => <option key={k} value={k}>{KIND_LABEL[k]![locale]}</option>)}
            </select>
            <select className={sel} value={f.chapter_id} onChange={(e) => setF({ ...f, chapter_id: e.target.value })} aria-label="chapter">
              <option value="">{th ? "— ไม่อยู่ในบท —" : "— no chapter —"}</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.title_th}</option>)}
            </select>
            {f.kind === "video" && <Input placeholder={th ? "ลิงก์วิดีโอ https:// (หรือเลือกไฟล์ด้านล่าง)" : "Video URL https:// (or pick a file)"} value={f.video_url} onChange={(e) => setF({ ...f, video_url: e.target.value })} />}
            {["video", "pdf", "scorm"].includes(f.kind) && (
              <select className={sel} value={f.asset_id} onChange={(e) => setF({ ...f, asset_id: e.target.value })} aria-label="asset">
                <option value="">{th ? "— เลือกไฟล์ที่อัปโหลด —" : "— uploaded file —"}</option>
                {assets.filter((a) => a.kind === f.kind).map((a) => <option key={a.id} value={a.id}>{a.original_name} ({MEDIA_STATUS_LABEL[a.status]?.[locale]})</option>)}
              </select>
            )}
            <Label htmlFor="rel" className="text-xs">{th ? "วันเวลาปล่อยบทเรียน (เวลาไทย)" : "Release (ICT)"}</Label>
            <Input id="rel" type="datetime-local" value={f.release_at} onChange={(e) => setF({ ...f, release_at: e.target.value })} />
            <select className={sel} value={f.prerequisite_lesson_id} onChange={(e) => setF({ ...f, prerequisite_lesson_id: e.target.value })} aria-label="prerequisite">
              <option value="">{th ? "— ไม่มี prerequisite —" : "— no prerequisite —"}</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.title_th}</option>)}
            </select>
            <Textarea placeholder={th ? "เนื้อหา/คำอธิบาย" : "Content"} rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
            <Button type="submit" className="w-full" disabled={addLesson.isPending}>{th ? "บันทึกเป็นฉบับร่าง" : "Save as draft"}</Button>
          </form>
        </aside>
      )}
      {lessons.length > 0 && !locked && <EditReleaseHint />}
    </div>
  );
}
function EditReleaseHint() {
  const { locale } = useI18n();
  return <p className="text-xs text-muted-foreground lg:col-span-2">{locale === "th" ? "ผู้เรียนเห็นเฉพาะบทเรียนที่เผยแพร่ ถึงวันปล่อย ผ่าน prerequisite และสิทธิ์ยังไม่หมดอายุ — ตรวจที่ฐานข้อมูลทุกครั้ง" : "Learners see only published, released lessons whose prerequisite is done and access is active — enforced in the database."}</p>;
}

// ---------------- media ----------------
function MediaTab({ courseId, transcoder }: { courseId: string; transcoder: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const runJob = useServerFn(runTranscodeJob);
  const scorm = useServerFn(processScormPackage);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["ws-media", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("media_assets").select("*, transcode_jobs(id, status, attempts, last_error, updated_at), scorm_packages(version, title, file_count)").eq("course_id", courseId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    refetchInterval: 10_000,
  });
  const inv = () => qc.invalidateQueries({ queryKey: ["ws-media", courseId] });
  async function upload(file: File) {
    const c = classifyUpload(file);
    if ("error" in c) { toast.error(th ? { empty_file: "ไฟล์ว่าง", file_too_large: "ไฟล์ใหญ่เกินกำหนด (วิดีโอ 500MB, PDF 50MB, SCORM 100MB)", unsupported_type: "รองรับ MP4, MOV, PDF, SCORM .zip" }[c.error] ?? c.error : c.error); return; }
    setBusy(true);
    try {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const path = `${courseId}/${crypto.randomUUID()}.${file.name.split(".").pop()!.toLowerCase()}`;
      const up = await supabase.storage.from("course-media").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (up.error) throw up.error;
      const { data, error } = await supabase.from("media_assets").insert({ course_id: courseId, kind: c.kind, storage_path: path, original_name: file.name.slice(0, 300), mime: file.type || "application/octet-stream", size_bytes: file.size, uploaded_by: uid, status: c.kind === "scorm" ? "uploaded" : "ready" }).select("id").single();
      if (error) throw error;
      if (c.kind === "scorm") { const r = await scorm({ data: { assetId: data.id } }); toast.success(`SCORM ${r.version} · ${r.files} files`); }
      else toast.success(c.kind === "video" ? (th ? "อัปโหลดแล้ว ส่งเข้าคิวแปลงไฟล์" : "Uploaded and queued for transcoding") : (th ? "อัปโหลดแล้ว" : "Uploaded"));
    } catch (e) { toast.error(friendlyError(e, locale)); }
    finally { setBusy(false); inv(); }
  }
  const run = useMutation({
    mutationFn: (jobId: string) => runJob({ data: { jobId } }),
    onSuccess: (r) => { toast.error(r.error); inv(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <Label htmlFor="up" className="font-semibold">{th ? "อัปโหลด MP4/MOV, PDF หรือ SCORM (.zip)" : "Upload MP4/MOV, PDF or SCORM (.zip)"}</Label>
        <Input id="up" type="file" accept=".mp4,.mov,.pdf,.zip,video/mp4,video/quicktime,application/pdf,application/zip" disabled={busy} className="max-w-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        {busy && <span className="text-sm">{th ? "กำลังอัปโหลด…" : "Uploading…"}</span>}
        <span className="ml-auto flex items-center gap-2 text-sm">{th ? "ระบบแปลงวิดีโอ" : "Transcoder"} <IntegrationBadge status={transcoder ? "sandbox" : "demo"} /></span>
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} /> : (q.data ?? []).length === 0 ? <EmptyState message={th ? "ยังไม่มีไฟล์" : "No files yet"} /> : (
        <ul className="space-y-2">{q.data!.map((a) => {
          const job = (a.transcode_jobs as unknown as Array<{ id: string; status: string; attempts: number; last_error: string | null }> | null)?.[0] ?? (a.transcode_jobs as any);
          const pkg = (a.scorm_packages as any)?.[0] ?? a.scorm_packages;
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
              <div><div className="font-medium">{a.original_name} <Badge variant="outline">{a.kind}</Badge></div>
                <div className="text-xs text-muted-foreground">{(a.size_bytes / 1024 / 1024).toFixed(1)} MB · {fmtBangkok(a.created_at, locale)}{pkg?.version ? ` · SCORM ${pkg.version} · ${pkg.file_count} files` : ""}</div>
                {(a.error || job?.last_error) && <div className="text-xs text-destructive">{a.error ?? job?.last_error}</div>}</div>
              <div className="flex items-center gap-2">
                <Badge variant={a.status === "ready" ? "default" : a.status === "failed" ? "destructive" : "secondary"}>{MEDIA_STATUS_LABEL[a.status]?.[locale] ?? a.status}</Badge>
                {a.kind === "video" && job?.id && a.status !== "ready" && <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate(job.id)}>{a.status === "failed" ? (th ? "ลองใหม่" : "Retry") : (th ? "เริ่มแปลงไฟล์" : "Start")}</Button>}
              </div>
            </li>
          );
        })}</ul>
      )}
      <p className="text-xs text-muted-foreground">{th ? "สถานะ “พร้อมใช้งาน” ของวิดีโอจะเกิดขึ้นเมื่อระบบแปลงวิดีโอ (HLS) ส่งผลกลับจริงเท่านั้น ระหว่างที่ยังไม่เชื่อม งานจะถูกบันทึกเป็น “แปลงไม่สำเร็จ” และลองใหม่ได้" : "A video becomes Ready only when a real transcoder reports back. Until one is connected, attempts are recorded as failed and can be retried."}</p>
    </div>
  );
}

// ---------------- live ----------------
function LiveTab({ courseId, zoom, gmeet }: { courseId: string; zoom: boolean; gmeet: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [f, setF] = useState({ provider: "zoom", title: "", starts_at: "", duration_minutes: "60", join_url: "" });
  const q = useQuery({ queryKey: ["ws-live", courseId], queryFn: async () => { const { data, error } = await supabase.from("live_sessions").select("*").eq("course_id", courseId).order("starts_at"); if (error) throw error; return data; } });
  const add = useMutation({
    mutationFn: async () => {
      const iso = bangkokLocalToIso(f.starts_at);
      if (f.title.trim().length < 2 || !iso) throw new Error(th ? "กรอกชื่อและวันเวลา" : "Title and time required");
      if (f.join_url && !/^https:\/\//.test(f.join_url)) throw new Error(th ? "ลิงก์ต้องขึ้นต้นด้วย https://" : "Link must be https://");
      const { error } = await supabase.from("live_sessions").insert({ course_id: courseId, provider: f.provider, title: f.title.trim(), starts_at: iso, duration_minutes: Number(f.duration_minutes) || 60, join_url: f.join_url || null });
      if (error) throw error;
    },
    onSuccess: () => { setF({ ...f, title: "", starts_at: "", join_url: "" }); qc.invalidateQueries({ queryKey: ["ws-live", courseId] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-sm"><span>Zoom <IntegrationBadge status={zoom ? "sandbox" : "demo"} /></span><span>Google Meet <IntegrationBadge status={gmeet ? "sandbox" : "demo"} /></span></div>
      <form className="grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <select className={sel} value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} aria-label="provider"><option value="zoom">Zoom</option><option value="gmeet">Google Meet</option></select>
        <Input placeholder={th ? "หัวข้อ" : "Title"} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} aria-label="start" />
        <Input placeholder={th ? "ลิงก์ห้อง https:// (ใส่เอง)" : "Join link https://"} value={f.join_url} onChange={(e) => setF({ ...f, join_url: e.target.value })} />
        <Button type="submit" disabled={add.isPending}>{th ? "เพิ่มนัด" : "Add"}</Button>
      </form>
      {(q.data ?? []).length === 0 ? <EmptyState message={th ? "ยังไม่มีนัดสอนสด" : "No sessions"} /> : (
        <ul className="space-y-2">{q.data!.map((s) => (
          <li key={s.id} className="rounded-lg border bg-card p-3 text-sm"><div className="font-medium">{s.title} · {s.provider === "zoom" ? "Zoom" : "Google Meet"}</div>
            <div className="text-muted-foreground">{fmtBangkok(s.starts_at, locale)} · {s.duration_minutes} {th ? "นาที" : "min"}</div>
            <div className="text-xs">{th ? "สิทธิ์เข้าถึง recording" : "Recording access"}: {th ? "ยังไม่เชื่อม adapter — ตรวจสิทธิ์ recording ไม่ได้" : "adapter not connected — cannot verify recording access"}</div></li>
        ))}</ul>
      )}
    </div>
  );
}

// ---------------- settings ----------------
function SettingsTab({ course, adapters }: { course: { id: string; external_course_key: string | null; content_source: string; last_synced_at: string | null; sync_error: string | null }; adapters?: { openedx: boolean; lrs: boolean; scorm: boolean } | undefined }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const sync = useServerFn(syncFromStudio);
  const [key, setKey] = useState(course.external_course_key ?? "");
  const runs = useQuery({ queryKey: ["ws-runs", course.id], queryFn: async () => { const { data, error } = await supabase.from("course_runs").select("id, term, access_days").eq("course_id", course.id).order("starts_on"); if (error) throw error; return data; } });
  const [days, setDays] = useState<Record<string, string>>({});
  const saveKey = useMutation({
    mutationFn: async () => {
      if (key && !EXTERNAL_KEY_RE.test(key)) throw new Error(th ? "รูปแบบต้องเป็น course-v1:ORG+COURSE+RUN" : "Format: course-v1:ORG+COURSE+RUN");
      const { error } = await supabase.from("courses").update({ external_course_key: key || null }).eq("id", course.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); qc.invalidateQueries({ queryKey: ["workspace", course.id] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const doSync = useMutation({
    mutationFn: () => sync({ data: { courseId: course.id } }),
    onSuccess: (r) => { toast.success(`${r.chapters} chapters · ${r.lessons} lessons`); qc.invalidateQueries(); },
    onError: (e) => { toast.error(friendlyError(e, locale)); qc.invalidateQueries({ queryKey: ["workspace", course.id] }); },
  });
  const saveDays = useMutation({
    mutationFn: async (runId: string) => {
      const v = days[runId] ?? "";
      const n = v === "" ? null : Number(v);
      if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 3650)) throw new Error(th ? "จำนวนวัน 1–3650" : "1–3650 days");
      const { error } = await supabase.from("course_runs").update({ access_days: n }).eq("id", runId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว (มีผลกับการลงทะเบียนที่ยืนยันหลังจากนี้)" : "Saved (applies to future confirmations)"); qc.invalidateQueries({ queryKey: ["ws-runs", course.id] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between"><h3 className="font-semibold">{th ? "ระบบจัดการเนื้อหา" : "Content system"}</h3><IntegrationBadge status={adapters?.openedx ? "sandbox" : "demo"} /></div>
        <Label htmlFor="ek">External course key</Label>
        <div className="flex gap-2"><Input id="ek" className="font-mono" placeholder="course-v1:RUS+CS101+2026_T1" value={key} onChange={(e) => setKey(e.target.value.trim())} /><Button onClick={() => saveKey.mutate()} disabled={saveKey.isPending}>{th ? "บันทึก" : "Save"}</Button></div>
        <p className="text-xs text-muted-foreground">{th ? "บทและบทเรียนใช้ content block identifier รูปแบบ block-v1:… เมื่อซิงก์จากระบบต้นทาง และ portal:<uuid> สำหรับเนื้อหา DEMO" : "Chapters/lessons use block-v1:… identifiers when synced from the source system and portal:<uuid> for DEMO content."}</p>
        <Button variant="outline" disabled={!adapters?.openedx || !course.external_course_key || doSync.isPending} onClick={() => doSync.mutate()}>{th ? "ซิงก์จากระบบต้นทาง (ทางเดียว)" : "Sync from source system (one-way)"}</Button>
        {!adapters?.openedx && <p className="text-xs text-muted-foreground">{th ? "ยังไม่เชื่อมระบบจัดการเนื้อหา — ต้องมี LMS URL และ OAuth client (ใช้ Demo Content Adapter ไปก่อน)" : "Content system not connected — needs LMS URL and OAuth client (Demo Content Adapter in use)."}</p>}
        {course.last_synced_at && <p className="text-xs">{th ? "ซิงก์ล่าสุด" : "Last sync"} {fmtBangkok(course.last_synced_at, locale)}</p>}
        {course.sync_error && <p className="text-xs text-destructive">{friendlyError(course.sync_error, locale)}</p>}
      </div>
      <div className="space-y-2 rounded-lg border bg-card p-4">
        <h3 className="font-semibold">{th ? "อายุสิทธิ์เข้าเรียนต่อรอบ (วัน นับจากวันยืนยันลงทะเบียน)" : "Access duration per run (days from confirmation)"}</h3>
        {(runs.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{th ? "ยังไม่มีรอบเรียน" : "No runs"}</p> : runs.data!.map((r) => (
          <div key={r.id} className="flex items-center gap-2 text-sm"><span className="w-24">{r.term}</span>
            <Input className="w-28" type="number" min="1" max="3650" placeholder={r.access_days ? String(r.access_days) : (th ? "ไม่จำกัด" : "unlimited")} value={days[r.id] ?? ""} onChange={(e) => setDays({ ...days, [r.id]: e.target.value })} aria-label={`${r.term} days`} />
            <Button size="sm" variant="outline" onClick={() => saveDays.mutate(r.id)}>{th ? "บันทึก" : "Save"}</Button>
            <span className="text-xs text-muted-foreground">{r.access_days ? `${r.access_days} ${th ? "วัน" : "days"}` : (th ? "ไม่จำกัด" : "unlimited")}</span></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 rounded-lg border bg-card p-4 text-sm">
        <span>SCORM runtime <IntegrationBadge status={adapters?.scorm ? "connected" : "demo"} /></span>
        <span>xAPI LRS <IntegrationBadge status={adapters?.lrs ? "sandbox" : "demo"} /></span>
      </div>
    </div>
  );
}
