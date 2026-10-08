import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { platformLabel } from "@/lib/presentation-labels";
import { fmtBangkok } from "@/lib/run-rules";
import { agentHealth, backupCompliance, drillVerdict, TARGETS, type Health, type MetricRow } from "@/lib/ops/ops-rules";
import { createAgent, retryAlerts, revokeAgent, sendTestAlert, uploadLoadTest } from "@/lib/ops/ops.functions";
import { listIntegrations } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/ops")({
  head: () => ({
    meta: [
      { title: "Operations Console — RUS-EdX" },
      { name: "description", content: "สถานะแม่ข่าย backup restore drill การแจ้งเตือน และผล load test จากข้อมูลจริง" },
      { property: "og:title", content: "Operations Console — RUS-EdX" },
      { property: "og:description", content: "ศูนย์ปฏิบัติการระบบ RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OpsPage,
});

const HEALTH: Record<Health, { th: string; cls: string }> = {
  ok: { th: "ปกติ", cls: "bg-primary text-primary-foreground" },
  warn: { th: "เฝ้าระวัง", cls: "bg-accent text-accent-foreground" },
  critical: { th: "วิกฤต", cls: "bg-destructive text-destructive-foreground" },
  unknown: { th: "ไม่ทราบ (ไม่มีข้อมูล)", cls: "bg-muted text-muted-foreground" },
};
const fmt = (v: number | null | undefined, unit = "%") => (v == null ? "ไม่ทราบ" : `${Math.round(Number(v) * 10) / 10}${unit}`);

function OpsPage() {
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => { const uid = (await supabase.auth.getUser()).data.user!.id; return !!(await supabase.rpc("is_admin", { _uid: uid })).data; } });
  if (isAdmin.isLoading) return <LoadingState />;
  if (!isAdmin.data) return <div className="mx-auto max-w-xl p-10"><EmptyState message="เฉพาะผู้ดูแลระบบ" /></div>;
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-brand-ink">Operations Console</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">
        ข้อมูลทุกตัวมาจาก agent ที่ติดตั้งบนแม่ข่ายจริง ถ้าไม่มีข้อมูลจะแสดง "ไม่ทราบ" · หน้านี้ไม่ได้ตั้งค่า firewall, Kubernetes, autoscaling หรือทำ backup ระบบการเรียนรู้ ให้เอง — แสดงเฉพาะผลที่แม่ข่ายรายงานเข้ามา
      </p>
      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto flex-wrap">
          {[["overview", "ภาพรวม"], ["alerts", "การแจ้งเตือน"], ["logs", "System log"], ["backups", "Backup"], ["drills", "Restore drill"], ["load", "Load test"], ["agents", "Agent"], ["settings", "ตั้งค่า"]].map(([v, l]) => <TabsTrigger key={v} value={v!}>{l}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="overview"><Overview /></TabsContent>
        <TabsContent value="alerts"><Alerts /></TabsContent>
        <TabsContent value="logs"><Logs /></TabsContent>
        <TabsContent value="backups"><Backups /></TabsContent>
        <TabsContent value="drills"><Drills /></TabsContent>
        <TabsContent value="load"><LoadTests /></TabsContent>
        <TabsContent value="agents"><Agents /></TabsContent>
        <TabsContent value="settings"><Settings /></TabsContent>
      </Tabs>
    </div>
  );
}

function useSettings() {
  return useQuery({ queryKey: ["ops-settings"], queryFn: async () => { const { data, error } = await supabase.from("ops_settings").select("*").single(); if (error) throw error; return data; } });
}

function Spark({ rows, k }: { rows: MetricRow[]; k: keyof MetricRow }) {
  const pts = rows.filter((r) => r[k] != null);
  if (pts.length < 2) return <span className="text-xs text-muted-foreground">ยังไม่มีข้อมูลพอสำหรับกราฟ</span>;
  const t0 = Date.parse(pts[0]!.collected_at), t1 = Date.parse(pts[pts.length - 1]!.collected_at) || t0 + 1;
  const d = pts.map((r, i) => `${i ? "L" : "M"}${(((Date.parse(r.collected_at) - t0) / Math.max(1, t1 - t0)) * 200).toFixed(1)},${(40 - (Number(r[k]) / 100) * 40).toFixed(1)}`).join(" ");
  return <svg viewBox="0 0 200 40" className="h-10 w-full" role="img" aria-label={`${String(k)} 24h`}><path d={d} fill="none" className="stroke-primary" strokeWidth="1.5" /></svg>;
}

function Overview() {
  const s = useSettings();
  const integ = useServerFn(listIntegrations);
  const q = useQuery({
    queryKey: ["ops-overview"], refetchInterval: 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 86400_000).toISOString();
      const [agents, metrics] = await Promise.all([
        supabase.from("ops_agents").select("*").is("revoked_at", null).order("name"),
        supabase.from("ops_metrics").select("agent_id, collected_at, cpu_pct, mem_pct, disk_pct, queue_depth, services").gte("collected_at", since).order("collected_at").limit(5000),
      ]);
      if (agents.error) throw agents.error;
      return { agents: agents.data, metrics: metrics.data ?? [] };
    },
  });
  const ints = useQuery({ queryKey: ["integrations"], queryFn: () => integ() });
  if (q.isLoading || s.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, "th")} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      {!q.data!.agents.length ? <EmptyState message="ยังไม่มี agent ที่ส่งข้อมูล — สถานะทั้งหมดเป็น 'ไม่ทราบ' ไปที่แท็บ Agent เพื่อติดตั้งบนแม่ข่าย" /> : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {q.data!.agents.map((a) => {
            const rows = q.data!.metrics.filter((m) => m.agent_id === a.id) as unknown as MetricRow[];
            const latest = rows[rows.length - 1] ?? null;
            const h = agentHealth(latest, s.data as never);
            const svc = (latest as any)?.services ?? {};
            return (
              <div key={a.id} className="space-y-2 rounded-xl border bg-card p-4">
                <div className="flex items-center justify-between gap-2"><div className="font-semibold">{a.name} <span className="text-xs text-muted-foreground">({platformLabel(a.role)}{a.hostname ? ` · ${a.hostname}` : ""})</span></div><span className={`rounded px-2 py-0.5 text-xs ${HEALTH[h].cls}`}>{HEALTH[h].th}</span></div>
                <p className="text-xs text-muted-foreground">ข้อมูลล่าสุด: {latest ? fmtBangkok(latest.collected_at, "th") : "ไม่เคยได้รับ"}</p>
                {(["cpu_pct", "mem_pct", "disk_pct"] as const).map((k) => (
                  <div key={k} className="grid grid-cols-[4rem_4.5rem_1fr] items-center gap-2 text-sm"><span>{k === "cpu_pct" ? "CPU" : k === "mem_pct" ? "RAM" : "Disk"}</span><b>{fmt(h === "unknown" ? null : latest?.[k])}</b><Spark rows={rows} k={k} /></div>
                ))}
                <div className="text-sm">Queue: <b>{h === "unknown" ? "ไม่ทราบ" : fmt(latest?.queue_depth, "")}</b></div>
                {Object.keys(svc).length > 0 && <div className="flex flex-wrap gap-1">{Object.entries(svc).map(([n, st]) => <Badge key={n} variant={st === "up" ? "default" : st === "down" ? "destructive" : "secondary"}>{n}: {String(st)}</Badge>)}</div>}
              </div>
            );
          })}
        </div>
      )}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 font-semibold">สถานะการเชื่อมต่อระบบภายนอก</h2>
        {ints.isLoading ? <LoadingState /> : ints.error ? <ErrorState message="โหลดไม่ได้" /> : (
          <div className="flex flex-wrap gap-2">{(ints.data as any[] ?? []).map((i) => <Badge key={i.key} variant={i.status === "verified" ? "default" : "outline"}>{platformLabel(i.name_th)}: {String(i.effective ?? i.status).toUpperCase()}</Badge>)}</div>
        )}
      </div>
    </div>
  );
}

