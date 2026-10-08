import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadingState } from "@/components/states";
import { AnnouncementComposer, AnnouncementList, type ComposeScope } from "@/components/comms/Announcements";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/announcements")({
  head: () => ({
    meta: [
      { title: "ประกาศ — RUS-EdX" },
      { name: "description", content: "ประกาศจากรายวิชา คณะ และมหาวิทยาลัยตามกลุ่มเป้าหมาย" },
      { property: "og:title", content: "ประกาศ — RUS-EdX" },
      { property: "og:description", content: "ประกาศตามกลุ่มเป้าหมาย" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnnouncementsPage,
});

function AnnouncementsPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const { data: account, isLoading } = useAccount();
  const fac = useQuery({ queryKey: ["faculties-list"], queryFn: async () => (await supabase.from("faculties").select("id, name_th").order("name_th")).data ?? [] });
  if (isLoading) return <LoadingState />;
  const mine = new Set((account?.roles ?? []).filter((r) => r.role === "faculty_admin").map((r) => r.faculty_id));
  const audiences: ComposeScope["audiences"] = [];
  if (mine.size || account?.isAdmin) audiences.push("faculty");
  if (account?.isAdmin) audiences.push("all");
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
      <h1 className="text-3xl font-bold text-brand-ink">{th ? "ประกาศ" : "Announcements"}</h1>
      {audiences.length > 0 && <AnnouncementComposer scope={{ audiences, faculties: (fac.data ?? []).filter((f) => account?.isAdmin || mine.has(f.id)) }} onDone={() => qc.invalidateQueries({ queryKey: ["announcements"] })} />}
      <AnnouncementList />
    </div>
  );
}
