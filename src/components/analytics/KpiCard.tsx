import { fmtBangkok } from "@/lib/run-rules";
import type { Locale } from "@/lib/i18n";

export interface Kpi { value: number | null; numerator: number | null; denominator: number | null; formula: string; period: string; computed_at: string }

export function KpiCard({ label, kpi, unit, locale }: { label: string; kpi?: Kpi | null; unit?: string; locale: Locale }) {
  const th = locale === "th";
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-3xl font-bold text-brand-ink">
        {kpi?.value == null ? <span className="text-base font-normal text-muted-foreground">{th ? "ข้อมูลไม่เพียงพอ" : "Insufficient data"}</span> : <>{kpi.value}{unit}</>}
      </div>
      {kpi && (
        <dl className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          <div><dt className="inline font-medium">{th ? "สูตร" : "Formula"}: </dt><dd className="inline">{kpi.formula}</dd></div>
          {(kpi.numerator != null || kpi.denominator != null) && <div><dt className="inline font-medium">{th ? "ตัวตั้ง/ตัวหาร" : "Num/den"}: </dt><dd className="inline">{kpi.numerator ?? "–"} / {kpi.denominator ?? "–"}</dd></div>}
          <div><dt className="inline font-medium">{th ? "ช่วงเวลา" : "Period"}: </dt><dd className="inline">{kpi.period}</dd></div>
          <div><dt className="inline font-medium">{th ? "ปรับปรุงเมื่อ" : "Updated"}: </dt><dd className="inline">{fmtBangkok(kpi.computed_at, locale)} ({th ? "คำนวณสดทุกครั้งที่เปิด" : "computed live"})</dd></div>
        </dl>
      )}
    </div>
  );
}