function Alerts() {
  const test = useServerFn(sendTestAlert);
  const retry = useServerFn(retryAlerts);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ops-alerts"], queryFn: async () => (await supabase.from("ops_alerts").select("*").order("created_at", { ascending: false }).limit(200)).data ?? [] });
  const t = useMutation({ mutationFn: () => test(), onSuccess: (r: any) => { toast.message(`Email: ${r?.email_status} · LINE: ${r?.line_status}${r?.last_error ? ` (${r.last_error})` : ""}`); qc.invalidateQueries({ queryKey: ["ops-alerts"] }); }, onError: (e) => toast.error(friendlyError(e, "th")) });
  const ST: Record<string, string> = { sent: "ส่งแล้ว", pending: "รอส่ง", failed: "ล้มเหลว", not_configured: "ยังไม่ได้เชื่อม" };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => t.mutate()} disabled={t.isPending}>ส่งการแจ้งเตือนทดสอบ</Button><Button size="sm" variant="outline" onClick={async () => { await retry(); qc.invalidateQueries({ queryKey: ["ops-alerts"] }); }}>ส่งรายการที่ค้าง</Button></div>
      <p className="text-xs text-muted-foreground">LINE ต้องมี Channel access token และ LINE ID ปลายทาง (แท็บตั้งค่า) · อีเมลยังไม่ได้เชื่อมผู้ให้บริการ · ระบบจะลองส่งทุกครั้งที่ agent ส่งข้อมูลเข้ามา</p>
      {q.isLoading ? <LoadingState /> : !q.data!.length ? <EmptyState message="ยังไม่มีการแจ้งเตือน" /> : (
        <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">เวลา</th><th>ระดับ</th><th>ข้อความ</th><th>Email</th><th>LINE</th><th>สถานะ</th></tr></thead>
          <tbody>{q.data!.map((a) => <tr key={a.id} className="border-b align-top"><td className="whitespace-nowrap p-2">{fmtBangkok(a.created_at, "th")}</td><td><Badge variant={a.severity === "critical" ? "destructive" : "secondary"}>{a.severity}</Badge></td><td className="max-w-md">{platformLabel(a.message)}{a.last_error && <div className="text-xs text-destructive">{platformLabel(a.last_error)}</div>}</td><td>{ST[a.email_status]}</td><td>{ST[a.line_status]}</td><td>{a.resolved_at ? "คลี่คลายแล้ว" : "เปิดอยู่"}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

function Logs() {
  const [level, setLevel] = useState("all");
  const [term, setTerm] = useState("");
  const s = useSettings();
  const q = useQuery({
    queryKey: ["ops-logs", level, term],
    queryFn: async () => {
      let r = supabase.from("system_logs").select("id, created_at, source, level, message").order("created_at", { ascending: false }).limit(300);
      if (level !== "all") r = r.eq("level", level);
      if (term.trim()) r = r.ilike("message", `%${term.trim().replace(/[%_]/g, "")}%`);
      const { data, error } = await r; if (error) throw error; return data;
    },
  });
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">เก็บ {s.data?.log_retention_days ?? "…"} วัน (ขั้นต่ำ 90 วัน) · log แก้ไขไม่ได้และลบก่อนครบกำหนดไม่ได้</p>
      <div className="flex flex-wrap gap-2"><select className="rounded-md border bg-background px-2 text-sm" value={level} onChange={(e) => setLevel(e.target.value)}>{["all", "debug", "info", "warn", "error", "critical"].map((l) => <option key={l}>{l}</option>)}</select><Input className="max-w-xs" placeholder="ค้นหาข้อความ" value={term} onChange={(e) => setTerm(e.target.value)} /></div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, "th")} /> : !q.data!.length ? <EmptyState message="ไม่มี log" /> : (
        <div className="max-h-[60vh] overflow-auto rounded-xl border bg-card font-mono text-xs">{q.data!.map((l) => <div key={l.id} className="border-b p-2"><span className="text-muted-foreground">{fmtBangkok(l.created_at, "th")}</span> <b className={l.level === "error" || l.level === "critical" ? "text-destructive" : ""}>{l.level.toUpperCase()}</b> [{platformLabel(l.source)}] {platformLabel(l.message)}</div>)}</div>
      )}
    </div>
  );
}

