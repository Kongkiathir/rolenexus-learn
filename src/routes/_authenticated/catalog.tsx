import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RunCatalog } from "@/components/RunCatalog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { AccessBadge, FacultyMark, KindLabel, RequirementLabel } from "@/components/catalog-ui";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/catalog")({
  head: () => ({
    meta: [
      { title: "แคตตาล็อกรายวิชาและหลักสูตร — RUS-EdX" },
      { name: "description", content: "รายวิชา ชุดวิชา Micro Module และ Learning Path ที่เปิดสอน" },
      { property: "og:title", content: "แคตตาล็อก — RUS-EdX" },
      { property: "og:description", content: "รายวิชา ชุดวิชา และ Learning Path" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Catalog,
});

function useCatalog() {
  return useQuery({
    queryKey: ["catalog"],
    queryFn: async () => {
      const [courses, runs, programs, links, paths, items, faculties, mine] = await Promise.all([
        supabase.rpc("catalog_courses"),
        supabase.from("course_runs").select("*").eq("status", "open").order("term"),
        supabase.from("programs").select("*").eq("is_published", true).order("code"),
        supabase.from("program_courses").select("*").order("position"),
        supabase.from("learning_paths").select("*").eq("is_published", true).order("code"),
        supabase.from("learning_path_items").select("*").order("position"),
        supabase.from("faculties").select("id, code, name_th, name_en, color, logo_url").order("code"),
        supabase.from("run_enrollments").select("run_id"),
      ]);
      const err = [courses, runs, programs, links, paths, items, faculties, mine].find((r) => r.error)?.error;
      if (err) throw err;
      return {
        courses: courses.data ?? [],
        runs: runs.data ?? [],
        programs: programs.data ?? [],
        links: links.data ?? [],
        paths: paths.data ?? [],
        items: items.data ?? [],
        faculties: faculties.data ?? [],
        enrolled: new Set((mine.data ?? []).map((r) => r.run_id)),
      };
    },
  });
}

function Catalog() {
  const { pick, locale } = useI18n();
  const q = useCatalog();
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <div className="mx-auto max-w-3xl p-6"><ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /></div>;
  const d = q.data!;
  const courseById = new Map(d.courses.map((c) => [c.id, c]));
  const fac = (id: string) => d.faculties.find((f) => f.id === id);
  const courseName = (id: string) => {
    const c = courseById.get(id);
    return c ? `${c.code} ${pick(c.title_th, c.title_en)}` : "—";
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-ink">{locale === "th" ? "แคตตาล็อก" : "Catalog"}</h1>
      <Tabs defaultValue="runs" className="mt-6">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="runs">{locale === "th" ? "รายวิชา & Coming Soon" : "Courses & Coming Soon"}</TabsTrigger>
          <TabsTrigger value="programs">{locale === "th" ? "หลักสูตร / ชุดวิชา" : "Programs"}</TabsTrigger>
          <TabsTrigger value="paths">Learning Path</TabsTrigger>
        </TabsList>

        <TabsContent value="runs"><RunCatalog /></TabsContent>

        <TabsContent value="programs">
          {!d.programs.length ? <EmptyState message={locale === "th" ? "ยังไม่มีหลักสูตรที่เผยแพร่" : "No published programs"} /> : (
            <div className="mt-4 space-y-4">
              {d.programs.map((p) => (
                <div key={p.id} className="rounded-xl border bg-card p-5 shadow-card">
                  <div className="flex flex-wrap items-center gap-2">
                    <KindLabel kind={p.kind} />
                    <AccessBadge access={p.access} price={Number(p.price)} />
                    {p.is_demo && <DemoBadge />}
                  </div>
                  <Link to="/programs/$programId" params={{ programId: p.id }} className="mt-2 block text-lg font-semibold hover:text-brand-ink">{pick(p.title_th, p.title_en)}</Link>
                  <p className="text-sm text-muted-foreground">
                    {locale === "th" ? `ผ่านเมื่อ: ผ่านวิชาบังคับทั้งหมด และวิชาเลือก ${p.min_electives} วิชา` : `Pass: all required + ${p.min_electives} elective(s)`}
                  </p>
                  <ul className="mt-3 space-y-1 text-sm">
                    {d.links.filter((l) => l.program_id === p.id).map((l) => (
                      <li key={l.course_id} className="flex items-center gap-2"><RequirementLabel r={l.requirement} />{courseName(l.course_id)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="paths">
          {!d.paths.length ? <EmptyState message={locale === "th" ? "ยังไม่มี Learning Path" : "No learning paths"} /> : (
            <div className="mt-4 space-y-4">
              {d.paths.map((lp) => (
                <div key={lp.id} className="rounded-xl border bg-card p-5 shadow-card">
                  <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{pick(lp.title_th, lp.title_en)}</h2>{lp.is_demo && <DemoBadge />}</div>
                  <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                    {d.items.filter((i) => i.path_id === lp.id).map((i) => (
                      <li key={i.id}>
                        {i.course_id && courseName(i.course_id)}
                        {i.program_id && (pick(d.programs.find((p) => p.id === i.program_id)?.title_th ?? "—", d.programs.find((p) => p.id === i.program_id)?.title_en))}
                        {i.child_path_id && `↳ ${d.paths.find((x) => x.id === i.child_path_id)?.title_th ?? "Learning Path"}`}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
