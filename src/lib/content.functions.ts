import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid = z.string().uuid();

async function assertTeach(supabase: any, uid: string, courseId: string) {
  const { data } = await supabase.rpc("can_teach_course", { _uid: uid, _course: courseId });
  if (!data) throw new Error("forbidden");
}

/** Status of content adapters, computed from server-held credentials only. */
export const getContentAdapters = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { openedxConfig, transcoderConfigured } = await import("@/lib/content.server");
    return {
      openedx: !!openedxConfig(),
      transcoder: transcoderConfigured(),
      lrs: !!(process.env["XAPI_LRS_ENDPOINT"] && process.env["XAPI_LRS_KEY"] && process.env["XAPI_LRS_SECRET"]),
      zoom: !!(process.env["ZOOM_ACCOUNT_ID"] && process.env["ZOOM_CLIENT_ID"] && process.env["ZOOM_CLIENT_SECRET"]),
      gmeet: !!(process.env["GOOGLE_MEET_CLIENT_ID"] && process.env["GOOGLE_MEET_CLIENT_SECRET"]),
      scorm: !!process.env["SCORM_LAUNCH_SECRET"],
    };
  });

/** One-way sync Studio -> portal. Studio owns structure; portal edits to synced rows are blocked by a DB trigger. */
export const syncFromStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ courseId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: course } = await context.supabase.from("courses").select("id, faculty_id, external_course_key").eq("id", data.courseId).single();
    if (!course) throw new Error("not_found");
    const { data: fa } = await context.supabase.rpc("is_faculty_admin", { _uid: context.userId, _faculty: course.faculty_id });
    if (!fa) throw new Error("forbidden");
    if (!course.external_course_key) throw new Error("external_key_required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchStudioOutline } = await import("@/lib/content.server");
    let outline;
    try { outline = await fetchStudioOutline(course.external_course_key); }
    catch (e) {
      const msg = e instanceof Error ? e.message : "sync_failed";
      await supabaseAdmin.from("courses").update({ sync_error: msg }).eq("id", course.id);
      throw new Error(msg);
    }
    let lessons = 0;
    for (const [ci, ch] of outline.chapters.entries()) {
      const { data: row, error } = await supabaseAdmin.from("course_chapters").upsert(
        { course_id: course.id, block_id: ch.block, title_th: ch.title.slice(0, 300), title_en: ch.title.slice(0, 300), position: ci + 1, status: "published", source: "openedx" },
        { onConflict: "course_id,block_id" }).select("id").single();
      if (error) throw new Error(error.message);
      for (const [li, l] of ch.lessons.entries()) {
        const { data: ex } = await supabaseAdmin.from("lessons").select("id").eq("course_id", course.id).eq("block_id", l.block).maybeSingle();
        const vals = { course_id: course.id, chapter_id: row.id, block_id: l.block, title_th: l.title.slice(0, 200), title_en: l.title.slice(0, 200), position: li + 1, status: "published", source: "openedx", kind: "text", body: "" };
        const r = ex ? await supabaseAdmin.from("lessons").update(vals).eq("id", ex.id) : await supabaseAdmin.from("lessons").insert(vals);
        if (r.error) throw new Error(r.error.message);
        lessons++;
      }
    }
    await supabaseAdmin.from("courses").update({ content_source: "openedx", last_synced_at: new Date().toISOString(), sync_error: null }).eq("id", course.id);
    await supabaseAdmin.from("audit_logs").insert({ actor_id: context.userId, action: "STUDIO_SYNC", table_name: "courses", record_id: course.id, new_data: { chapters: outline.chapters.length, lessons } });
    return { chapters: outline.chapters.length, lessons };
  });

/** Runs a queued transcode job. Without a configured transcoder the attempt is recorded as failed (retryable) — never as ready. */
export const runTranscodeJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: job } = await context.supabase.from("transcode_jobs").select("id, status, media_assets(course_id)").eq("id", data.jobId).single();
    if (!job) throw new Error("not_found");
    await assertTeach(context.supabase, context.userId, (job.media_assets as any).course_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { transcoderConfigured } = await import("@/lib/content.server");
    const err = transcoderConfigured()
      ? "Transcoder adapter for the configured provider is not implemented yet"
      : "Video transcoder not connected — waiting for provider credentials";
    const { error } = await supabaseAdmin.rpc("transcode_record", { _job: job.id, _status: "failed", _provider: "none", _external: "", _stream: "", _error: err, _actor: context.userId });
    if (error) throw new Error(error.message);
    return { status: "failed", error: err };
  });

