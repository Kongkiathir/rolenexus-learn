import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

export const Route = createFileRoute("/_authenticated/quiz/$quizId")({
  head: () => ({
    meta: [
      { title: "แบบทดสอบ — RUS-EdX" },
      { name: "description", content: "รายละเอียดแบบทดสอบ เวลาสอบ จำนวนครั้ง และผลสอบของคุณ" },
      { property: "og:title", content: "แบบทดสอบ — RUS-EdX" },
      { property: "og:description", content: "เริ่มหรือทำแบบทดสอบต่อ พร้อมดูคะแนนเมื่อเปิดเผย" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuizPage,
});

const RELEASE = {
  after_submit: { th: "ทันทีหลังส่ง", en: "right after submitting" },
  after_close: { th: "หลังปิดการสอบ", en: "after the exam closes" },
  manual: { th: "เมื่อผู้สอนประกาศ", en: "when the instructor releases it" },
  never: { th: "ไม่เปิดเผย", en: "never" },
} as const;
const STATUS = {
  in_progress: { th: "กำลังทำ", en: "In progress" },
  submitted: { th: "ส่งแล้ว", en: "Submitted" },
  auto_submitted: { th: "ส่งอัตโนมัติเมื่อหมดเวลา", en: "Auto-submitted at time-up" },
} as const;

function QuizPage() {
  const { quizId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["quiz", quizId],
    queryFn: async () => {
      const [quiz, mine] = await Promise.all([
        supabase.from("quizzes").select("*").eq("id", quizId).maybeSingle(),
        supabase.rpc("my_quiz_attempts", { _quiz: quizId }),
      ]);
      if (quiz.error) throw quiz.error;
      if (mine.error) throw mine.error;
      return { quiz: quiz.data, mine: mine.data as { can_take: boolean; attempts: Array<{ id: string; attempt_no: number; status: keyof typeof STATUS; started_at: string; submitted_at: string | null; score: number | null; max_score: number }> } };
    },
  });
  const start = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("start_attempt", { _quiz: quizId });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => nav({ to: "/attempt/$attemptId", params: { attemptId: id } }),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const quiz = q.data!.quiz;
  if (!quiz) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "ไม่พบแบบทดสอบ" : "Quiz not found"} /></div>;
  const attempts = q.data!.mine.attempts;
  const open = attempts.find((a) => a.status === "in_progress");
  const used = attempts.length;
  const now = Date.now();
  const notOpen = quiz.opens_at && new Date(quiz.opens_at).getTime() > now;
  const closed = quiz.status !== "published" || (quiz.closes_at && new Date(quiz.closes_at).getTime() <= now);
  const canStart = q.data!.mine.can_take && (open || (!notOpen && !closed && used < quiz.max_attempts));
  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-6 px-4 py-8 [overflow-wrap:anywhere]">
      <div>
        <Link to="/courses/$courseId" params={{ courseId: quiz.course_id }} className="text-sm text-muted-foreground hover:underline">← {th ? "กลับไปรายวิชา" : "Back to course"}</Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-bold text-brand-ink">{quiz.title}</h1>
          {quiz.is_demo && <DemoBadge />}
        </div>
        {quiz.description && <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{quiz.description}</p>}
      </div>
      <dl className="grid gap-3 rounded-xl border bg-card p-5 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">{th ? "เวลาสอบ" : "Time limit"}</dt><dd className="font-medium">{quiz.time_limit_minutes} {th ? "นาที (จับเวลาที่เซิร์ฟเวอร์)" : "min (server-timed)"}</dd></div>
        <div><dt className="text-muted-foreground">{th ? "จำนวนครั้ง" : "Attempts"}</dt><dd className="font-medium">{used} / {quiz.max_attempts}</dd></div>
        <div><dt className="text-muted-foreground">{th ? "เปิดสอบ" : "Opens"}</dt><dd className="font-medium">{quiz.opens_at ? fmtBangkok(quiz.opens_at, locale) : "—"}</dd></div>
        <div><dt className="text-muted-foreground">{th ? "ปิดสอบ" : "Closes"}</dt><dd className="font-medium">{quiz.closes_at ? fmtBangkok(quiz.closes_at, locale) : "—"}</dd></div>
        <div><dt className="text-muted-foreground">{th ? "แสดงคะแนน" : "Score shown"}</dt><dd className="font-medium">{RELEASE[quiz.score_release as keyof typeof RELEASE][locale]}</dd></div>
        <div><dt className="text-muted-foreground">{th ? "แสดงเฉลย" : "Answer key shown"}</dt><dd className="font-medium">{RELEASE[quiz.key_release as keyof typeof RELEASE][locale]}</dd></div>
      </dl>
      <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <p>{th
          ? "ระหว่างสอบ ระบบบันทึกเมื่อคุณออกจากหน้าสอบหรือสลับแท็บ และส่งให้ผู้สอนดูประกอบการพิจารณา ข้อมูลนี้ไม่ใช่หลักฐานการทุจริต และเว็บเบราว์เซอร์ทั่วไปป้องกันการเปิดแท็บอื่นหรือการโกงทุกรูปแบบไม่ได้"
          : "During the exam, leaving the page or switching tabs is recorded and shown to the instructor as context. It is not proof of misconduct, and a normal web browser cannot prevent other tabs or every form of cheating."}</p>
      </div>
      {!q.data!.mine.can_take && <p className="rounded-md bg-muted p-3 text-sm">{th ? "บัญชีนี้ไม่มีสิทธิ์ทำแบบทดสอบ (เฉพาะผู้เรียนที่ลงทะเบียนและสิทธิ์ยังไม่หมดอายุ; Observer ดูได้อย่างเดียว)" : "This account cannot take the quiz (enrolled learners with active access only; observers are read-only)."}</p>}
      {canStart && (
        <Button size="lg" onClick={() => start.mutate()} disabled={start.isPending}>
          {start.isPending ? "…" : open ? (th ? "ทำต่อ" : "Resume") : (th ? `เริ่มทำครั้งที่ ${used + 1}` : `Start attempt ${used + 1}`)}
        </Button>
      )}
      {!open && notOpen && <p className="text-sm text-muted-foreground">{th ? "ยังไม่ถึงเวลาเปิดสอบ" : "Not open yet"}</p>}
      {!open && closed && <p className="text-sm text-muted-foreground">{th ? "ปิดการสอบแล้ว" : "Closed"}</p>}
      {!open && !closed && !notOpen && used >= quiz.max_attempts && <p className="text-sm text-muted-foreground">{th ? "ใช้สิทธิ์สอบครบแล้ว" : "No attempts left"}</p>}

      <section>
        <h2 className="mb-2 text-lg font-semibold">{th ? "ประวัติการสอบของคุณ" : "Your attempts"}</h2>
        {!attempts.length ? <EmptyState message={th ? "ยังไม่เคยทำ" : "No attempts yet"} /> : (
          <ul className="divide-y rounded-xl border bg-card">
            {attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="font-medium">#{a.attempt_no}</span>
                <Badge variant={a.status === "in_progress" ? "default" : "secondary"}>{STATUS[a.status][locale]}</Badge>
                <span className="text-muted-foreground">{fmtBangkok(a.submitted_at ?? a.started_at, locale)}</span>
                <span className="ml-auto">{a.score != null ? `${Number(a.score)} / ${Number(a.max_score)}` : a.status === "in_progress" ? "" : (th ? "คะแนนยังไม่เปิดเผย" : "Score not released")}</span>
                <Link to="/attempt/$attemptId" params={{ attemptId: a.id }} className="text-brand-ink hover:underline">{a.status === "in_progress" ? (th ? "ทำต่อ" : "Resume") : (th ? "ดูผล" : "View")}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
