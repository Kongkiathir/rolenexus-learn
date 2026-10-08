import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { getCertificateRender } from "@/lib/certificates.functions";
import { downloadBytes, renderCertificatePdf, thaiDate } from "@/lib/certificate-pdf";
import { friendlyError, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/certificates")({
  head: () => ({
    meta: [
      { title: "ใบรับรองและ Badge — RUS-EdX" },
      { name: "description", content: "ขอรับใบรับรองจากผลเรียนที่ประกาศแล้ว ดาวน์โหลด PDF ภาษาไทย ตรวจสอบด้วย QR และแชร์คอลเลกชัน" },
      { property: "og:title", content: "ใบรับรองและ Badge — RUS-EdX" },
      { property: "og:description", content: "Course Certificate, Program Certificate และ Micro Module Badge" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CertificatesPage,
});

const KIND: Record<string, string> = { course_certificate: "ใบรับรองรายวิชา", program_certificate: "ใบรับรองชุดวิชา", micro_badge: "Micro Module Badge" };
const STATUS: Record<string, { th: string; v: "default" | "destructive" | "secondary" }> = { valid: { th: "ใช้ได้", v: "default" }, revoked: { th: "เพิกถอน", v: "destructive" }, superseded: { th: "ถูกแทนที่", v: "secondary" } };
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function usePdf() {
  const render = useServerFn(getCertificateRender);
  const { locale } = useI18n();
  return useMutation({
    mutationFn: async (id: string) => { const d = await render({ data: { id } }); downloadBytes(await renderCertificatePdf(d as any), `${(d.cert as any).serial}.pdf`); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
}

function CertificatesPage() {
  const { data: account, isLoading } = useAccount();
  if (isLoading) return <LoadingState />;
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-8">
      <h1 className="text-3xl font-bold text-brand-ink">ใบรับรองและ Badge</h1>
      <p className="text-sm text-muted-foreground">ออกได้เฉพาะเมื่อผลเรียนได้รับการรับรองและประกาศแล้ว · ภาพลายเซ็นบน PDF เป็นเพียงภาพ ยังไม่รองรับลายเซ็นดิจิทัลเชิงรหัสจริง ให้ตรวจสอบสถานะผ่าน QR</p>
      <Tabs defaultValue="mine">
        <TabsList className="flex-wrap"><TabsTrigger value="mine">ของฉัน</TabsTrigger><TabsTrigger value="coll">คอลเลกชัน</TabsTrigger>
          {account?.canManage && <><TabsTrigger value="tpl">Template</TabsTrigger><TabsTrigger value="issued">ที่ออกแล้ว</TabsTrigger></>}</TabsList>
        <TabsContent value="mine" className="mt-4"><Mine /></TabsContent>
        <TabsContent value="coll" className="mt-4"><Collections /></TabsContent>
        {account?.canManage && <TabsContent value="tpl" className="mt-4"><Templates /></TabsContent>}
        {account?.canManage && <TabsContent value="issued" className="mt-4"><Issued /></TabsContent>}
      </Tabs>
    </div>
  );
}

function Mine() {
  const { locale } = useI18n();
  const pdf = usePdf();
  const q = useQuery({
    queryKey: ["my-certs"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [e, c] = await Promise.all([supabase.rpc("my_certificate_eligibility"), supabase.from("certificates").select("*").eq("user_id", uid).order("issued_at", { ascending: false })]);
      if (e.error) throw e.error; if (c.error) throw c.error;
      return { uid, elig: e.data as { courses: any[]; programs: any[] }, certs: c.data };
    },
  });
  const claim = useMutation({
    mutationFn: async (v: { kind: string; ref: string }) => { const { data, error } = await supabase.rpc("issue_certificate", { _user: q.data!.uid, _kind: v.kind, _ref: v.ref }); if (error) throw error; return data as { duplicate: boolean }; },
    onSuccess: (r) => { toast.success(r.duplicate ? "มีใบรับรองที่ใช้ได้อยู่แล้ว ไม่ออกซ้ำ" : "ออกใบรับรองแล้ว"); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const items = [...q.data!.elig.courses, ...q.data!.elig.programs].filter((x) => !x.issued);
  return (
    <div className="space-y-6">
      <section><h2 className="mb-2 font-semibold">ขอรับได้</h2>
        {!items.length ? <p className="text-sm text-muted-foreground">ยังไม่มีรายการที่ผ่านเกณฑ์และยังไม่ได้ออก (ต้องมีผลเรียนผ่านที่ประกาศอย่างเป็นทางการแล้ว)</p> : (
          <ul className="space-y-2">{items.map((x) => (
            <li key={x.ref} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"><Badge variant="outline">{KIND[x.kind]}</Badge><span className="font-medium">{x.code} {x.title}</span>
              <span className="ml-auto">{x.has_template ? <Button size="sm" onClick={() => claim.mutate({ kind: x.kind, ref: x.ref })} disabled={claim.isPending}>ขอรับ</Button> : <span className="text-xs text-muted-foreground">คณะยังไม่ได้ตั้ง Template</span>}</span></li>
          ))}</ul>
        )}
      </section>
      <section><h2 className="mb-2 font-semibold">ใบรับรองของฉัน</h2>
        {!q.data!.certs.length ? <EmptyState message="ยังไม่มีใบรับรอง" /> : (
          <ul className="space-y-2">{q.data!.certs.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
              <Badge variant="outline">{KIND[c.kind]}</Badge><Badge variant={STATUS[c.status]!.v}>{STATUS[c.status]!.th}</Badge>{c.is_demo && <DemoBadge />}
              <span className="font-medium">{c.title_th}</span><span className="font-mono text-xs text-muted-foreground">{c.serial} · {thaiDate(c.issued_at)}</span>
              <span className="ml-auto flex gap-2"><Button size="sm" variant="outline" onClick={() => pdf.mutate(c.id)} disabled={pdf.isPending}>PDF</Button>
                <Link to="/verify/$code" params={{ code: c.verify_code }} className="text-brand-ink underline">ตรวจสอบ</Link></span>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

function Collections() {
  const { locale } = useI18n();
  const [title, setTitle] = useState("");
  const q = useQuery({
    queryKey: ["collections"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [c, certs] = await Promise.all([
        supabase.from("credential_collections").select("*, collection_items(certificate_id)").order("created_at"),
        supabase.from("certificates").select("id, title_th, serial").eq("user_id", uid).eq("status", "valid"),
      ]);
      if (c.error) throw c.error;
      return { cols: c.data, certs: certs.data ?? [] };
    },
  });
  const m = useMutation({
    mutationFn: async (v: { op: "create" | "toggle" | "add" | "remove" | "delete"; col?: any; cert?: string }) => {
      let r;
      if (v.op === "create") { if (!title.trim()) throw new Error("กรุณาตั้งชื่อ"); r = await supabase.from("credential_collections").insert({ title: title.trim() }); setTitle(""); }
      else if (v.op === "toggle") r = await supabase.from("credential_collections").update({ is_public: !v.col.is_public }).eq("id", v.col.id);
      else if (v.op === "add") r = await supabase.from("collection_items").insert({ collection_id: v.col.id, certificate_id: v.cert! });
      else if (v.op === "remove") r = await supabase.from("collection_items").delete().eq("collection_id", v.col.id).eq("certificate_id", v.cert!);
      else r = await supabase.from("credential_collections").delete().eq("id", v.col.id);
      if (r.error) throw r.error;
    },
    onSuccess: () => q.refetch(), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); m.mutate({ op: "create" }); }}><Input placeholder="ชื่อคอลเลกชัน" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /><Button type="submit">สร้าง</Button></form>
      {!q.data!.cols.length ? <EmptyState message="ยังไม่มีคอลเลกชัน" /> : q.data!.cols.map((col) => {
        const inSet = new Set((col.collection_items as Array<{ certificate_id: string }>).map((i) => i.certificate_id));
        const url = `${window.location.origin}/c/${col.slug}`;
        return (
          <div key={col.id} className="space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><b>{col.title}</b><Badge variant={col.is_public ? "default" : "outline"}>{col.is_public ? "สาธารณะ" : "ส่วนตัว"}</Badge>
              <Button size="sm" variant="outline" onClick={() => m.mutate({ op: "toggle", col })}>{col.is_public ? "ปิดการแชร์" : "เปิดแชร์"}</Button>
              {col.is_public && <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(url); toast.success("คัดลอกลิงก์แล้ว"); }}>คัดลอกลิงก์</Button>}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => m.mutate({ op: "delete", col })}>ลบ</Button></div>
            {col.is_public && <p className="break-all text-xs text-muted-foreground">{url}</p>}
            <ul className="space-y-1">{q.data!.certs.map((c) => (
              <li key={c.id}><label className="flex items-center gap-2"><input type="checkbox" checked={inSet.has(c.id)} onChange={() => m.mutate({ op: inSet.has(c.id) ? "remove" : "add", col, cert: c.id })} />{c.title_th} <span className="font-mono text-xs text-muted-foreground">{c.serial}</span></label></li>
            ))}</ul>
            <p className="text-xs text-muted-foreground">หน้าสาธารณะแสดงเฉพาะชื่อ รายการ หน่วยงาน วันที่ และเลขเอกสาร ไม่แสดงอีเมล</p>
          </div>
        );
      })}
    </div>
  );
}

type Signer = { name: string; position: string; signature_path: string | null };
const blank = { id: "", kind: "course_certificate", faculty_id: "", course_id: "", program_id: "", name: "", title_th: "ประกาศนียบัตร", title_en: "Certificate of Completion", body_th: "ได้ผ่านการเรียนรายวิชา", primary_color: "#1F2937", accent_color: "#D4A017", number_prefix: "RUS", public_name_mode: "full", active: true, logo_path: null as string | null, signers: [] as Signer[] };

function Templates() {
  const { locale } = useI18n();
  const [f, setF] = useState(blank);
  const q = useQuery({
    queryKey: ["cert-templates"],
    queryFn: async () => {
      const [t, fac, c, p] = await Promise.all([
        supabase.from("certificate_templates").select("*").order("updated_at", { ascending: false }),
        supabase.from("faculties").select("id, name_th").order("name_th"),
        supabase.from("courses").select("id, code, title_th, faculty_id").order("code"),
        supabase.from("programs").select("id, code, title_th, faculty_id, kind").order("code"),
      ]);
      if (t.error) throw t.error;
      return { tpls: t.data, fac: fac.data ?? [], courses: c.data ?? [], programs: p.data ?? [] };
    },
  });
  const upload = async (file: File) => {
    if (!f.faculty_id) throw new Error("เลือกคณะก่อน");
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 2 * 1024 * 1024) throw new Error("รองรับ PNG/JPEG ไม่เกิน 2MB");
    const path = `${f.faculty_id}/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
    const { error } = await supabase.storage.from("certificate-assets").upload(path, file, { contentType: file.type });
    if (error) throw error;
    return path;
  };
  const save = useMutation({
    mutationFn: async () => {
      if (!f.faculty_id || !f.name.trim()) throw new Error("กรุณาเลือกคณะและตั้งชื่อ Template");
      const row = { kind: f.kind, faculty_id: f.faculty_id, course_id: f.kind === "course_certificate" ? f.course_id || null : null, program_id: f.kind !== "course_certificate" ? f.program_id || null : null,
        name: f.name.trim(), title_th: f.title_th, title_en: f.title_en, body_th: f.body_th, primary_color: f.primary_color, accent_color: f.accent_color,
        number_prefix: f.number_prefix.toUpperCase(), public_name_mode: f.public_name_mode, active: f.active, logo_path: f.logo_path, signers: f.signers as never };
      const r = f.id ? await supabase.from("certificate_templates").update(row).eq("id", f.id) : await supabase.from("certificate_templates").insert(row);
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast.success("บันทึก Template แล้ว"); setF(blank); q.refetch(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const up = useMutation({
    mutationFn: async (v: { file: File; target: "logo" | number }) => { const p = await upload(v.file); if (v.target === "logo") setF((x) => ({ ...x, logo_path: p })); else setF((x) => ({ ...x, signers: x.signers.map((s, i) => (i === v.target ? { ...s, signature_path: p } : s)) })); },
    onSuccess: () => toast.success("อัปโหลดแล้ว"), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div><Label>ประเภท</Label><select className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><Label>คณะ/หน่วยงาน</Label><select className={sel} value={f.faculty_id} onChange={(e) => setF({ ...f, faculty_id: e.target.value, course_id: "", program_id: "" })}><option value="">—</option>{d.fac.map((x) => <option key={x.id} value={x.id}>{x.name_th}</option>)}</select></div>
        {f.kind === "course_certificate"
          ? <div><Label>รายวิชา (ว่าง = ใช้ทั้งคณะ)</Label><select className={sel} value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}><option value="">ทั้งคณะ</option>{d.courses.filter((c) => c.faculty_id === f.faculty_id).map((c) => <option key={c.id} value={c.id}>{c.code} {c.title_th}</option>)}</select></div>
          : <div><Label>ชุดวิชา (ว่าง = ใช้ทั้งคณะ)</Label><select className={sel} value={f.program_id} onChange={(e) => setF({ ...f, program_id: e.target.value })}><option value="">ทั้งคณะ</option>{d.programs.filter((p) => p.faculty_id === f.faculty_id && (f.kind === "micro_badge") === (p.kind === "micro_module")).map((p) => <option key={p.id} value={p.id}>{p.code} {p.title_th}</option>)}</select></div>}
        <div><Label>ชื่อ Template</Label><Input value={f.name} maxLength={200} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><Label>หัวเรื่อง (ไทย)</Label><Input value={f.title_th} maxLength={200} onChange={(e) => setF({ ...f, title_th: e.target.value })} /></div>
        <div><Label>หัวเรื่อง (อังกฤษ)</Label><Input value={f.title_en} maxLength={200} onChange={(e) => setF({ ...f, title_en: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label>ข้อความ</Label><Input value={f.body_th} maxLength={1000} onChange={(e) => setF({ ...f, body_th: e.target.value })} /></div>
        <div><Label>คำนำหน้าเลขเอกสาร</Label><Input value={f.number_prefix} maxLength={10} onChange={(e) => setF({ ...f, number_prefix: e.target.value.toUpperCase() })} /></div>
        <div><Label>สีหลัก</Label><Input type="color" value={f.primary_color} onChange={(e) => setF({ ...f, primary_color: e.target.value })} /></div>
        <div><Label>สีรอง</Label><Input type="color" value={f.accent_color} onChange={(e) => setF({ ...f, accent_color: e.target.value })} /></div>
        <div><Label>ชื่อบนหน้าตรวจสอบสาธารณะ</Label><select className={sel} value={f.public_name_mode} onChange={(e) => setF({ ...f, public_name_mode: e.target.value })}><option value="full">ชื่อเต็ม</option><option value="initials">อักษรย่อ</option></select></div>
        <div><Label>โลโก้ (PNG/JPEG ≤2MB) {f.logo_path ? "✓" : ""}</Label><Input type="file" accept="image/png,image/jpeg" onChange={(e) => e.target.files?.[0] && up.mutate({ file: e.target.files[0], target: "logo" })} /></div>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />ใช้งาน</label>
        <div className="space-y-2 sm:col-span-3"><Label>ผู้ลงนาม (สูงสุด 3) — ภาพลายเซ็นเป็นภาพเท่านั้น ไม่ใช่ลายเซ็นดิจิทัล</Label>
          {f.signers.map((s, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-4">
              <Input placeholder="ชื่อ" value={s.name} onChange={(e) => setF({ ...f, signers: f.signers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <Input placeholder="ตำแหน่ง" value={s.position} onChange={(e) => setF({ ...f, signers: f.signers.map((x, j) => (j === i ? { ...x, position: e.target.value } : x)) })} />
              <Input type="file" accept="image/png,image/jpeg" aria-label="ภาพลายเซ็น" onChange={(e) => e.target.files?.[0] && up.mutate({ file: e.target.files[0], target: i })} />
              <Button type="button" variant="ghost" onClick={() => setF({ ...f, signers: f.signers.filter((_, j) => j !== i) })}>ลบ{s.signature_path ? " (มีภาพ)" : ""}</Button>
            </div>
          ))}
          {f.signers.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setF({ ...f, signers: [...f.signers, { name: "", position: "", signature_path: null }] })}>+ ผู้ลงนาม</Button>}
        </div>
        <div className="flex gap-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>{f.id ? "บันทึกการแก้ไข" : "สร้าง Template"}</Button>{f.id && <Button type="button" variant="ghost" onClick={() => setF(blank)}>ยกเลิก</Button>}</div>
      </form>
      {!d.tpls.length ? <EmptyState message="ยังไม่มี Template" /> : (
        <ul className="divide-y rounded-lg border">{d.tpls.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="inline-block h-4 w-4 rounded" style={{ background: t.primary_color }} /><b>{t.name}</b><Badge variant="outline">{KIND[t.kind]}</Badge>
            <span className="text-xs text-muted-foreground">{d.fac.find((x) => x.id === t.faculty_id)?.name_th} · {t.course_id ? d.courses.find((c) => c.id === t.course_id)?.code : t.program_id ? d.programs.find((p) => p.id === t.program_id)?.code : "ทั้งคณะ"} · {t.number_prefix}</span>
            {!t.active && <Badge variant="secondary">ปิดใช้</Badge>}{t.is_demo && <DemoBadge />}
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setF({ ...blank, ...t, course_id: t.course_id ?? "", program_id: t.program_id ?? "", signers: (t.signers as unknown as Signer[]) ?? [] })}>แก้ไข</Button>
          </li>
        ))}</ul>
      )}
      <p className="text-xs text-muted-foreground">การแก้ Template ไม่เปลี่ยนใบที่ออกแล้ว (ใบรับรองเก็บ snapshot ณ วันที่ออก) หากต้องการให้มีผลกับใบเดิม ให้ “ออกใหม่” ในแท็บที่ออกแล้ว</p>
    </div>
  );
}

function Issued() {
  const { locale } = useI18n();
  const pdf = usePdf();
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["issued-certs", search],
    queryFn: async () => {
      let qb = supabase.from("certificates").select("*").order("issued_at", { ascending: false }).limit(100);
      if (search.trim()) qb = qb.or(`serial.ilike.%${search.trim().replace(/[%,()]/g, "")}%,recipient_name.ilike.%${search.trim().replace(/[%,()]/g, "")}%`);
      const { data, error } = await qb; if (error) throw error; return data;
    },
  });
  const act = useMutation({
    mutationFn: async (v: { op: "revoke" | "reissue"; id: string }) => {
      const reason = prompt(v.op === "revoke" ? "เหตุผลการเพิกถอน (อย่างน้อย 5 ตัวอักษร)" : "เหตุผลการออกใหม่ (ฉบับเดิมจะถูกยกเลิก)");
      if (reason === null) return;
      const r = v.op === "revoke" ? await supabase.rpc("revoke_certificate", { _id: v.id, _reason: reason }) : await supabase.rpc("reissue_certificate", { _id: v.id, _reason: reason });
      if (r.error) throw r.error;
      toast.success(v.op === "revoke" ? "เพิกถอนแล้ว" : "ออกฉบับใหม่แล้ว ฉบับเดิมเป็น superseded");
    },
    onSuccess: () => q.refetch(), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-3">
      <Input placeholder="ค้นหาเลขเอกสารหรือชื่อผู้รับ" value={search} onChange={(e) => setSearch(e.target.value)} />
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState message="ยังไม่มีใบรับรองในคณะที่ดูแล" /> : (
        <ul className="divide-y rounded-lg border">{q.data!.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="font-mono text-xs">{c.serial}</span><Badge variant={STATUS[c.status]!.v}>{STATUS[c.status]!.th}</Badge>{c.is_demo && <DemoBadge />}
            <span>{c.recipient_name}</span><span className="text-muted-foreground">{c.title_th}</span>
            {c.status_reason && <span className="text-xs text-muted-foreground">เหตุผล: {c.status_reason}</span>}
            <span className="ml-auto flex gap-1">
              <Button size="sm" variant="outline" onClick={() => pdf.mutate(c.id)}>PDF</Button>
              {c.status === "valid" && <><Button size="sm" variant="ghost" onClick={() => act.mutate({ op: "reissue", id: c.id })}>ออกใหม่</Button><Button size="sm" variant="ghost" onClick={() => act.mutate({ op: "revoke", id: c.id })}>เพิกถอน</Button></>}
            </span>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
