import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { platformLabel } from "@/lib/presentation-labels";
import { HELP, TECH, WALKTHROUGH, type HelpRole } from "@/lib/help/content";
import { DB_FUNCTIONS, HTTP_ROUTES, SCHEMA, SERVER_FUNCTIONS } from "@/lib/help/reference.generated";
import { fmtBangkok } from "@/lib/run-rules";

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "ศูนย์ช่วยเหลือ — RUS-EdX" },
      { name: "description", content: "คู่มือ Quick Guide FAQ Helpdesk และเอกสารเทคนิคของ RUS-EdX แยกตามบทบาท" },
      { property: "og:title", content: "ศูนย์ช่วยเหลือ RUS-EdX" },
      { property: "og:description", content: "คู่มือไทย/อังกฤษสำหรับผู้ดูแล ผู้สอน ผู้เรียน และผู้สังเกตการณ์" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HelpPage,
});

const ROLES: HelpRole[] = ["learner", "instructor", "admin", "observer"];

function HelpPage() {
  const { locale } = useI18n();
  const lang = locale === "th" ? "th" : "en";
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-brand-ink">{lang === "th" ? "ศูนย์ช่วยเหลือ" : "Help Center"}</h1>
      <Tabs defaultValue="learner">
        <TabsList className="flex h-auto flex-wrap">
          {ROLES.map((r) => <TabsTrigger key={r} value={r}>{HELP[r].label[lang]}</TabsTrigger>)}
          <TabsTrigger value="walk">{lang === "th" ? "ลำดับการใช้งาน" : "Walkthrough"}</TabsTrigger>
          <TabsTrigger value="tech">{lang === "th" ? "เอกสารเทคนิค" : "Technical docs"}</TabsTrigger>
          <TabsTrigger value="desk">Helpdesk</TabsTrigger>
        </TabsList>
        {ROLES.map((r) => (
          <TabsContent key={r} value={r} className="space-y-6">
            <section className="rounded-lg border bg-card p-4">
              <h2 className="mb-2 font-display text-xl font-semibold">Quick Guide</h2>
              <ol className="list-decimal space-y-1 pl-5">{HELP[r].quick.map((q, i) => <li key={i}>{q[lang]}</li>)}</ol>
            </section>
            <section className="space-y-3">
              <h2 className="font-display text-xl font-semibold">{lang === "th" ? "คู่มือ" : "Manual"}</h2>
              {HELP[r].manual.map((s, i) => (
                <div key={i} className="rounded-lg border p-4">
                  <h3 className="font-semibold">{s.title[lang]}</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{s.body.map((b, j) => <li key={j}>{b[lang]}</li>)}</ul>
                </div>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-xl font-semibold">FAQ</h2>
              {HELP[r].faq.map((f, i) => (
                <details key={i} className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">{f.q[lang]}</summary><p className="mt-2 text-sm text-muted-foreground">{f.a[lang]}</p></details>
              ))}
            </section>
            <Videos audience={r} lang={lang} />
          </TabsContent>
        ))}
        <TabsContent value="walk">
          <ol className="space-y-2">
            {WALKTHROUGH.map((w, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                <Badge variant="outline">{i + 1}</Badge><span className="flex-1">{w.step[lang]}</span>
                <code className="text-xs text-muted-foreground">{w.where}</code>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted-foreground">{lang === "th" ? "ลำดับนี้ถูกทดสอบอัตโนมัติจริงด้วยบัญชีทดสอบ (src/test/walkthrough.integration.test.ts) และลบข้อมูลทดสอบหลังจบ" : "This flow is exercised by a live automated test with test accounts that are cleaned up afterwards."}</p>
        </TabsContent>
        <TabsContent value="tech" className="space-y-4"><TechDocs lang={lang} /></TabsContent>
        <TabsContent value="desk"><Helpdesk lang={lang} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Videos({ audience, lang }: { audience: HelpRole; lang: "th" | "en" }) {
  const q = useQuery({
    queryKey: ["help-videos", audience],
    queryFn: async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return null;
      const { data, error } = await supabase.from("training_videos").select("id,topic,title,url,duration_seconds").eq("audience", audience).order("topic");
      if (error) throw error; return data;
    },
  });
  return (
    <section className="space-y-2">
      <h2 className="font-display text-xl font-semibold">{lang === "th" ? "วิดีโอวิธีใช้ (ไม่เกิน 5 นาที/หัวข้อ)" : "How-to videos (max 5 min each)"}</h2>
      {q.isLoading ? <LoadingState /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : q.data === null ? (
        <p className="text-sm text-muted-foreground">{lang === "th" ? "เข้าสู่ระบบเพื่อดูวิดีโอ" : "Sign in to view videos"}</p>
      ) : !q.data?.length ? <EmptyState message={lang === "th" ? "ยังไม่มีวิดีโอที่บันทึกจริง" : "No recorded videos yet"} /> : (
        <ul className="space-y-1">{q.data.map((v) => (
          <li key={v.id}><a className="text-brand-ink underline" href={v.url} target="_blank" rel="noreferrer">{v.topic}: {v.title}</a> <span className="text-xs text-muted-foreground">({Math.floor(v.duration_seconds / 60)}:{String(v.duration_seconds % 60).padStart(2, "0")})</span></li>
        ))}</ul>
      )}
    </section>
  );
}

function TechDocs({ lang }: { lang: "th" | "en" }) {
  const [filter, setFilter] = useState("");
  const tables = Object.entries(SCHEMA).filter(([t]) => t.includes(filter.toLowerCase()));
  return (
    <>
      {TECH.map((s, i) => (
        <section key={i} className="rounded-lg border p-4">
          <h2 className="font-display text-xl font-semibold">{s.title[lang]}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{s.body.map((b, j) => <li key={j}>{b[lang]}</li>)}</ul>
        </section>
      ))}
      <section className="rounded-lg border p-4">
        <h2 className="font-display text-xl font-semibold">API</h2>
        <p className="text-sm text-muted-foreground">{lang === "th" ? "HTTP endpoints สำหรับระบบภายนอก (ตรวจลายเซ็น/token ทุกครั้ง)" : "HTTP endpoints for external systems (signature/token verified)"}</p>
        <ul className="mt-1 font-mono text-xs">{HTTP_ROUTES.map((r) => <li key={r}>{r}</li>)}</ul>
        <h3 className="mt-3 font-semibold">Server functions ({SERVER_FUNCTIONS.length})</h3>
        <ul className="grid gap-x-4 font-mono text-xs sm:grid-cols-2">{SERVER_FUNCTIONS.map((f) => <li key={f.file + f.name}>{f.method} {platformLabel(f.name, lang)} <span className="text-muted-foreground">— {platformLabel(f.file, lang)}</span></li>)}</ul>
        <h3 className="mt-3 font-semibold">Database RPC ({DB_FUNCTIONS.length})</h3>
        <p className="font-mono text-xs leading-relaxed">{platformLabel(DB_FUNCTIONS.join(" · "), lang)}</p>
      </section>
      <section className="rounded-lg border p-4">
        <h2 className="font-display text-xl font-semibold">Database Schema ({Object.keys(SCHEMA).length} tables)</h2>
        <Input className="my-2 max-w-xs" placeholder={lang === "th" ? "ค้นหาตาราง" : "Filter tables"} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="grid gap-2 md:grid-cols-2">
          {tables.map(([t, cols]) => (
            <details key={t} className="rounded border p-2"><summary className="cursor-pointer font-mono text-sm">{t}</summary><ul className="mt-1 font-mono text-xs">{cols.map((c) => <li key={c}>{platformLabel(c, lang)}</li>)}</ul></details>
          ))}
        </div>
      </section>
    </>
  );
}

const CATS = ["general", "account", "course", "payment", "exam", "certificate", "technical"] as const;

function Helpdesk({ lang }: { lang: "th" | "en" }) {
  const qc = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: async () => (await supabase.auth.getSession()).data.session });
  const isAdmin = useQuery({ enabled: !!session.data, queryKey: ["is-admin"], queryFn: async () => !!(await supabase.rpc("is_admin", { _uid: session.data!.user.id })).data });
  const tickets = useQuery({
    enabled: !!session.data, queryKey: ["tickets"],
    queryFn: async () => { const { data, error } = await supabase.from("helpdesk_tickets").select("*").order("created_at", { ascending: false }).limit(100); if (error) throw error; return data; },
  });
  const [form, setForm] = useState({ subject: "", body: "", category: "general" as (typeof CATS)[number] });
  const create = useMutation({
    mutationFn: async () => {
      if (form.subject.trim().length < 3 || form.body.trim().length < 10) throw new Error(lang === "th" ? "หัวข้ออย่างน้อย 3 ตัวอักษร รายละเอียดอย่างน้อย 10 ตัวอักษร" : "Subject ≥3 chars, details ≥10 chars");
      const { error } = await supabase.from("helpdesk_tickets").insert({ subject: form.subject.trim(), body: form.body.trim(), category: form.category, user_id: session.data!.user.id });
      if (error) throw error;
    },
    onSuccess: () => { setForm({ subject: "", body: "", category: "general" }); toast.success(lang === "th" ? "ส่งคำถามแล้ว" : "Ticket sent"); qc.invalidateQueries({ queryKey: ["tickets"] }); },
    onError: (e) => toast.error(friendlyError(e, lang)),
  });
  if (session.isLoading) return <LoadingState />;
  if (!session.data) return <p className="py-6">{lang === "th" ? "กรุณา" : "Please "}<Link to="/auth" className="text-brand-ink underline">{lang === "th" ? "เข้าสู่ระบบ" : "sign in"}</Link>{lang === "th" ? " เพื่อส่งคำถามถึงเจ้าหน้าที่" : " to contact support"}</p>;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <form className="space-y-2 rounded-lg border p-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h2 className="font-semibold">{lang === "th" ? "ส่งคำถามใหม่" : "New ticket"}</h2>
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as (typeof CATS)[number] })}>
          {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Input maxLength={200} placeholder={lang === "th" ? "หัวข้อ" : "Subject"} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <Textarea maxLength={5000} rows={5} placeholder={lang === "th" ? "รายละเอียด" : "Details"} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <Button type="submit" disabled={create.isPending}>{lang === "th" ? "ส่ง" : "Send"}</Button>
      </form>
      <div className="space-y-2">
        {tickets.isLoading ? <LoadingState /> : tickets.isError ? <ErrorState onRetry={() => tickets.refetch()} /> : !tickets.data?.length ? <EmptyState message={lang === "th" ? "ยังไม่มีคำถาม" : "No tickets"} /> :
          tickets.data.map((t) => <Ticket key={t.id} t={t} admin={!!isAdmin.data} lang={lang} />)}
      </div>
    </div>
  );
}

type T = { id: string; subject: string; body: string; status: string; staff_reply: string | null; category: string; created_at: string };
function Ticket({ t, admin, lang }: { t: T; admin: boolean; lang: "th" | "en" }) {
  const qc = useQueryClient();
  const [reply, setReply] = useState(t.staff_reply ?? "");
  const save = useMutation({
    mutationFn: async (status: string) => {
      if (status === "answered" && !reply.trim()) throw new Error(lang === "th" ? "กรุณาพิมพ์คำตอบ" : "Reply is required");
      const { error } = await supabase.from("helpdesk_tickets").update({ staff_reply: reply.trim() || null, status }).eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tickets"] }),
    onError: (e) => toast.error(friendlyError(e, lang)),
  });
  return (
    <div className="rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{t.category}</Badge><Badge>{t.status}</Badge><span className="font-semibold">{t.subject}</span><span className="ml-auto text-xs text-muted-foreground">{fmtBangkok(t.created_at)}</span></div>
      <p className="mt-1 whitespace-pre-wrap">{t.body}</p>
      {t.staff_reply && !admin && <p className="mt-2 rounded bg-muted p-2">{t.staff_reply}</p>}
      {admin && (
        <div className="mt-2 space-y-2">
          <Textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={lang === "th" ? "คำตอบเจ้าหน้าที่" : "Staff reply"} />
          <div className="flex gap-2"><Button size="sm" onClick={() => save.mutate("answered")} disabled={save.isPending}>{lang === "th" ? "ตอบ" : "Reply"}</Button><Button size="sm" variant="outline" onClick={() => save.mutate("closed")} disabled={save.isPending}>{lang === "th" ? "ปิด" : "Close"}</Button></div>
        </div>
      )}
    </div>
  );
}
