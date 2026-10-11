import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { useI18n } from "@/lib/i18n";
import { CourseThumbnail } from '@/components/CourseThumbnail';

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "หน้าหลัก — RUS-EdX" },
      { name: "description", content: "รายวิชาและบทบาทของคุณใน RUS-EdX" },
      { property: "og:title", content: "หน้าหลัก — RUS-EdX" },
      { property: "og:description", content: "รายวิชาและบทบาทของคุณ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { t, pick } = useI18n();
  const acc = useAccount();
  const courses = useQuery({
    queryKey: ["my-courses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("id, code, title_th, title_en, thumbnail_url, thumbnail_focus, thumbnail_alt, is_demo, faculties(name_th, name_en)")
        .order("code");
      if (error) throw error;
      return data;
    },
  });

  if (acc.isLoading) return <LoadingState />;
  if (acc.isError) return <div className="p-6"><ErrorState onRetry={() => acc.refetch()} /></div>;
  const status = acc.data?.profile?.status;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-ink">{t("dashboard")}</h1>
      {status && status !== "active" && (
        <div role="alert" className="mt-6 rounded-xl border border-warning bg-warning/15 p-5">
          <p className="font-semibold">{status === "pending" ? t("pending_title") : t("suspended_title")}</p>
          <p className="text-sm text-muted-foreground">{status === "pending" ? t("pending_body") : acc.data?.profile?.status_reason}</p>
        </div>
      )}
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{t("my_roles")}</h2>
        <div className="flex flex-wrap gap-2">
          {acc.data?.roles.length ? acc.data.roles.map((r) => (
            <Badge key={r.id} variant="secondary">{r.role}{r.faculty_id ? " · faculty" : r.course_id ? " · course" : ""}</Badge>
          )) : <span className="text-sm text-muted-foreground">—</span>}
        </div>
      </section>
      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold">{t("my_courses")}</h2>
        {courses.isLoading ? <LoadingState /> : courses.isError ? <ErrorState onRetry={() => courses.refetch()} /> : !courses.data?.length ? (
          <EmptyState message={t("empty_courses")} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.data.map((c) => (
              <Link key={c.id} to="/courses/$courseId" params={{ courseId: c.id }} className="min-w-0 rounded-xl border bg-card p-5 shadow-card transition hover:border-primary">
                <CourseThumbnail alt={c.thumbnail_alt} url={c.thumbnail_url} focus={c.thumbnail_focus} title={pick(c.title_th, c.title_en)} className="-mx-5 -mt-5 mb-4 rounded-t-xl" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-muted-foreground">{c.code}</span>
                  {c.is_demo && <DemoBadge />}
                </div>
                <p className="mt-2 font-semibold">{pick(c.title_th, c.title_en)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{c.faculties ? pick(c.faculties.name_th, c.faculties.name_en) : ""}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