function Backups() {
  const s = useSettings();
  const q = useQuery({ queryKey: ["ops-backups"], queryFn: async () => (await supabase.from("backup_jobs").select("*, ops_agents(name)").order("started_at", { ascending: false }).limit(300)).data ?? [] });
  if (q.isLoading || s.isLoading) return <LoadingState />;
  const comp = backupCompliance(q.data as never, s.data!.rpo_minutes);
  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-card p-3 text-sm">เป้าหมาย: backup ทุกวัน · เก็บ {s.data!.backup_retention_days} วัน · RTO ≤ {s.data!.rto_minutes / 60} ชม. · RPO ≤ {s.data!.rpo_minutes / 60} ชม. — <span className="text-muted-foreground">สถานะด้านล่างมาจากผลที่ agent รายงานเท่านั้น</span></div>
      {!q.data!.length ? <EmptyState message="ยังไม่มีผล backup ที่รายงานเข้ามา — ยังยืนยันไม่ได้ว่ามี backup" /> : (
        <>
          <div className="grid gap-2 md:grid-cols-3">{Object.entries(comp).map(([t, c]) => (
            <div key={t} className="rounded-xl border bg-card p-3 text-sm"><div className="font-semibold">{platformLabel(t)}</div><div>สำเร็จล่าสุด: {c.lastSuccess ? fmtBangkok(c.lastSuccess, "th") : "ไม่มี"}</div><div>RPO: <Badge variant={c.rpoMet ? "default" : "destructive"}>{c.rpoMet ? "ผ่าน" : "ไม่ผ่าน"}</Badge>{c.ageMinutes != null && ` (${Math.round(c.ageMinutes / 60)} ชม.)`}</div>{c.failures24h > 0 && <div className="text-destructive">ล้มเหลว 24 ชม.: {c.failures24h}</div>}</div>
          ))}</div>
          <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">เริ่ม</th><th>เป้าหมาย</th><th>สถานะ</th><th>ขนาด</th><th>Checksum</th><th>ที่เก็บ</th><th>หมดอายุ</th><th>Agent</th></tr></thead>
            <tbody>{q.data!.map((b: any) => <tr key={b.id} className="border-b"><td className="whitespace-nowrap p-2">{fmtBangkok(b.started_at, "th")}</td><td>{platformLabel(b.target)}</td><td><Badge variant={b.status === "succeeded" ? "default" : b.status === "failed" ? "destructive" : "secondary"}>{b.status}</Badge>{b.error && <div className="max-w-xs text-xs text-destructive">{platformLabel(b.error)}</div>}</td><td>{b.size_bytes ? `${(b.size_bytes / 1048576).toFixed(1)} MB` : "-"}</td><td className="font-mono text-xs">{b.checksum?.slice(0, 18) ?? "-"}</td><td className="max-w-[12rem] truncate text-xs">{b.location ?? "-"}</td><td className="whitespace-nowrap">{b.expires_at ? fmtBangkok(b.expires_at, "th") : "-"}</td><td>{b.ops_agents?.name}</td></tr>)}</tbody></table></div>
        </>
      )}
    </div>
  );
}

