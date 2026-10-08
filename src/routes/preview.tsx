import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Lock, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { friendlyError, useI18n } from "@/lib/i18n";
import { getGuestPreview, startGuestSession, viewGuestLesson } from "@/lib/guest.functions";

export const Route = createFileRoute("/preview")({
  head: () => ({
    meta: [
      { title: "ทดลองเรียน — RUS-EdX" },
      { name: "description", content: "ทดลองเรียนบทเรียนสาธารณะของ RUS-EdX ก่อนสมัครสมาชิก" },
      { property: "og:title", content: "ทดลองเรียน — RUS-EdX" },
      { property: "og:description", content: "ทดลองเรียนบทเรียนสาธารณะก่อนสมัครสมาชิก" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Preview,
});

function Preview() {
  const { t, pick, locale } = useI18n();
  const qc = useQueryClient();
  const getFn = useServerFn(getGuestPreview);
  const startFn = useServerFn(startGuestSession);
  const viewFn = useServerFn(viewGuestLesson);
  const q = useQuery({ queryKey: ["guest"], queryFn: () => getFn() });
  const [lesson, setLesson] = useState<Awaited<ReturnType<typeof viewGuestLesson>> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const start = useMutation({
    mutationFn: () => startFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["guest"] }),
    onError: (e) => setErr(friendlyError(e, locale)),
  });
  const view = useMutation({
    mutationFn: (lessonId: string) => viewFn({ data: { lessonId } }),
    onSuccess: (l) => { setLesson(l); setErr(null); qc.invalidateQueries({ queryKey: ["guest"] }); },
    onError: (e) => setErr(friendlyError(e, locale)),
  });

  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <div className="mx-auto max-w-3xl p-6"><ErrorState onRetry={() => q.refetch()} /></div>;
  const d = q.data!;
  const max = d.settings.max_lessons;
  const viewed = d.session?.viewed ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-ink">{t("guest_title")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("demo_notice")}</p>
      {!d.settings.enabled ? (
        <div className="mt-8"><EmptyState message={t("guest_disabled")} /></div>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-card">
            {d.session ? (
              <>
                <span className="font-medium">{t("guest_left", { n: Math.max(0, max - viewed.length) })}</span>
                <span className="text-sm text-muted-foreground">{t("guest_expires")}: {new Date(d.session.expires_at).toLocaleTimeString(locale === "th" ? "th-TH" : "en-US")}</span>
              </>
            ) : (
              <>
                <span className="text-sm">{t("guest_limit", { n: max })} · {d.settings.session_minutes} min</span>
                <Button onClick={() => start.mutate()} disabled={start.isPending}>{start.isPending ? t("loading") : t("guest_start")}</Button>
              </>
            )}
            <Link to="/auth" search={{ mode: "signup" }} className="ml-auto text-sm text-brand-ink underline">{t("guest_signup_cta")}</Link>
          </div>
          {err && <p role="alert" className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}

          <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
            <div className="space-y-4">
              {d.courses.length === 0 && <EmptyState message={t("no_lessons")} />}
              {d.courses.map((c) => (
                <div key={c.id} className="rounded-xl border bg-card p-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">{pick(c.title_th, c.title_en)}</h2>
                    {c.is_demo && <DemoBadge />}
                  </div>
                  <ul className="mt-3 space-y-1">
                    {c.lessons.map((l) => {
                      const seen = viewed.includes(l.id);
                      const locked = !d.session || (!seen && viewed.length >= max);
                      return (
                        <li key={l.id}>
                          <button
                            disabled={locked || view.isPending}
                            onClick={() => view.mutate(l.id)}
                            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {locked ? <Lock className="h-4 w-4" /> : <Eye className="h-4 w-4 text-brand-ink" />}
                            {pick(l.title_th, l.title_en)}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <article className="min-h-48 rounded-xl border bg-card p-6">
              {view.isPending ? <LoadingState /> : lesson ? (
                <>
                  <div className="flex items-center gap-2"><h2 className="text-xl font-semibold">{pick(lesson.title_th, lesson.title_en)}</h2>{lesson.is_demo && <DemoBadge />}</div>
                  <p className="mt-4 whitespace-pre-wrap leading-relaxed">{lesson.body}</p>
                </>
              ) : <EmptyState message={d.session ? (locale === "th" ? "เลือกบทเรียนทางซ้าย" : "Pick a lesson") : t("guest_start")} />}
            </article>
          </div>
        </>
      )}
    </div>
  );
}
