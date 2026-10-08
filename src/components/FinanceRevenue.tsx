import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, fmtTHB } from "@/lib/commerce-rules";

type Report = {
  series: Array<{ period: string; revenue: number; vat: number; refunds: number }>;
  by_faculty: Array<{ faculty_id: string; name_th: string; name_en: string; revenue: number; faculty_share: number; central_share: number; refunds: number }>;
  by_course: Array<{ course_id: string; code: string; title_th: string; title_en: string; revenue: number; refunds: number }>;
  by_channel: Array<{ channel: string; revenue: number }>;
  totals: { revenue: number; faculty_share: number; central_share: number; vat: number; refunds: number; fees: number | null; collected: number | null };
  unpaid_excluded: { count: number; amount: number } | null;
  suspense: { count: number; amount: number } | null;
};

const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

export function FinanceRevenue({ faculties }: { faculties: Array<{ id: string; name_th: string; name_en: string }> }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const today = bkkToday();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [grain, setGrain] = useState<"day" | "month" | "year">("day");
  const [faculty, setFaculty] = useState("");
  const [demo, setDemo] = useState(false);

  const q = useQuery({
    queryKey: ["revenue", from, to, grain, faculty, demo],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("revenue_report", { _from: from, _to: to, _grain: grain, _faculty: faculty || (null as unknown as string), _include_demo: demo });
      if (error) throw error;
      return data as unknown as Report;
    },
  });
  const r = q.data;
  const Stat = ({ label, v }: { label: string; v: number | null | undefined }) =>
    v === null || v === undefined ? null : <div className="rounded-lg border bg-card p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-lg font-bold">{fmtTHB(v, locale)}</div></div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="rf">{th ? "ตั้งแต่" : "From"}</Label><Input id="rf" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><Label htmlFor="rt">{th ? "ถึง" : "To"}</Label><Input id="rt" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div><Label htmlFor="rg">{th ? "รายงานราย" : "Group by"}</Label>
          <select id="rg" className="h-10 rounded-md border bg-background px-2" value={grain} onChange={(e) => setGrain(e.target.value as typeof grain)}>
            <option value="day">{th ? "วัน" : "Day"}</option><option value="month">{th ? "เดือน" : "Month"}</option><option value="year">{th ? "ปี" : "Year"}</option>
          </select></div>
        <div><Label htmlFor="rfa">{th ? "คณะ" : "Faculty"}</Label>
          <select id="rfa" className="h-10 rounded-md border bg-background px-2" value={faculty} onChange={(e) => setFaculty(e.target.value)}>
            <option value="">{th ? "ทั้งหมดที่มีสิทธิ์" : "All permitted"}</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{th ? f.name_th : f.name_en}</option>)}
          </select></div>
        <div className="flex items-center gap-2 pb-2"><Switch id="rd" checked={demo} onCheckedChange={setDemo} /><Label htmlFor="rd">{th ? "รวมข้อมูล DEMO" : "Include DEMO"}</Label></div>
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : r && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={th ? "รายรับสุทธิ (ไม่รวม VAT, หักคืนเงินแล้ว)" : "Net revenue (ex VAT, after refunds)"} v={r.totals.revenue} />
            <Stat label={th ? "ส่วนของคณะ" : "Faculty share"} v={r.totals.faculty_share} />
            <Stat label={th ? "ส่วนกลาง" : "Central share"} v={r.totals.central_share} />
            <Stat label="VAT" v={r.totals.vat} />
            <Stat label={th ? "คืนเงิน" : "Refunds"} v={r.totals.refunds} />
            <Stat label={th ? "เงินรับจาก Gateway" : "Collected"} v={r.totals.collected} />
            <Stat label={th ? "ค่าธรรมเนียม Gateway" : "Gateway fees"} v={r.totals.fees} />
          </div>
          {r.unpaid_excluded && (
            <p className="text-xs text-muted-foreground">{th
              ? `คำสั่งซื้อที่ยังไม่ชำระ ${r.unpaid_excluded.count} รายการ (${fmtTHB(r.unpaid_excluded.amount, locale)}) ไม่นับเป็นรายรับ`
              : `${r.unpaid_excluded.count} unpaid orders (${fmtTHB(r.unpaid_excluded.amount, locale)}) are not counted as revenue`}
              {r.suspense && r.suspense.count > 0 && (th ? ` · เงินรอตรวจสอบ (suspense) ${r.suspense.count} รายการ ${fmtTHB(r.suspense.amount, locale)}` : ` · ${r.suspense.count} suspense payments ${fmtTHB(r.suspense.amount, locale)}`)}</p>
          )}
          {r.series.length === 0 ? <EmptyState message={th ? "ยังไม่มีรายรับที่ยืนยันแล้วในช่วงนี้" : "No confirmed revenue in this range"} /> : (
            <div className="h-64 rounded-lg border bg-card p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.series}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" fontSize={11} /><YAxis fontSize={11} />
                  <Tooltip formatter={(v: number) => fmtTHB(v, locale)} />
                  <Bar dataKey="revenue" name={th ? "รายรับ" : "Revenue"} fill="var(--color-primary)" />
                  <Bar dataKey="refunds" name={th ? "คืนเงิน" : "Refunds"} fill="var(--color-destructive)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-3">
            <Table title={th ? "แยกตามคณะ" : "By faculty"} rows={r.by_faculty.map((x) => [th ? x.name_th : x.name_en, fmtTHB(x.revenue, locale), `${th ? "คณะ" : "Fac"} ${fmtTHB(x.faculty_share, locale)} / ${th ? "กลาง" : "Ctr"} ${fmtTHB(x.central_share, locale)}`])} empty={th ? "ไม่มีข้อมูล" : "No data"} />
            <Table title={th ? "แยกตามรายวิชา" : "By course"} rows={r.by_course.map((x) => [`${x.code} ${th ? x.title_th : x.title_en}`, fmtTHB(x.revenue, locale), x.refunds > 0 ? `${th ? "คืน" : "Ref"} ${fmtTHB(x.refunds, locale)}` : ""])} empty={th ? "ไม่มีข้อมูล" : "No data"} />
            <Table title={th ? "แยกตามช่องทาง" : "By channel"} rows={r.by_channel.map((x) => [CHANNEL_LABEL[x.channel]?.[locale] ?? x.channel, fmtTHB(x.revenue, locale), ""])} empty={th ? "ไม่มีข้อมูล" : "No data"} />
          </div>
        </>
      )}
    </div>
  );
}

function Table({ title, rows, empty }: { title: string; rows: string[][]; empty: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : (
        <ul className="space-y-1 text-sm">{rows.map((r, i) => (
          <li key={i} className="border-b pb-1"><div className="flex justify-between gap-2"><span className="truncate">{r[0]}</span><span className="font-medium">{r[1]}</span></div>{r[2] && <div className="text-xs text-muted-foreground">{r[2]}</div>}</li>
        ))}</ul>
      )}
    </div>
  );
}
