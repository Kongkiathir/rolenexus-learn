import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";

type Ch = { in_app: boolean; email: boolean; web_push: boolean };
type Prefs = Record<"announcement" | "forum" | "grades" | "report", Ch>;
const DEF: Prefs = {
  announcement: { in_app: true, email: true, web_push: false }, forum: { in_app: true, email: false, web_push: false },
  grades: { in_app: true, email: true, web_push: false }, report: { in_app: true, email: false, web_push: false },
};
const CAT = { announcement: ["ประกาศ", "Announcements"], forum: ["ถาม-ตอบ", "Q&A"], grades: ["ผลการเรียน", "Grades"], report: ["รายงาน", "Reports"] } as const;

export function NotificationPrefs() {
  const { locale } = useI18n();
  const th = locale === "th";
  const [p, setP] = useState<Prefs>(DEF);
  const [qs, setQs] = useState(""); const [qe, setQe] = useState("");
  const q = useQuery({
    queryKey: ["notif-prefs"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const { data, error } = await supabase.from("notification_preferences").select("*").eq("user_id", uid).maybeSingle();
      if (error) throw error;
      return { uid, data };
    },
  });
  useEffect(() => {
    if (!q.data?.data) return;
    setP({ ...DEF, ...(q.data.data.channels as unknown as Partial<Prefs>) });
    setQs(q.data.data.quiet_start?.slice(0, 5) ?? ""); setQe(q.data.data.quiet_end?.slice(0, 5) ?? "");
  }, [q.data]);
  const save = useMutation({
    mutationFn: async () => {
      if (!!qs !== !!qe) throw new Error(th ? "กรุณากำหนดทั้งเวลาเริ่มและสิ้นสุด หรือเว้นว่างทั้งคู่" : "Set both quiet-hour times or neither");
      const { error } = await supabase.from("notification_preferences").upsert({ user_id: q.data!.uid, channels: p as never, quiet_start: qs || null, quiet_end: qe || null, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => toast.success(th ? "บันทึกแล้ว" : "Saved"), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">{th ? "การแจ้งเตือน" : "Notifications"}</h2>
      <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th></th><th>{th ? "ในระบบ" : "In-app"}</th><th>Email</th><th>Web Push</th></tr></thead>
        <tbody>{(Object.keys(CAT) as Array<keyof Prefs>).map((k) => (
          <tr key={k} className="border-t"><td className="py-2">{CAT[k][th ? 0 : 1]}</td>
            {(["in_app", "email", "web_push"] as const).map((c) => (
              <td key={c}><input type="checkbox" aria-label={`${k} ${c}`} checked={p[k][c]} onChange={(e) => setP({ ...p, [k]: { ...p[k], [c]: e.target.checked } })} /></td>
            ))}</tr>
        ))}</tbody></table>
      <p className="text-xs text-muted-foreground">{th ? "สถานะช่องทาง: ในระบบ = ใช้งานได้ · Email และ Web Push = ยังไม่เชื่อมผู้ให้บริการ (ระบบบันทึกว่าไม่ได้ส่ง ไม่แสดงว่าส่งแล้ว)" : "In-app works; Email and Web Push are not connected yet and are recorded as not sent."}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>{th ? "ช่วงงดแจ้งเตือน เริ่ม (เวลาไทย)" : "Quiet hours start (Bangkok)"}</Label><Input type="time" value={qs} onChange={(e) => setQs(e.target.value)} /></div>
        <div><Label>{th ? "สิ้นสุด" : "End"}</Label><Input type="time" value={qe} onChange={(e) => setQe(e.target.value)} /></div>
      </div>
      <p className="text-xs text-muted-foreground">{th ? "ช่วงงดแจ้งเตือนเลื่อนเฉพาะ Email/Web Push ไปหลังสิ้นสุดช่วง ข้อความในระบบยังแสดงตามปกติ" : "Quiet hours delay email/push only."}</p>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{th ? "บันทึก" : "Save"}</Button>
    </section>
  );
}
