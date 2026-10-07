import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Clock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { isOverdue } from "@/lib/request-rules";
import { StatusBadge } from "@/components/request-ui";

export const Route = createFileRoute("/_authenticated/requests/")({
  head: () => ({
    meta: [
      { title: "คำขอเปิดรายวิชา — RUS-EdX" },
      { name: "description", content: "ยื่น ติดตาม และพิจารณาคำขอเปิดรายวิชาตามลำดับขั้นคณะและส่วนกลาง" },
      { property: "og:title", content: "คำขอเปิดรายวิชา — RUS-EdX" },
      { property: "og:description", content: "Workflow คำขอเปิดรายวิชา มทร.สุวรรณภูมิ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RequestsPage,
});

function RequestsPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const navigate = useNavigate();
  const { data: account } = useAccount();
  const [faculty, setFaculty] = useState("");

  const q = useQuery({
    queryKey: ["requests"],
    queryFn: async () => {
      const [r, f] = await Promise.all([
        supabase.from("course_requests").select("id, status, draft, faculty_id, requester_id, deadline_at, updated_at, is_demo").order("updated_at", { ascending: false }),
        supabase.from("faculties").select("id, name_th, name_en").order("code"),
      ]);
      if (r.error || f.error) throw r.error ?? f.error;
      return { requests: r.data, faculties: f.data };
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      if (!faculty) throw new Error(th ? "กรุณาเลือกคณะ" : "Choose a faculty");
      const { data, error } = await supabase.from("course_requests").insert({ faculty_id: faculty, requester_id: account!.user.id, draft: {} }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => navigate({ to: "/requests/$requestId", params: { requestId: id } }),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { requests, faculties } = q.data!;
  const fname = (id: string) => { const f = faculties.find((x) => x.id === id); return f ? (th ? f.name_th : f.name_en) : "—"; };
  const mine = requests.filter((r) => r.requester_id === account?.user.id);
  const review = requests.filter((r) => r.requester_id !== account?.user.id && r.status !== "draft");

  const List = ({ rows, empty }: { rows: typeof requests; empty: string }) =>
    rows.length === 0 ? <EmptyState message={empty} /> : (
      <ul className="divide-y rounded-lg border bg-card">
        {rows.map((r) => {
          const d = (r.draft ?? {}) as Record<string, string>;
          const late = isOverdue(r.status, r.deadline_at);
          return (
            <li key={r.id}>
              <Link to="/requests/$requestId" params={{ requestId: r.id }} className="flex flex-wrap items-center gap-3 p-4 hover:bg-muted/50">
                <span className="font-mono text-sm">{d["code"] || (th ? "(ยังไม่ระบุรหัส)" : "(no code)")}</span>
                <span className="flex-1 truncate">{(th ? d["title_th"] : d["title_en"]) || "—"}</span>
                <span className="text-xs text-muted-foreground">{fname(r.faculty_id)}</span>
                {r.is_demo && <DemoBadge />}
                {late && <Badge variant="destructive" className="gap-1"><Clock className="h-3 w-3" />{th ? "เกินกำหนด" : "Overdue"}</Badge>}
                <StatusBadge status={r.status} />
              </Link>
            </li>
          );
        })}
      </ul>
    );

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <div>
        <h1 className="font-display text-3xl font-bold">{th ? "คำขอเปิดรายวิชา" : "Course opening requests"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {th ? "ฉบับร่าง → ส่งคำขอ → คณะตรวจสอบ → ส่วนกลางตรวจสอบ → อนุมัติ" : "Draft → Submitted → Faculty review → Central review → Approved"}
        </p>
      </div>
      <section className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-4">
        <label className="flex-1 text-sm">
          {th ? "คณะที่ยื่นคำขอ" : "Requesting faculty"}
          <select className="mt-1 h-9 w-full rounded-md border bg-background px-3" value={faculty} onChange={(e) => setFaculty(e.target.value)}>
            <option value="">{th ? "— เลือกคณะ —" : "— choose —"}</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{th ? f.name_th : f.name_en}</option>)}
          </select>
        </label>
        <Button onClick={() => create.mutate()} disabled={create.isPending}><Plus className="mr-1 h-4 w-4" />{th ? "สร้างคำขอใหม่" : "New request"}</Button>
        <p className="w-full text-xs text-muted-foreground">{th ? "ยื่นได้เฉพาะผู้สอนหรือผู้ดูแลของคณะนั้น ระบบจะตรวจสิทธิ์อีกครั้งที่ฐานข้อมูล" : "Only instructors or admins of that faculty may file; checked by the server."}</p>
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{th ? "คำขอของฉัน" : "My requests"}</h2>
        <List rows={mine} empty={th ? "ยังไม่มีคำขอ" : "No requests yet"} />
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{th ? "คำขอที่ฉันเห็น/พิจารณา" : "Requests I can review or view"}</h2>
        <List rows={review} empty={th ? "ไม่มีคำขอในขอบเขตสิทธิ์ของคุณ" : "Nothing in your scope"} />
      </section>
    </main>
  );
}
