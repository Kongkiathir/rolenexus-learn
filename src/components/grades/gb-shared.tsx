import { Badge } from "@/components/ui/badge";

export const selectCls = "h-9 rounded-md border border-input bg-background px-2 text-sm";

export const GB_STATUS: Record<string, { th: string; en: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  draft: { th: "ร่างผลการเรียน", en: "Draft grades", variant: "outline" },
  submitted: { th: "ส่งรับรองแล้ว", en: "Submitted for certification", variant: "secondary" },
  returned: { th: "ถูกส่งกลับแก้ไข", en: "Returned", variant: "destructive" },
  certified: { th: "รับรองแล้ว", en: "Certified", variant: "secondary" },
  published: { th: "ประกาศผลแล้ว", en: "Published", variant: "default" },
};

export function GbStatusBadge({ status, th }: { status: string; th: boolean }) {
  const s = GB_STATUS[status] ?? GB_STATUS["draft"]!;
  return <Badge variant={s.variant}>{th ? s.th : s.en}</Badge>;
}

export const APPEAL_STATUS: Record<string, { th: string; en: string }> = {
  submitted: { th: "ยื่นแล้ว", en: "Submitted" },
  under_review: { th: "กำลังพิจารณา", en: "Under review" },
  upheld: { th: "รับคำอุทธรณ์", en: "Upheld" },
  rejected: { th: "ไม่รับคำอุทธรณ์", en: "Rejected" },
  comment: { th: "ความเห็น", en: "Comment" },
};

export const JOB_STATUS: Record<string, { th: string; en: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  running: { th: "กำลังทำงาน", en: "Running", variant: "outline" },
  succeeded: { th: "สำเร็จ", en: "Succeeded", variant: "default" },
  partial: { th: "สำเร็จบางส่วน", en: "Partial", variant: "secondary" },
  failed: { th: "ล้มเหลว", en: "Failed", variant: "destructive" },
};

export const ISSUE_TEXT: Record<string, { th: string; en: string }> = {
  missing_email: { th: "ไม่มีอีเมล", en: "Missing email" },
  unknown_column: { th: "คอลัมน์ไม่ตรงกับองค์ประกอบ (ข้าม)", en: "Unknown column (ignored)" },
  unknown_user: { th: "ไม่พบผู้ใช้", en: "Unknown user" },
  unknown_component: { th: "ไม่พบองค์ประกอบ", en: "Unknown component" },
  not_enrolled: { th: "ไม่ได้ลงทะเบียนที่ต้องมีผลเรียน", en: "Not a graded enrollment" },
  invalid_number: { th: "ไม่ใช่ตัวเลข", en: "Not a number" },
  out_of_range: { th: "เกินช่วงคะแนน", en: "Out of range" },
  duplicate: { th: "ซ้ำ", en: "Duplicate" },
  no_header: { th: "ไม่พบหัวคอลัมน์ email", en: "Missing 'email' header" },
};

export function WorkflowSteps({ status, th }: { status: string; th: boolean }) {
  const order = ["draft", "submitted", "certified", "published"];
  const idx = status === "returned" ? 0 : order.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {order.map((s, i) => (
        <li key={s} className={`rounded-full border px-3 py-1 ${i <= idx ? "border-primary bg-primary/10 text-brand-ink" : "text-muted-foreground"}`}>
          {i + 1}. {th ? GB_STATUS[s]!.th : GB_STATUS[s]!.en}
          {s === "draft" && status === "returned" ? (th ? " (ส่งกลับ)" : " (returned)") : ""}
        </li>
      ))}
    </ol>
  );
}
