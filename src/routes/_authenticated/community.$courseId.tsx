import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { AnnouncementComposer, AnnouncementList } from "@/components/comms/Announcements";
import { Forum } from "@/components/comms/Forum";
import { Chat } from "@/components/comms/Chat";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/community/$courseId")({
  head: () => ({
    meta: [
      { title: "ประกาศ ถาม-ตอบ และแชตรายวิชา — RUS-EdX" },
      { name: "description", content: "ประกาศรายวิชา กระดานถาม-ตอบ และห้องแชตที่ตรวจสิทธิ์สมาชิกทุกครั้ง" },
      { property: "og:title", content: "ชุมชนรายวิชา — RUS-EdX" },
      { property: "og:description", content: "Announcement, Q&A Forum และแชต" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CommunityPage,
});

function CommunityPage() {
  const { courseId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["community", courseId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [c, view, teach, post, runs] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en").eq("id", courseId).maybeSingle(),
        supabase.rpc("can_view_course", { _uid: uid, _course: courseId }),
        supabase.rpc("can_teach_course", { _uid: uid, _course: courseId }),
        supabase.rpc("can_post_course", { _uid: uid, _course: courseId }),
        supabase.from("course_runs").select("id, term").eq("course_id", courseId),
      ]);
      if (c.error) throw c.error;
      return { uid, course: c.data, canView: !!view.data, canTeach: !!teach.data, canPost: !!post.data, runs: runs.data ?? [] };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.course || !d.canView) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "เฉพาะสมาชิกของรายวิชานี้" : "Course members only"} /></div>;
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-8">
      <Link to="/courses/$courseId" params={{ courseId }} className="text-sm text-muted-foreground hover:underline">← {d.course.code}</Link>
      <h1 className="text-3xl font-bold text-brand-ink">{th ? "ชุมชนรายวิชา" : "Course community"} · {th ? d.course.title_th : d.course.title_en || d.course.title_th}</h1>
      <Tabs defaultValue="ann">
        <TabsList><TabsTrigger value="ann">{th ? "ประกาศ" : "Announcements"}</TabsTrigger><TabsTrigger value="qa">{th ? "ถาม-ตอบ" : "Q&A"}</TabsTrigger><TabsTrigger value="chat">{th ? "แชต" : "Chat"}</TabsTrigger></TabsList>
        <TabsContent value="ann" className="mt-4 space-y-4">
          {d.canTeach && <AnnouncementComposer scope={{ audiences: ["course", "run"], courseId, runs: d.runs }} onDone={() => q.refetch()} />}
          <AnnouncementList courseId={courseId} />
        </TabsContent>
        <TabsContent value="qa" className="mt-4"><Forum courseId={courseId} canPost={d.canPost} canModerate={d.canTeach} uid={d.uid} /></TabsContent>
        <TabsContent value="chat" className="mt-4"><Chat courseId={courseId} canPost={d.canPost} canTeach={d.canTeach} uid={d.uid} /></TabsContent>
      </Tabs>
    </div>
  );
}