function Drills() {
  const qc = useQueryClient();
  const s = useSettings();
  const q = useQuery({ queryKey: ["ops-drills"], queryFn: async () => (await supabase.from("restore_drills").select("*").order("started_at", { ascending: false })).data ?? [] });
  const backups = useQuery({ queryKey: ["ops-backups-ok"], queryFn: async () => (await supabase.from("backup_jobs").select("id, target, started_at").eq("status", "succeeded").order("started_at", { ascending: false }).limit(50)).data ?? [] });
  const [f, setF] = useState({ backup: "", target: "openedx_mysql", env: "", started: "", finished: "", incident: "", result: "passed", verification: "" });
  const [files, setFiles] = useState<FileList | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      if (!files?.length) throw new Error("evidence_required");
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const paths: string[] = [];
      for (const file of Array.from(files)) {
        const p = `drills/${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error } = await supabase.storage.from("ops-evidence").upload(p, file);
        if (error) throw error;
        paths.push(p);
      }
      const iso = (v: string) => new Date(v).toISOString();
      const { error } = await supabase.rpc("record_restore_drill", { _backup: f.backup || null as never, _target: f.target, _env: f.env, _started: iso(f.started), _finished: iso(f.finished), _incident: iso(f.incident || f.started), _result: f.result, _verification: f.verification, _evidence: paths });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("บันทึก restore drill แล้ว"); qc.invalidateQueries({ queryKey: ["ops-drills"] }); },
    onError: (e) => toast.error(friendlyError(e, "th")),
  });
  const open = async (p: string) => { const { data } = await supabase.storage.from("ops-evidence").createSignedUrl(p, 300); if (data) window.open(data.signedUrl, "_blank", "noopener"); };
  const rto = s.data?.rto_minutes ?? TARGETS.rtoMinutes, rpo = s.data?.rpo_minutes ?? TARGETS.rpoMinutes;
  return (
    <div className="grid gap-4 xl:grid-cols-[24rem_1fr]">
      <form className="space-y-2 rounded-xl border bg-card p-4 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2 className="font-semibold">บันทึกผลซ้อมกู้คืน</h2>
        <label className="block">Backup ที่ใช้<select className="mt-1 w-full rounded-md border bg-background p-2" value={f.backup} onChange={(e) => setF({ ...f, backup: e.target.value })}><option value="">— ไม่ได้มาจาก backup ที่รายงานเข้าระบบ —</option>{backups.data?.map((b) => <option key={b.id} value={b.id}>{platformLabel(b.target)} · {fmtBangkok(b.started_at, "th")}</option>)}</select></label>
        {!f.backup && <label className="block">ระบบ<select className="mt-1 w-full rounded-md border bg-background p-2" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })}>{["portal_db", "openedx_mysql", "openedx_mongo", "media", "config", "other"].map((target) => <option key={target} value={target}>{platformLabel(target)}</option>)}</select></label>}
        <label className="block">สภาพแวดล้อมที่กู้คืน<Input required value={f.env} placeholder="เช่น staging-restore-01" onChange={(e) => setF({ ...f, env: e.target.value })} /></label>
        <label className="block">เวลาสมมติเกิดเหตุ<Input type="datetime-local" value={f.incident} onChange={(e) => setF({ ...f, incident: e.target.value })} /></label>
        <label className="block">เริ่มกู้คืน<Input type="datetime-local" required value={f.started} onChange={(e) => setF({ ...f, started: e.target.value })} /></label>
        <label className="block">ระบบกลับมาใช้งานได้<Input type="datetime-local" required value={f.finished} onChange={(e) => setF({ ...f, finished: e.target.value })} /></label>
        <label className="block">ผล<select className="mt-1 w-full rounded-md border bg-background p-2" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}><option value="passed">ผ่าน</option><option value="partial">ผ่านบางส่วน</option><option value="failed">ไม่ผ่าน</option></select></label>
        <label className="block">วิธีตรวจสอบ (เช่น จำนวนแถว/ล็อกอินได้/เปิดคอร์สได้)<Textarea required minLength={10} value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value })} /></label>
        <label className="block">หลักฐาน (ภาพหน้าจอ/log/PDF)<Input type="file" multiple required onChange={(e) => setFiles(e.target.files)} /></label>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? "กำลังบันทึก…" : "บันทึก"}</Button>
      </form>
      <div className="space-y-2">
        {q.isLoading ? <LoadingState /> : !q.data!.length ? <EmptyState message="ยังไม่มีการซ้อมกู้คืน — ยังไม่มีหลักฐานว่า RTO/RPO ผ่าน" /> : q.data!.map((d) => {
          const v = drillVerdict(d, rto, rpo);
          return (
            <div key={d.id} className="space-y-1 rounded-xl border bg-card p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{platformLabel(d.target)}</b><span className="text-muted-foreground">{d.environment} · {fmtBangkok(d.started_at, "th")}</span><Badge variant={v.ok ? "default" : "destructive"}>{v.ok ? "ผ่านเป้าหมาย" : "ไม่ผ่าน/ไม่ครบ"}</Badge></div>
              <div>RTO {d.rto_minutes} นาที {v.rtoMet ? "✓" : "✗"} (เป้า ≤ {rto}) · RPO {d.rpo_minutes ?? "ไม่ทราบ (ไม่ได้ผูก backup)"}{d.rpo_minutes != null && ` นาที ${v.rpoMet ? "✓" : "✗"}`} (เป้า ≤ {rpo})</div>
              <p className="whitespace-pre-wrap text-muted-foreground">{d.verification}</p>
              <div className="flex flex-wrap gap-2">{d.evidence_paths.map((p) => <button key={p} type="button" className="text-xs text-brand-ink underline" onClick={() => open(p)}>{p.split("/").pop()}</button>)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LoadTests() {
  const up = useServerFn(uploadLoadTest);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ops-load"], queryFn: async () => (await supabase.from("load_test_runs").select("id, scenario, target_users, tier, environment, started_at, duration_s, max_vus, requests, rps, error_rate, p50_ms, p95_ms, p99_ms, cpu_peak_pct, mem_peak_pct, thresholds_passed").order("created_at", { ascending: false })).data ?? [] });
  const [env, setEnv] = useState("");
  const m = useMutation({
    mutationFn: async (file: File) => up({ data: { summary: await file.text(), environment: env } }),
    onSuccess: (r) => { toast.success(r.resourcesFound ? "บันทึกผลรันแล้ว" : "บันทึกผลรันแล้ว (ไม่พบข้อมูล CPU/RAM จาก agent ในช่วงเวลาทดสอบ)"); qc.invalidateQueries({ queryKey: ["ops-load"] }); },
    onError: (e) => toast.error(friendlyError(e, "th")),
  });
  const Table = ({ rows }: { rows: any[] }) => !rows.length ? <EmptyState message="ยังไม่มีผลรันจริง" /> : (
    <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">เวลา</th><th>สถานการณ์</th><th>เป้า</th><th>VU สูงสุด</th><th>Requests</th><th>p50/p95/p99 (ms)</th><th>Error</th><th>CPU/RAM สูงสุด</th><th>Threshold</th><th>สภาพแวดล้อม</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id} className="border-b"><td className="whitespace-nowrap p-2">{r.started_at ? fmtBangkok(r.started_at, "th") : "-"}</td><td>{r.scenario}</td><td>{r.target_users}</td><td>{r.max_vus ?? "-"}</td><td>{r.requests}{r.rps != null && ` (${Number(r.rps).toFixed(1)}/s)`}</td><td>{[r.p50_ms, r.p95_ms, r.p99_ms].map((x) => (x == null ? "-" : Math.round(x))).join(" / ")}</td><td>{r.error_rate == null ? "-" : `${(r.error_rate * 100).toFixed(2)}%`}</td><td>{fmt(r.cpu_peak_pct)} / {fmt(r.mem_peak_pct)}</td><td>{r.thresholds_passed == null ? "-" : r.thresholds_passed ? "ผ่าน" : "ไม่ผ่าน"}</td><td className="text-xs">{r.environment}</td></tr>)}</tbody></table></div>
  );
  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h2 className="font-semibold">สคริปต์สำหรับเครื่องทดสอบภายนอก</h2>
        <div className="flex flex-wrap gap-2"><Button asChild size="sm" variant="outline"><a href="/ops/k6-rusedx.js" download>k6-rusedx.js</a></Button><Button asChild size="sm" variant="outline"><a href="/ops/LOAD-TEST-SCENARIOS.md" download>Scenarios (.md)</a></Button></div>
        <p className="text-muted-foreground">อัปโหลดไฟล์ summary JSON จาก k6 ระบบอ่านตัวเลขจากไฟล์ฝั่งเซิร์ฟเวอร์ และจับคู่ CPU/RAM จาก agent ในช่วงเวลาที่รัน</p>
        <div className="flex flex-wrap items-center gap-2"><Input className="max-w-xs" placeholder="สภาพแวดล้อม เช่น staging 4vCPU/8GB" value={env} onChange={(e) => setEnv(e.target.value)} /><Input className="max-w-xs" type="file" accept="application/json,.json" disabled={!env.trim() || m.isPending} onChange={(e) => { const fl = e.target.files?.[0]; if (fl) m.mutate(fl); e.target.value = ""; }} /></div>
      </div>
      {q.isLoading ? <LoadingState /> : (<>
        <h2 className="font-semibold">เป้าหมายที่ยืนยันแล้ว: 100 / 150 / 300 คน</h2>
        <Table rows={q.data!.filter((r) => r.tier === "confirmed")} />
        <h2 className="font-semibold">เป้าหมาย 10,000 คน <Badge variant="secondary">รอผู้ว่าจ้างยืนยัน</Badge></h2>
        <Table rows={q.data!.filter((r) => r.tier !== "confirmed")} />
      </>)}
    </div>
  );
}

function Agents() {
  const create = useServerFn(createAgent);
  const revoke = useServerFn(revokeAgent);
  const qc = useQueryClient();
  const [name, setName] = useState(""); const [role, setRole] = useState("portal");
  const [token, setToken] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["ops-agents"], queryFn: async () => (await supabase.from("ops_agents").select("*").order("created_at")).data ?? [] });
  const c = useMutation({ mutationFn: () => create({ data: { name, role: role as never } }), onSuccess: (r) => { setToken(r.token); setName(""); qc.invalidateQueries({ queryKey: ["ops-agents"] }); }, onError: (e) => toast.error(friendlyError(e, "th")) });
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">เพิ่ม agent บนแม่ข่าย</h2>
        <div className="flex flex-wrap gap-2"><Input className="max-w-xs" placeholder="ชื่อ เช่น learning-app-01" value={name} onChange={(e) => setName(e.target.value)} /><select className="rounded-md border bg-background px-2" value={role} onChange={(e) => setRole(e.target.value)}>{["portal", "openedx", "database", "storage", "other"].map((r) => <option key={r} value={r}>{platformLabel(r)}</option>)}</select><Button size="sm" disabled={!name.trim() || c.isPending} onClick={() => c.mutate()}>สร้าง token</Button></div>
        {token && <div className="space-y-1 rounded-md border border-accent bg-accent/10 p-3"><p className="font-semibold">คัดลอก token นี้ตอนนี้ — จะไม่แสดงอีก</p><code className="block break-all">{token}</code></div>}
        <ol className="ml-5 list-decimal space-y-1 text-muted-foreground">
          <li>ดาวน์โหลด <a className="text-brand-ink underline" href="/ops/rusedx-agent.sh" download>rusedx-agent.sh</a> ไปไว้ที่ /usr/local/bin บนแม่ข่าย</li>
          <li>สร้าง /etc/rusedx-agent.env ใส่ RUSEDX_URL={origin} และ RUSEDX_TOKEN=…</li>
          <li>ตั้ง cron: <code>* * * * * root /usr/local/bin/rusedx-agent.sh sample</code></li>
          <li>ครอบคำสั่ง backup เดิมด้วย <code>rusedx-agent.sh backup &lt;target&gt; &lt;ไฟล์&gt; -- &lt;คำสั่ง&gt;</code> เพื่อรายงานผลจริง</li>
        </ol>
      </div>
      {q.isLoading ? <LoadingState /> : !q.data!.length ? <EmptyState message="ยังไม่มี agent" /> : (
        <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full"><thead><tr className="border-b text-left"><th className="p-2">ชื่อ</th><th>บทบาท</th><th>Token</th><th>ติดต่อล่าสุด</th><th>เวอร์ชัน</th><th /></tr></thead>
          <tbody>{q.data!.map((a) => <tr key={a.id} className="border-b"><td className="p-2">{a.name}</td><td>{platformLabel(a.role)}</td><td className="font-mono">…{a.token_hint}</td><td>{a.last_seen_at ? fmtBangkok(a.last_seen_at, "th") : "ยังไม่เคย"}</td><td>{a.agent_version ?? "-"}</td><td>{a.revoked_at ? <Badge variant="secondary">ยกเลิกแล้ว</Badge> : <Button size="sm" variant="ghost" onClick={async () => { const reason = prompt("เหตุผลที่ยกเลิก token"); if (!reason) return; try { await revoke({ data: { id: a.id, reason } }); qc.invalidateQueries({ queryKey: ["ops-agents"] }); } catch (e) { toast.error(friendlyError(e, "th")); } }}>ยกเลิก</Button>}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

function Settings() {
  const s = useSettings();
  const qc = useQueryClient();
  const [v, setV] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: async () => {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      for (const [k, x] of Object.entries(v)) patch[k] = k === "line_target" ? (x.trim() || null) : Number(x);
      const { error } = await supabase.from("ops_settings").update(patch as never).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("บันทึกแล้ว"); setV({}); qc.invalidateQueries({ queryKey: ["ops-settings"] }); },
    onError: (e) => toast.error(friendlyError(e, "th")),
  });
  if (s.isLoading) return <LoadingState />;
  const fields: Array<[string, string]> = [["log_retention_days", "เก็บ system log (วัน, ≥90)"], ["backup_retention_days", "เก็บ backup (วัน)"], ["rto_minutes", "RTO (นาที)"], ["rpo_minutes", "RPO (นาที)"], ["cpu_alert_pct", "เตือน CPU ≥ %"], ["mem_alert_pct", "เตือน RAM ≥ %"], ["disk_alert_pct", "เตือน Disk ≥ %"], ["queue_alert", "เตือน Queue ≥"], ["stale_minutes", "รอบส่งข้อมูลของ agent (นาที)"], ["line_target", "LINE ID ปลายทาง (user/group)"]];
  return (
    <form className="grid max-w-2xl gap-2 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {fields.map(([k, l]) => <label key={k} className="block">{l}<Input value={v[k] ?? String((s.data as any)?.[k] ?? "")} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}
      <p className="text-xs text-muted-foreground sm:col-span-2">LINE Channel access token เก็บเป็นความลับฝั่งเซิร์ฟเวอร์ ไม่ใส่ในหน้านี้</p>
      <Button type="submit" className="sm:col-span-2" disabled={save.isPending || !Object.keys(v).length}>บันทึก</Button>
    </form>
  );
}
