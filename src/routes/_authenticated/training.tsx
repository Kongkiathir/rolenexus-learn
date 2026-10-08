import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { attendedCount, canVerify, TOR_STATUS, TRAINING_RULES, trainingCompliance, videoDurationOk, type TorStatus } from "@/lib/help/training-rules";

export const Route = createFileRoute("/_authenticated/training")({
  head: () => ({
    meta: [
      { title: "ทะเบียนอบรมและ TOR Matrix — RUS-EdX" },
      { name: "description", content: "ทะเบียนการอบรมผู้ดูแลและผู้สอน วิดีโอวิธีใช้ และ TOR Acceptance Matrix พร้อมหลักฐาน" },
      { property: "og:title", content: "ทะเบียนอบรมและ TOR Matrix — RUS-EdX" },
      { property: "og:description", content: "หลักฐานการอบรมและการตรวจรับตาม TOR" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TrainingPage,
});

const err = (e: unknown) => toast.error(friendlyError(e, "th"));

function TrainingPage() {
  const access = useQuery({
    queryKey: ["training-access"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [a, o] = await Promise.all([supabase.rpc("is_admin", { _uid: uid }), supabase.rpc("is_observer_only", { _uid: uid })]);
      return { admin: !!a.data, observer: !!o.data };
    },
  });
  if (access.isLoading) return <LoadingState />;
  if (!access.data?.admin && !access.data?.observer) return <div className="mx-auto max-w-xl p-10"><EmptyState message="เฉพาะผู้ดูแลระบบและผู้สังเกตการณ์" /></div>;
  const admin = access.data.admin;
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-brand-ink">ทะเบียนอบรมและการตรวจรับ</h1>
      <Tabs defaultValue={admin ? "sessions" : "tor"}>
        <TabsList className="flex h-auto flex-wrap">
          {admin && <TabsTrigger value="sessions">ทะเบียนการอบรม</TabsTrigger>}
          {admin && <TabsTrigger value="videos">วิดีโอวิธีใช้</TabsTrigger>}
          <TabsTrigger value="tor">TOR Acceptance Matrix</TabsTrigger>
        </TabsList>
        {admin && <TabsContent value="sessions"><Sessions /></TabsContent>}
        {admin && <TabsContent value="videos"><Videos /></TabsContent>}
        <TabsContent value="tor"><Tor admin={admin} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Sessions() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["training"],
    queryFn: async () => {
      const [s, a] = await Promise.all([
        supabase.from("training_sessions").select("*").order("starts_at", { ascending: false }),
        supabase.from("training_attendees").select("*").order("created_at"),
      ]);
      if (s.error) throw s.error; if (a.error) throw a.error;
      return { sessions: s.data, attendees: a.data };
    },
  });
  const blank = { audience: "admin", title: "", mode: "onsite", location: "", meeting_url: "", trainer: "", starts_at: "", ends_at: "", quiz_url: "" };
  const [f, setF] = useState(blank);
  const create = useMutation({
    mutationFn: async () => {
      if (!f.title.trim() || !f.trainer.trim() || !f.starts_at || !f.ends_at) throw new Error("กรอกชื่อหัวข้อ วิทยากร และเวลาให้ครบ");
      if (f.mode === "onsite" && !f.location.trim()) throw new Error("Onsite ต้องระบุสถานที่");
      if (f.mode === "online" && !/^https:\/\//.test(f.meeting_url)) throw new Error("Online ต้องมีลิงก์ https");
      const { error } = await supabase.from("training_sessions").insert({
        audience: f.audience, title: f.title.trim(), mode: f.mode, location: f.location || null, meeting_url: f.meeting_url || null,
        trainer: f.trainer.trim(), starts_at: new Date(f.starts_at).toISOString(), ends_at: new Date(f.ends_at).toISOString(), quiz_url: f.quiz_url || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { setF(blank); qc.invalidateQueries({ queryKey: ["training"] }); toast.success("บันทึกแผนการอบรมแล้ว"); },
    onError: err,
  });
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  const { sessions, attendees } = q.data!;
  const lite = sessions.map((s) => ({ ...s, audience: s.audience as "admin" | "instructor" }));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {(["admin", "instructor"] as const).map((a) => {
          const c = trainingCompliance(a, lite, attendees);
          return (
            <div key={a} className="rounded-lg border p-4">
              <div className="flex items-center justify-between"><span className="font-semibold">{a === "admin" ? "อบรม Admin" : "อบรม Instructor"}</span><Badge className={c.met ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}>{c.counted}/{c.need} ครั้ง</Badge></div>
              <p className="mt-1 text-xs text-muted-foreground">นับเฉพาะรอบที่จัดจริง (สถานะ "จัดแล้ว") และมีผู้เข้าอบรมจริงอย่างน้อย {TRAINING_RULES[a].minAttendeesPerSession} คน</p>
            </div>
          );
        })}
      </div>
      <form className="grid gap-2 rounded-lg border p-4 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h2 className="font-semibold md:col-span-3">วางแผนรอบอบรม</h2>
        <select className="rounded-md border bg-background p-2 text-sm" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="admin">Admin</option><option value="instructor">Instructor</option></select>
        <select className="rounded-md border bg-background p-2 text-sm" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="onsite">Onsite</option><option value="online">Online</option></select>
        <Input placeholder="หัวข้อ" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Input placeholder="วิทยากร" value={f.trainer} onChange={(e) => setF({ ...f, trainer: e.target.value })} />
        {f.mode === "onsite" ? <Input placeholder="สถานที่" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /> : <Input placeholder="ลิงก์ประชุม https://" value={f.meeting_url} onChange={(e) => setF({ ...f, meeting_url: e.target.value })} />}
        <Input placeholder="ลิงก์แบบทดสอบ (ถ้ามี)" value={f.quiz_url} onChange={(e) => setF({ ...f, quiz_url: e.target.value })} />
        <label className="text-xs">เริ่ม<Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></label>
        <label className="text-xs">สิ้นสุด<Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></label>
        <Button type="submit" className="self-end" disabled={create.isPending}>บันทึกแผน</Button>
      </form>
      {!sessions.length ? <EmptyState message="ยังไม่มีรอบอบรม — ระบบไม่สร้างหลักฐานการอบรมที่ยังไม่ได้จัดจริง" /> :
        sessions.map((s) => <Session key={s.id} s={s} attendees={attendees.filter((a) => a.session_id === s.id)} />)}
    </div>
  );
}

type S = { id: string; audience: string; title: string; mode: string; location: string | null; meeting_url: string | null; trainer: string; starts_at: string; ends_at: string; status: string; quiz_url: string | null };
type A = { id: string; session_id: string; full_name: string; email: string | null; attended: boolean | null; eval_score: number | null; quiz_score: number | null; quiz_max: number | null };

function Session({ s, attendees }: { s: S; attendees: A[] }) {
  const qc = useQueryClient();
  const inv = () => qc.invalidateQueries({ queryKey: ["training"] });
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const started = new Date(s.starts_at) <= new Date();
  const ended = new Date(s.ends_at) <= new Date();
  const add = useMutation({
    mutationFn: async () => { if (!name.trim()) throw new Error("กรอกชื่อผู้เข้าอบรม"); const { error } = await supabase.from("training_attendees").insert({ session_id: s.id, full_name: name.trim(), email: email.trim() || null }); if (error) throw error; },
    onSuccess: () => { setName(""); setEmail(""); inv(); }, onError: err,
  });
  const upd = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { attended?: boolean; eval_score?: number | null; quiz_score?: number | null; quiz_max?: number | null } }) => { const { error } = await supabase.from("training_attendees").update(patch).eq("id", id); if (error) throw error; },
    onSuccess: inv, onError: err,
  });
  const setStatus = useMutation({
    mutationFn: async (status: string) => { const { error } = await supabase.from("training_sessions").update({ status }).eq("id", s.id); if (error) throw error; },
    onSuccess: inv, onError: err,
  });
  return (
    <div className="rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{s.audience}</Badge><Badge variant="outline">{s.mode}</Badge>
        <Badge>{s.status === "held" ? "จัดแล้ว" : s.status === "cancelled" ? "ยกเลิก" : "วางแผน"}</Badge>
        <span className="font-semibold">{s.title}</span>
        <span className="text-muted-foreground">{fmtBangkok(s.starts_at)} – {fmtBangkok(s.ends_at)} · {s.trainer} · {s.location ?? s.meeting_url}</span>
        {s.quiz_url && <a className="text-brand-ink underline" href={s.quiz_url} target="_blank" rel="noreferrer">แบบทดสอบ</a>}
        <span className="ml-auto flex gap-2">
          {s.status === "planned" && <Button size="sm" disabled={!ended || setStatus.isPending} title={!ended ? "ยืนยันได้หลังจบการอบรม" : ""} onClick={() => setStatus.mutate("held")}>ยืนยันว่าจัดแล้ว</Button>}
          {s.status === "planned" && <Button size="sm" variant="outline" onClick={() => setStatus.mutate("cancelled")}>ยกเลิก</Button>}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">เข้าอบรมจริง {attendedCount(s.id, attendees)} คน{!started && " · บันทึกการเข้าอบรม/ประเมิน/แบบทดสอบได้หลังเริ่มอบรม"}</p>
      <table className="mt-2 w-full text-left text-xs">
        <thead><tr><th>ชื่อ</th><th>เข้าอบรม</th><th>ประเมิน (1–5)</th><th>คะแนนสอบ</th></tr></thead>
        <tbody>{attendees.map((a) => (
          <tr key={a.id} className="border-t">
            <td className="py-1">{a.full_name}<div className="text-muted-foreground">{a.email}</div></td>
            <td><input type="checkbox" disabled={!started || s.status === "cancelled"} checked={!!a.attended} onChange={(e) => upd.mutate({ id: a.id, patch: { attended: e.target.checked, ...(e.target.checked ? {} : { eval_score: null, quiz_score: null }) } })} /></td>
            <td><select disabled={!a.attended} className="rounded border bg-background p-1" value={a.eval_score ?? ""} onChange={(e) => upd.mutate({ id: a.id, patch: { eval_score: e.target.value ? Number(e.target.value) : null } })}><option value="">-</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></td>
            <td><Input disabled={!a.attended} className="h-7 w-24" type="number" min={0} max={100} defaultValue={a.quiz_score ?? ""} onBlur={(e) => { const v = e.target.value; if (v === "" ? a.quiz_score === null : Number(v) === a.quiz_score) return; upd.mutate({ id: a.id, patch: { quiz_score: v === "" ? null : Number(v), quiz_max: v === "" ? null : 100 } }); }} /> /100</td>
          </tr>
        ))}</tbody>
      </table>
      {s.status !== "cancelled" && (
        <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Input className="h-8 max-w-xs" placeholder="ชื่อผู้เข้าอบรม" value={name} onChange={(e) => setName(e.target.value)} />
          <Input className="h-8 max-w-xs" placeholder="อีเมล (ถ้ามี)" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button size="sm" type="submit" disabled={add.isPending}>เพิ่มรายชื่อ</Button>
        </form>
      )}
    </div>
  );
}

function Videos() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["videos-admin"], queryFn: async () => { const { data, error } = await supabase.from("training_videos").select("*").order("audience").order("topic"); if (error) throw error; return data; } });
  const [f, setF] = useState({ audience: "learner", topic: "", title: "", url: "", min: "", sec: "" });
  const add = useMutation({
    mutationFn: async () => {
      const secs = Number(f.min || 0) * 60 + Number(f.sec || 0);
      if (!f.topic.trim() || !f.title.trim()) throw new Error("กรอกหัวข้อและชื่อวิดีโอ");
      if (!/^https:\/\//.test(f.url)) throw new Error("ลิงก์ต้องขึ้นต้นด้วย https://");
      if (!videoDurationOk(secs)) throw new Error("ความยาววิดีโอต้องไม่เกิน 5 นาที");
      const { error } = await supabase.from("training_videos").insert({ audience: f.audience, topic: f.topic.trim(), title: f.title.trim(), url: f.url, duration_seconds: secs });
      if (error) throw error;
    },
    onSuccess: () => { setF({ ...f, topic: "", title: "", url: "", min: "", sec: "" }); qc.invalidateQueries({ queryKey: ["videos-admin"] }); },
    onError: err,
  });
  const del = useMutation({ mutationFn: async (id: string) => { const { error } = await supabase.from("training_videos").delete().eq("id", id); if (error) throw error; }, onSuccess: () => qc.invalidateQueries({ queryKey: ["videos-admin"] }), onError: err });
  return (
    <div className="space-y-3">
      <form className="grid gap-2 rounded-lg border p-4 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <select className="rounded-md border bg-background p-2 text-sm" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>{["admin", "instructor", "learner", "observer"].map((a) => <option key={a}>{a}</option>)}</select>
        <Input placeholder="หัวข้อ เช่น การลงทะเบียน" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} />
        <Input placeholder="ชื่อวิดีโอ" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Input placeholder="ลิงก์วิดีโอ https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
        <div className="flex items-center gap-1"><Input type="number" min={0} max={5} placeholder="นาที" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /><Input type="number" min={0} max={59} placeholder="วินาที" value={f.sec} onChange={(e) => setF({ ...f, sec: e.target.value })} /></div>
        <Button type="submit" disabled={add.isPending}>เพิ่มวิดีโอ</Button>
      </form>
      {q.isLoading ? <LoadingState /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState message="ยังไม่มีวิดีโอที่บันทึกจริง" /> : (
        <ul className="space-y-1 text-sm">{q.data.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-2 rounded border p-2"><Badge variant="outline">{v.audience}</Badge><a className="text-brand-ink underline" href={v.url} target="_blank" rel="noreferrer">{v.topic}: {v.title}</a><span className="text-xs text-muted-foreground">{Math.floor(v.duration_seconds / 60)}:{String(v.duration_seconds % 60).padStart(2, "0")}</span><Button size="sm" variant="ghost" className="ml-auto" onClick={() => del.mutate(v.id)}>ลบ</Button></li>
        ))}</ul>
      )}
    </div>
  );
}

