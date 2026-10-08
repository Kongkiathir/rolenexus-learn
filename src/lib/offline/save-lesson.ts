import { supabase } from "@/integrations/supabase/client";
import { saveLesson, setActiveUser, type OfflineLesson } from "./store";

export const MAX_OFFLINE_BYTES = 300 * 1024 * 1024;

/** Download a lesson the teacher allowed for offline use into THIS account's device storage. */
export async function downloadLessonForOffline(lessonId: string) {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  if (!uid) throw new Error("not_authorized");
  const { data, error } = await supabase.rpc("offline_lesson_package", { _lesson: lessonId });
  if (error) throw error;
  const p = data as unknown as OfflineLesson & { media_path: string | null; media_bucket: string | null };
  let blob: Blob | null = null;
  if (p.media_path && p.media_bucket) {
    if ((p.media_size ?? 0) > MAX_OFFLINE_BYTES) throw new Error("offline_too_large");
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.usage != null && est.quota - est.usage < (p.media_size ?? 0) * 1.1) throw new Error("offline_no_space");
    const { data: s, error: se } = await supabase.storage.from(p.media_bucket).createSignedUrl(p.media_path, 600);
    if (se) throw se;
    const r = await fetch(s.signedUrl);
    if (!r.ok) throw new Error("offline_media_unavailable");
    blob = await r.blob();
  }
  await navigator.storage?.persist?.().catch(() => false);
  await saveLesson(uid, {
    lesson_id: p.lesson_id, course_id: p.course_id, course_title: p.course_title, title: p.title, kind: p.kind, body: p.body,
    media_mime: p.media_mime, media_size: p.media_size, offline_until: p.offline_until, packaged_at: p.packaged_at, saved_at: new Date().toISOString(),
  }, blob);
  setActiveUser(uid);
  return p.offline_until;
}
