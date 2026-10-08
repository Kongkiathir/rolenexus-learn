import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Ban, RefreshCw } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { thaiDate } from "@/lib/certificate-pdf";

export const Route = createFileRoute("/verify/$code")({
  head: () => ({
    meta: [
      { title: "ตรวจสอบใบรับรอง — RUS-EdX มทร.สุวรรณภูมิ" },
      { name: "description", content: "ตรวจสอบความถูกต้องและสถานะของใบรับรอง/Badge ที่ออกโดยมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ" },
      { property: "og:title", content: "ตรวจสอบใบรับรอง RUS-EdX" },
      { property: "og:description", content: "สถานะ valid / revoked / superseded" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: VerifyPage,
});

const KIND: Record<string, string> = { course_certificate: "ใบรับรองรายวิชา (Course Certificate)", program_certificate: "ใบรับรองชุดวิชา (Program Certificate)", micro_badge: "Micro Module Badge" };

function VerifyPage() {
  const { code } = Route.useParams();
  const q = useQuery({
    queryKey: ["verify", code],
    queryFn: async () => { const { data, error } = await supabase.rpc("verify_certificate", { _code: code }); if (error) throw error; return data as any; },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <div className="mx-auto max-w-2xl p-6"><ErrorState message="ไม่สามารถตรวจสอบได้ในขณะนี้" onRetry={() => q.refetch()} /></div>;
  const d = q.data;
  if (!d?.found) return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><Ban className="mx-auto h-12 w-12 text-destructive" /><h1 className="mt-4 text-2xl font-bold">ไม่พบใบรับรองนี้</h1><p className="mt-2 text-muted-foreground">รหัสตรวจสอบไม่ถูกต้อง หรือไม่ได้ออกโดยระบบ RUS-EdX</p></div>;
  const st = { valid: { icon: BadgeCheck, label: "ถูกต้อง (VALID)", cls: "border-primary bg-primary/5 text-brand-ink" }, revoked: { icon: Ban, label: "ถูกเพิกถอน (REVOKED)", cls: "border-destructive bg-destructive/5 text-destructive" }, superseded: { icon: RefreshCw, label: "ถูกแทนที่ด้วยฉบับใหม่ (SUPERSEDED)", cls: "border-accent bg-accent/10" } }[d.status as "valid" | "revoked" | "superseded"];
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <div className={`flex items-center gap-3 rounded-xl border-2 p-4 ${st.cls}`}><st.icon className="h-8 w-8" /><div><p className="text-xl font-bold">{st.label}</p>{d.status_changed_at && <p className="text-sm">เมื่อ {thaiDate(d.status_changed_at)}</p>}</div></div>
      {d.is_demo && <p className="rounded-md bg-destructive/10 p-2 text-sm font-semibold text-destructive">DEMO — ข้อมูลทดสอบ ไม่ใช่เอกสารจริง</p>}
      {d.superseded_by_code && <p className="text-sm">ฉบับปัจจุบัน: <Link to="/verify/$code" params={{ code: d.superseded_by_code }} className="text-brand-ink underline">ดูฉบับใหม่</Link></p>}
      <dl className="grid grid-cols-[140px_1fr] gap-y-2 rounded-xl border bg-card p-5 text-sm">
        <dt className="text-muted-foreground">ประเภท</dt><dd>{KIND[d.kind]}</dd>
        <dt className="text-muted-foreground">ผู้ได้รับ</dt><dd className="font-semibold">{d.recipient}</dd>
        <dt className="text-muted-foreground">รายการ</dt><dd>{d.title_th}{d.title_en && d.title_en !== d.title_th ? ` (${d.title_en})` : ""}</dd>
        <dt className="text-muted-foreground">หน่วยงาน</dt><dd>{d.faculty}</dd>
        {d.term && <><dt className="text-muted-foreground">ภาคการศึกษา</dt><dd>{d.term}</dd></>}
        <dt className="text-muted-foreground">วันที่ออก</dt><dd>{thaiDate(d.issued_at)}</dd>
        <dt className="text-muted-foreground">เลขที่เอกสาร</dt><dd className="font-mono">{d.serial}</dd>
        <dt className="text-muted-foreground">ผู้ลงนาม</dt><dd>{(d.signers as Array<{ name: string; position: string }>).map((s) => `${s.name} (${s.position})`).join(", ") || "—"}</dd>
        <dt className="text-muted-foreground">ลายเซ็นดิจิทัล</dt><dd>ยังไม่รองรับลายเซ็นดิจิทัลเชิงรหัส — ภาพลายเซ็นบนเอกสารเป็นเพียงภาพ ให้ยึดสถานะในหน้านี้เป็นหลัก</dd>
      </dl>
      <p className="text-xs text-muted-foreground">หน้านี้แสดงเฉพาะข้อมูลที่จำเป็นต่อการตรวจสอบ ไม่แสดงอีเมลหรือข้อมูลติดต่อของผู้ได้รับ · มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ</p>
    </div>
  );
}