type Item = { code: string; section: string; title: string | null; requirement: string | null; implementation: string | null; test_ref: string | null; evidence: string | null; status: string; blocker: string | null; verified_at: string | null };

function Tor({ admin }: { admin: boolean }) {
  const q = useQuery({ queryKey: ["tor"], queryFn: async () => { const { data, error } = await supabase.from("tor_items").select("*").order("sort_order"); if (error) throw error; return data as Item[]; } });
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  const counts = Object.keys(TOR_STATUS).map((k) => [k, q.data!.filter((i) => i.status === k).length] as const);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{counts.map(([k, n]) => <Badge key={k} className={TOR_STATUS[k as TorStatus].cls}>{TOR_STATUS[k as TorStatus].th}: {n}</Badge>)}</div>
      <p className="text-xs text-muted-foreground">Verified ต้องมี requirement ผลทดสอบ และหลักฐานจริงครบ ระบบฐานข้อมูลบังคับเงื่อนไขนี้ · ข้อความ requirement ต้องคัดจากเอกสาร TOR ฉบับจริง</p>
      {q.data!.map((i) => <TorRow key={i.code} i={i} admin={admin} />)}
    </div>
  );
}

function TorRow({ i, admin }: { i: Item; admin: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState(i);
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      if (f.status === "verified" && !canVerify(f)) throw new Error("Verified ต้องมี requirement ผลทดสอบ และหลักฐานครบ");
      if (f.status === "blocked" && !f.blocker?.trim()) throw new Error("Blocked ต้องระบุสิ่งที่รอ");
      const { error } = await supabase.from("tor_items").update({ title: f.title, requirement: f.requirement, implementation: f.implementation, test_ref: f.test_ref, evidence: f.evidence, status: f.status, blocker: f.blocker }).eq("code", i.code);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`บันทึกข้อ ${i.code} แล้ว`); qc.invalidateQueries({ queryKey: ["tor"] }); },
    onError: err,
  });
  const st = TOR_STATUS[i.status as TorStatus];
  return (
    <div className="rounded-lg border p-3 text-sm">
      <button type="button" className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <span className="w-12 font-mono font-semibold">{i.code}</span>
        <Badge className={st.cls}>{st.th}</Badge>
        <span className="flex-1 truncate">{i.title || i.requirement || <span className="text-muted-foreground">ยังไม่มีข้อความ TOR</span>}</span>
        {i.verified_at && <span className="text-xs text-muted-foreground">ตรวจ {fmtBangkok(i.verified_at)}</span>}
      </button>
      {open && (
        <div className="mt-2 grid gap-2">
          {(["title", "requirement", "implementation", "test_ref", "evidence"] as const).map((k) => (
            <label key={k} className="text-xs font-medium">{{ title: "ชื่อข้อ", requirement: "Requirement (จาก TOR)", implementation: "Implementation", test_ref: "Test (ไฟล์/ผลทดสอบ)", evidence: "Evidence (ลิงก์/หลักฐาน)" }[k]}
              {admin ? <Textarea rows={k === "title" ? 1 : 2} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /> : <p className="whitespace-pre-wrap font-normal">{i[k] || "-"}</p>}
            </label>
          ))}
          {admin && (
            <div className="flex flex-wrap items-end gap-2">
              <select className="rounded-md border bg-background p-2" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(TOR_STATUS).map(([k, v]) => <option key={k} value={k}>{v.th}</option>)}</select>
              {f.status === "blocked" && <Input className="max-w-sm" placeholder="รอสิ่งใด" value={f.blocker ?? ""} onChange={(e) => setF({ ...f, blocker: e.target.value })} />}
              <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>บันทึก</Button>
            </div>
          )}
          {!admin && i.blocker && <p className="text-xs">รอ: {i.blocker}</p>}
        </div>
      )}
    </div>
  );
}