/** Unpacks an uploaded SCORM zip into private storage and records the package. */
export const processScormPackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ assetId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: asset } = await context.supabase.from("media_assets").select("id, course_id, kind, storage_path").eq("id", data.assetId).single();
    if (!asset || asset.kind !== "scorm") throw new Error("not_found");
    await assertTeach(context.supabase, context.userId, asset.course_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { unzipSync } = await import("fflate");
    const { parseManifest, safePath, contentType } = await import("@/lib/scorm-manifest");
    const fail = async (msg: string) => { await supabaseAdmin.from("media_assets").update({ status: "failed", error: msg }).eq("id", asset.id); throw new Error(msg); };
    const { data: blob, error: de } = await supabaseAdmin.storage.from("course-media").download(asset.storage_path);
    if (de || !blob) return fail("download_failed");
    let files: Record<string, Uint8Array>;
    try { files = unzipSync(new Uint8Array(await blob.arrayBuffer())); } catch { return fail("invalid_zip"); }
    const names = Object.keys(files).filter((n) => !n.endsWith("/"));
    if (names.length > 2000) return fail("too_many_files");
    const manifestName = names.find((n) => n.toLowerCase() === "imsmanifest.xml");
    if (!manifestName) return fail("imsmanifest_missing");
    let m;
    try { m = parseManifest(new TextDecoder().decode(files[manifestName])); } catch (e) { return fail(e instanceof Error ? e.message : "invalid_manifest"); }
    if (!names.includes(m.launch)) return fail("launch_file_missing");
    const pkgId = crypto.randomUUID();
    for (const n of names) {
      let p: string;
      try { p = safePath(n); } catch { return fail("unsafe_path_in_zip"); }
      const { error } = await supabaseAdmin.storage.from("scorm-content").upload(`${pkgId}/${p}`, files[n]!, { contentType: contentType(p), upsert: true });
      if (error) return fail("upload_failed: " + error.message);
    }
    const { error: ie } = await supabaseAdmin.from("scorm_packages").insert({ id: pkgId, asset_id: asset.id, course_id: asset.course_id, version: m.version, title: m.title, launch_path: m.launch, file_count: names.length });
    if (ie) return fail(ie.message);
    await supabaseAdmin.from("media_assets").update({ status: "ready", error: null }).eq("id", asset.id);
    return { packageId: pkgId, version: m.version, files: names.length };
  });

/** Issues a short-lived launch URL after the database confirms the learner may open this lesson. */
export const scormLaunch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lessonId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: att, error } = await context.supabase.rpc("scorm_get_attempt", { _lesson: data.lessonId });
    if (error) throw new Error(error.message);
    const a = att as { package_id: string; version: "1.2" | "2004"; launch_path: string; cmi: Record<string, string>; resumed: boolean; title: string };
    const { makeScormToken } = await import("@/lib/content.server");
    const token = makeScormToken(a.package_id, context.userId);
    return { url: `/api/public/scorm/${token}/${a.launch_path}`, version: a.version, cmi: a.cmi, resumed: a.resumed, title: a.title };
  });

/** Records an xAPI statement (built server-side) and delivers it to the authenticated LRS when one is configured. */
export const recordXapi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    lessonId: uuid,
    verb: z.enum(["experienced", "completed", "passed", "failed", "answered", "progressed"]),
    result: z.object({ completion: z.boolean().optional(), success: z.boolean().optional(), score: z.object({ scaled: z.number().min(-1).max(1) }).optional(), duration: z.string().max(40).optional() }).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("xapi_record", { _lesson: data.lessonId, _verb: data.verb, _result: (data.result ?? null) as any });
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("xapi_statements").select("statement").eq("id", id as unknown as string).single();
    const { sendToLrs } = await import("@/lib/content.server");
    const r = await sendToLrs(row?.statement);
    await supabaseAdmin.from("xapi_statements").update({ status: r.status, last_error: r.error ?? null, lrs_endpoint: r.endpoint ?? null, attempts: 1, sent_at: r.status === "sent" ? new Date().toISOString() : null }).eq("id", id as unknown as string);
    return { id: id as unknown as string, status: r.status };
  });
