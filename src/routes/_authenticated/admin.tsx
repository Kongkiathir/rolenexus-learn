import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DemoBadge, EmptyState, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { platformLabel } from "@/lib/presentation-labels";
import { listIntegrations, setAccountStatus, updateIntegrationStatus } from "@/lib/admin.functions";
import { guestSettingsSchema, reasonSchema, roleAssignSchema, type AccountAction } from "@/lib/validation";
import type { IntegrationStatus } from "@/lib/integrations";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "ผู้ดูแลระบบ — RUS-EdX" },
      { name: "description", content: "จัดการผู้ใช้ สิทธิ์ การตั้งค่า และการเชื่อมต่อระบบ" },
      { property: "og:title", content: "ผู้ดูแลระบบ — RUS-EdX" },
      { property: "og:description", content: "จัดการผู้ใช้และสิทธิ์" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { t } = useI18n();
  const acc = useAccount();
  if (acc.isLoading) return <LoadingState />;
  if (!acc.data?.isAdmin) return <div className="mx-auto max-w-xl p-8"><ErrorState message={friendlyError(new Error("forbidden"), "th")} /></div>;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold text-brand-ink">{t("admin")}</h1>
      <Tabs defaultValue="users">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="users">{t("users")}</TabsTrigger>
          <TabsTrigger value="settings">{t("settings")}</TabsTrigger>
          <TabsTrigger value="integrations">{t("integrations")}</TabsTrigger>
          <TabsTrigger value="audit">{t("audit")}</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><UsersTab selfId={acc.data.user.id} /></TabsContent>
        <TabsContent value="settings"><SettingsTab /></TabsContent>
        <TabsContent value="integrations"><IntegrationsTab /></TabsContent>
        <TabsContent value="audit"><AuditTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function useScopes() {
  return useQuery({
    queryKey: ["scopes"],
    queryFn: async () => {
      const [f, c] = await Promise.all([
        supabase.from("faculties").select("id, code, name_th, is_demo").order("code"),
        supabase.from("courses").select("id, code, title_th, faculty_id, is_demo, is_public_preview").order("code"),
      ]);
      if (f.error || c.error) throw f.error ?? c.error;
      return { faculties: f.data, courses: c.data };
    },
  });
}

function UsersTab({ selfId }: { selfId: string }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const statusFn = useServerFn(setAccountStatus);
  const scopes = useScopes();
  const users = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const [p, r] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, status, status_reason, is_demo, created_at, faculty_id").order("created_at", { ascending: false }),
        supabase.from("user_roles").select("id, user_id, role, faculty_id, course_id"),
      ]);
      if (p.error || r.error) throw p.error ?? r.error;
      return p.data.map((u) => ({ ...u, roles: r.data.filter((x) => x.user_id === u.id) }));
    },
  });
  const [action, setAction] = useState<{ userId: string; action: AccountAction } | null>(null);
  const [reason, setReason] = useState("");
  const [roleFor, setRoleFor] = useState<string | null>(null);
  const [roleForm, setRoleForm] = useState({ role: "learner", scopeType: "course", scopeId: "" });
  const [err, setErr] = useState<string | null>(null);

  const doAction = useMutation({
    mutationFn: async () => {
      const r = reasonSchema.safeParse(reason);
      if (!r.success) throw new Error(locale === "th" ? "กรุณาระบุเหตุผล 5–500 ตัวอักษร" : "Reason must be 5–500 chars");
      return statusFn({ data: { ...action!, reason: r.data } });
    },
    onSuccess: () => { toast.success(t("saved")); setAction(null); setReason(""); setErr(null); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e) => setErr(friendlyError(e, locale)),
  });
  const assign = useMutation({
    mutationFn: async () => {
      const payload = {
        userId: roleFor!,
        role: roleForm.role as "learner",
        facultyId: roleForm.role !== "admin" && roleForm.scopeType === "faculty" ? roleForm.scopeId || null : null,
        courseId: roleForm.role !== "admin" && roleForm.scopeType === "course" ? roleForm.scopeId || null : null,
      };
      const p = roleAssignSchema.safeParse(payload);
      if (!p.success) throw new Error(locale === "th" ? "กรุณาเลือกขอบเขตคณะหรือรายวิชา" : "Choose a faculty or course scope");
      const { error } = await supabase.from("user_roles").insert({ user_id: p.data.userId, role: p.data.role, faculty_id: p.data.facultyId, course_id: p.data.courseId });
      if (error) throw new Error(error.code === "23505" ? (locale === "th" ? "มีบทบาทนี้อยู่แล้ว" : "Role already assigned") : error.message);
    },
    onSuccess: () => { toast.success(t("saved")); setRoleFor(null); setErr(null); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e) => setErr(e.message),
  });
  const setFaculty = useMutation({
    mutationFn: async ({ userId, facultyId }: { userId: string; facultyId: string | null }) => {
      const { error } = await supabase.rpc("admin_set_profile_faculty", { _target: userId, _faculty: facultyId as string });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("user_roles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
    onError: () => toast.error(t("error_generic")),
  });

  const scopeLabel = (r: { faculty_id: string | null; course_id: string | null }) => {
    if (r.faculty_id) return scopes.data?.faculties.find((f) => f.id === r.faculty_id)?.code ?? "faculty";
    if (r.course_id) return scopes.data?.courses.find((c) => c.id === r.course_id)?.code ?? "course";
    return "global";
  };

  if (users.isLoading) return <LoadingState />;
  if (users.isError) return <ErrorState onRetry={() => users.refetch()} />;
  if (!users.data?.length) return <EmptyState message="—" />;

  return (
    <div className="mt-4 space-y-3">
      {users.data.map((u) => (
        <div key={u.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{u.full_name || "—"}</span>
            <span className="text-sm text-muted-foreground">{u.email}</span>
            <Badge variant={u.status === "active" ? "secondary" : "destructive"}>{u.status}</Badge>
            {u.is_demo && <DemoBadge />}
          </div>
          {u.status_reason && <p className="mt-1 text-xs text-muted-foreground">{t("reason")}: {u.status_reason}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {u.roles.map((r) => (
              <Badge key={r.id} variant="outline" className="gap-1">
                {r.role} · {scopeLabel(r)}
                {!(r.role === "admin" && u.id === selfId) && (
                  <button aria-label="revoke" className="ml-1 text-destructive" onClick={() => revoke.mutate(r.id)}>×</button>
                )}
              </Badge>
            ))}
          </div>
          {u.id !== selfId && u.status !== "deleted" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <select aria-label={t("faculty")} className="h-8 rounded-md border bg-background px-2 text-xs" value={u.faculty_id ?? ""} onChange={(e) => setFaculty.mutate({ userId: u.id, facultyId: e.target.value || null })}>
                <option value="">{t("faculty")}: —</option>
                {scopes.data?.faculties.map((f) => <option key={f.id} value={f.id}>{f.code}</option>)}
              </select>
              <Button size="sm" variant="outline" onClick={() => { setRoleFor(u.id); setErr(null); }}>{t("assign_role")}</Button>
              {u.status === "pending" && <Button size="sm" onClick={() => setAction({ userId: u.id, action: "approve" })}>{t("approve")}</Button>}
              {u.status === "active" && <Button size="sm" variant="outline" onClick={() => setAction({ userId: u.id, action: "suspend" })}>{t("suspend")}</Button>}
              {u.status === "suspended" && <Button size="sm" onClick={() => setAction({ userId: u.id, action: "restore" })}>{t("restore")}</Button>}
              <Button size="sm" variant="destructive" onClick={() => setAction({ userId: u.id, action: "delete" })}>{t("delete")}</Button>
            </div>
          )}
        </div>
      ))}

      <Dialog open={!!action} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{action && t(action.action)}</DialogTitle></DialogHeader>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <Label htmlFor="reason">{t("reason")}</Label>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>{t("cancel")}</Button>
            <Button variant={action?.action === "delete" ? "destructive" : "default"} onClick={() => doAction.mutate()} disabled={doAction.isPending}>{doAction.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!roleFor} onOpenChange={(o) => !o && setRoleFor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("assign_role")}</DialogTitle></DialogHeader>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <Label>{t("role")}</Label>
          <select className="h-9 rounded-md border bg-background px-3 text-sm" value={roleForm.role} onChange={(e) => setRoleForm({ ...roleForm, role: e.target.value })}>
            {["learner", "instructor", "observer", "faculty_admin", "admin"].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          {roleForm.role !== "admin" && (
            <>
              <Label>{t("scope")}</Label>
              <select className="h-9 rounded-md border bg-background px-3 text-sm" value={roleForm.scopeType} onChange={(e) => setRoleForm({ ...roleForm, scopeType: e.target.value, scopeId: "" })}>
                <option value="course">{t("course")}</option>
                <option value="faculty">{t("faculty")}</option>
              </select>
              <select className="h-9 rounded-md border bg-background px-3 text-sm" value={roleForm.scopeId} onChange={(e) => setRoleForm({ ...roleForm, scopeId: e.target.value })}>
                <option value="">—</option>
                {roleForm.scopeType === "faculty"
                  ? scopes.data?.faculties.map((f) => <option key={f.id} value={f.id}>{f.code} {f.name_th}</option>)
                  : scopes.data?.courses.map((c) => <option key={c.id} value={c.id}>{c.code} {c.title_th}</option>)}
              </select>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleFor(null)}>{t("cancel")}</Button>
            <Button onClick={() => assign.mutate()} disabled={assign.isPending}>{t("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SettingsTab() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const scopes = useScopes();
  const s = useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("key, value");
      if (error) throw error;
      return Object.fromEntries(data.map((r) => [r.key, r.value])) as any;
    },
  });
  const [mode, setMode] = useState("review");
  const [captcha, setCaptcha] = useState(false);
  const [guest, setGuest] = useState({ enabled: true, session_minutes: 30, max_lessons: 3 });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!s.data) return;
    setMode(s.data.signup_approval?.mode ?? "review");
    setCaptcha(!!s.data.captcha?.required);
    if (s.data.guest_preview) setGuest(s.data.guest_preview);
  }, [s.data]);

  const save = useMutation({
    mutationFn: async () => {
      const g = guestSettingsSchema.safeParse(guest);
      if (!g.success) throw new Error(locale === "th" ? "เวลา 5–240 นาที และจำนวนบทเรียน 1–50" : "Minutes 5–240, lessons 1–50");
      const rows = [
        { key: "signup_approval", value: { mode } },
        { key: "captcha", value: { required: captcha } },
        { key: "guest_preview", value: g.data },
      ];
      for (const r of rows) {
        const { error } = await supabase.from("app_settings").update({ value: r.value, updated_at: new Date().toISOString() }).eq("key", r.key);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => { setErr(null); toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["settings"] }); },
    onError: (e) => setErr(e.message),
  });
  const togglePreview = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase.from("courses").update({ is_public_preview: value }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scopes"] }),
    onError: () => toast.error(t("error_generic")),
  });

  if (s.isLoading) return <LoadingState />;
  if (s.isError) return <ErrorState onRetry={() => s.refetch()} />;
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-2">
      <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <h3 className="font-semibold">{locale === "th" ? "การอนุมัติสมาชิก" : "Signup approval"}</h3>
        <select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="review">{locale === "th" ? "ตรวจสอบโดยผู้ดูแล" : "Manual review"}</option>
          <option value="auto">{locale === "th" ? "อนุมัติอัตโนมัติ" : "Automatic"}</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><Switch checked={captcha} onCheckedChange={setCaptcha} />{locale === "th" ? "บังคับ CAPTCHA ตอนสมัคร (ต้องตั้งค่า credentials ก่อน)" : "Require CAPTCHA at signup (needs credentials)"}</label>
        <h3 className="pt-2 font-semibold">{t("guest_title")}</h3>
        <label className="flex items-center gap-2 text-sm"><Switch checked={guest.enabled} onCheckedChange={(v) => setGuest({ ...guest, enabled: v })} />{locale === "th" ? "เปิดใช้" : "Enabled"}</label>
        <Label htmlFor="gm">{locale === "th" ? "ระยะเวลา session (นาที)" : "Session length (minutes)"}</Label>
        <Input id="gm" type="number" value={guest.session_minutes} onChange={(e) => setGuest({ ...guest, session_minutes: Number(e.target.value) })} />
        <Label htmlFor="gl">{locale === "th" ? "จำนวนบทเรียนสูงสุดต่อ session" : "Max lessons per session"}</Label>
        <Input id="gl" type="number" value={guest.max_lessons} onChange={(e) => setGuest({ ...guest, max_lessons: Number(e.target.value) })} />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
      </form>
      <div className="rounded-xl border bg-card p-5">
        <h3 className="mb-3 font-semibold">{locale === "th" ? "รายวิชาที่เปิดให้ Guest" : "Courses open to guests"}</h3>
        <ul className="space-y-2">
          {scopes.data?.courses.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
              <span>{c.code} {c.title_th} {c.is_demo && <DemoBadge className="ml-1" />}</span>
              <Switch checked={c.is_public_preview} onCheckedChange={(v) => togglePreview.mutate({ id: c.id, value: v })} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function IntegrationsTab() {
  const { pick, locale } = useI18n();
  const qc = useQueryClient();
  const listFn = useServerFn(listIntegrations);
  const updateFn = useServerFn(updateIntegrationStatus);
  const q = useQuery({ queryKey: ["integrations"], queryFn: () => listFn() });
  const upd = useMutation({
    mutationFn: (v: { key: string; status: IntegrationStatus }) => updateFn({ data: v as any }),
    onSuccess: () => { toast.success("OK"); qc.invalidateQueries({ queryKey: ["integrations"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-muted-foreground">
        {locale === "th"
          ? "DEMO = ข้อมูลจำลอง · SANDBOX = ระบบทดสอบของผู้ให้บริการ · CONNECTED = มี credentials และเชื่อมต่อแล้ว · VERIFIED = ผ่านการตรวจสอบการเชื่อมต่อจริง"
          : "DEMO = simulated · SANDBOX = provider test env · CONNECTED = credentials configured · VERIFIED = passed a real connection check"}
      </p>
      {q.data?.map((a) => (
        <div key={a.key} className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2"><span className="font-medium">{platformLabel(pick(a.name_th, a.name_en), locale)}</span><IntegrationBadge status={a.effective} /></div>
            <p className="text-xs text-muted-foreground">{platformLabel(a.notes ?? "", locale)}</p>
            <p className="text-xs text-muted-foreground">credentials: {a.secretsPresent ? "✓" : "✗"} ({a.key === "openedx" ? (locale === "th" ? "ข้อมูลการเชื่อมต่อระบบการเรียนรู้" : "Learning platform connection settings") : a.requiredSecrets.join(", ")}){a.requiresApproval ? (locale === "th" ? " · ต้องได้รับอนุมัติ" : " · approval required") : ""}</p>
          </div>
          <select className="h-9 rounded-md border bg-background px-3 text-sm" value={a.status} disabled={upd.isPending} onChange={(e) => upd.mutate({ key: a.key, status: e.target.value as IntegrationStatus })}>
            {["demo", "sandbox", "connected", "verified"].map((s) => <option key={s} value={s}>{s.toUpperCase()}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

function AuditTab() {
  const { locale } = useI18n();
  const q = useQuery({
    queryKey: ["audit"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_logs").select("id, actor_id, action, table_name, record_id, reason, created_at").order("id", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <div className="mt-4"><EmptyState message="—" /></div>;
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left"><tr><th className="p-2">#</th><th className="p-2">time</th><th className="p-2">action</th><th className="p-2">table</th><th className="p-2">record</th><th className="p-2">reason</th><th className="p-2">actor</th></tr></thead>
        <tbody>
          {q.data.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="p-2">{r.id}</td>
              <td className="whitespace-nowrap p-2">{new Date(r.created_at).toLocaleString(locale === "th" ? "th-TH" : "en-US")}</td>
              <td className="p-2">{r.action}</td>
              <td className="p-2">{r.table_name}</td>
              <td className="max-w-32 truncate p-2 font-mono text-xs">{r.record_id}</td>
              <td className="p-2">{platformLabel(r.reason ?? "", locale)}</td>
              <td className="max-w-24 truncate p-2 font-mono text-xs">{r.actor_id ?? "system"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
