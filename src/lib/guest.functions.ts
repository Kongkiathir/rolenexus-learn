import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie, deleteCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { GUEST_COOKIE, canClaim, canViewMore, isSessionActive } from "./guest-rules";

async function sha256(input: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function loadSettings() {
  const db = await admin();
  const { data } = await db.from("app_settings").select("value").eq("key", "guest_preview").maybeSingle();
  const v = (data?.value ?? {}) as { enabled?: boolean; session_minutes?: number; max_lessons?: number };
  return { enabled: v.enabled ?? false, session_minutes: v.session_minutes ?? 30, max_lessons: v.max_lessons ?? 3 };
}

async function currentSession() {
  const token = getCookie(GUEST_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = await admin();
  const { data } = await db
    .from("guest_sessions")
    .select("id, expires_at, claimed_by, created_at")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  return data;
}

async function viewedIds(sessionId: string) {
  const db = await admin();
  const { data } = await db.from("guest_views").select("lesson_id").eq("session_id", sessionId);
  return (data ?? []).map((r) => r.lesson_id);
}

export const getGuestPreview = createServerFn({ method: "POST" }).handler(async () => {
  const settings = await loadSettings();
  if (!settings.enabled) return { settings, courses: [], session: null };
  const db = await admin();
  const { data: courses, error } = await db
    .from("courses")
    .select("id, code, title_th, title_en, is_demo, lessons(id, title_th, title_en, is_public, position)")
    .eq("is_public_preview", true)
    .order("code");
  if (error) throw new Error("load_failed");
  const cleaned = (courses ?? []).map((c) => ({
    ...c,
    lessons: (c.lessons ?? []).filter((l) => l.is_public).sort((a, b) => a.position - b.position),
  }));
  const s = await currentSession();
  const session =
    s && isSessionActive(s) ? { expires_at: s.expires_at, viewed: await viewedIds(s.id) } : null;
  return { settings, courses: cleaned, session };
});

export const startGuestSession = createServerFn({ method: "POST" }).handler(async () => {
  const settings = await loadSettings();
  if (!settings.enabled) throw new Error("guest_disabled");
  const existing = await currentSession();
  if (existing && isSessionActive(existing)) return { expires_at: existing.expires_at };
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  const expires = new Date(Date.now() + settings.session_minutes * 60_000);
  const db = await admin();
  const { error } = await db
    .from("guest_sessions")
    .insert({ token_hash: await sha256(token), expires_at: expires.toISOString() });
  if (error) throw new Error("start_failed");
  setCookie(GUEST_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: settings.session_minutes * 60 + 86400,
  });
  return { expires_at: expires.toISOString() };
});

export const viewGuestLesson = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ lessonId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const settings = await loadSettings();
    if (!settings.enabled) throw new Error("guest_disabled");
    const s = await currentSession();
    if (!s || !isSessionActive(s)) throw new Error("session_expired");
    const db = await admin();
    const { data: lesson } = await db
      .from("lessons")
      .select("id, title_th, title_en, body, is_public, is_demo, courses!inner(is_public_preview)")
      .eq("id", data.lessonId)
      .maybeSingle();
    if (!lesson || !lesson.is_public || !lesson.courses?.is_public_preview) throw new Error("not_public");
    const viewed = await viewedIds(s.id);
    if (!canViewMore(viewed, lesson.id, settings.max_lessons)) throw new Error("limit_reached");
    if (!viewed.includes(lesson.id)) {
      await db.from("guest_views").insert({ session_id: s.id, lesson_id: lesson.id });
    }
    return { id: lesson.id, title_th: lesson.title_th, title_en: lesson.title_en, body: lesson.body, is_demo: lesson.is_demo };
  });

/** Merge guest history into the signed-in account. Ownership = possession of this browser's httpOnly token. */
export const claimGuestHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await currentSession();
    const check = canClaim(s);
    if (!check.ok) return { claimed: 0, reason: check.error };
    const db = await admin();
    // Conditional update prevents double-claim races.
    const { data: updated } = await db
      .from("guest_sessions")
      .update({ claimed_by: context.userId, claimed_at: new Date().toISOString() })
      .eq("id", s!.id)
      .is("claimed_by", null)
      .select("id");
    if (!updated?.length) return { claimed: 0, reason: "already_claimed" };
    const { data: views } = await db.from("guest_views").select("lesson_id, viewed_at").eq("session_id", s!.id);
    if (views?.length) {
      await db.from("lesson_views").insert(
        views.map((v) => ({ user_id: context.userId, lesson_id: v.lesson_id, viewed_at: v.viewed_at, source: "guest" })),
      );
    }
    await db.from("audit_logs").insert({
      actor_id: context.userId,
      action: "GUEST_CLAIM",
      table_name: "guest_sessions",
      record_id: s!.id,
      new_data: { views: views?.length ?? 0 },
    });
    deleteCookie(GUEST_COOKIE, { path: "/" });
    return { claimed: views?.length ?? 0, reason: null };
  });
