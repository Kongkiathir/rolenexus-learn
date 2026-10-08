import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CloudOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { getActiveUser, setActiveUser } from "@/lib/offline/store";
import { syncQueue, useOnline, useQueueStatus } from "@/lib/offline/sync";
import { useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

const REASON: Record<string, string> = {
  invalid_time: "เกิน 7 วัน ระบบไม่รับย้อนหลัง",
  not_authorized: "ไม่มีสิทธิ์เข้าบทเรียนนี้แล้ว",
  lesson_locked: "บทเรียนถูกล็อก",
  observer: "Observer ไม่บันทึกความก้าวหน้า",
};

export function SyncStatus() {
  const { locale } = useI18n();
  const th = locale === "th";
  const online = useOnline();
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id ?? (navigator.onLine ? null : getActiveUser());
      setUid(id);
      if (data.session?.user.id) setActiveUser(data.session.user.id);
    });
  }, []);
  // auto-sync when the app opens and every time the connection comes back
  useEffect(() => {
    if (!uid) return;
    const go = () => void syncQueue(uid);
    if (navigator.onLine) go();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [uid]);
  const s = useQueueStatus(uid);
  const [busy, setBusy] = useState(false);
  if (!uid) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="relative inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-muted" aria-label={th ? "สถานะการซิงก์" : "Sync status"}>
          {online ? <RefreshCw className="h-4 w-4" /> : <CloudOff className="h-4 w-4 text-destructive" />}
          {!online && <span className="hidden sm:inline">{th ? "ออฟไลน์" : "Offline"}</span>}
          {s.pending + s.rejected > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground">{s.pending + s.rejected}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 text-sm">
        <p className="font-semibold">{online ? (th ? "ออนไลน์" : "Online") : (th ? "ออฟไลน์ — ความก้าวหน้าเก็บไว้ในเครื่องก่อน" : "Offline — progress saved on device")}</p>
        <p>{th ? "รอส่ง" : "Pending"}: <b>{s.pending}</b> {th ? "รายการ" : "events"}</p>
        {s.rejected > 0 && (
          <div>
            <p>{th ? "ส่งไม่ได้" : "Not accepted"}: <b>{s.rejected}</b></p>
            <ul className="ml-4 list-disc text-xs text-muted-foreground">{Object.entries(s.reasons).map(([k, n]) => <li key={k}>{REASON[k] ?? k}: {n}</li>)}</ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{th ? "ซิงก์ล่าสุด" : "Last sync"}: {s.lastSync ? fmtBangkok(s.lastSync, locale) : (th ? "ยังไม่เคย" : "never")}</p>
        <p className="text-xs text-muted-foreground">{th ? "เวลาที่เรียนขณะออฟไลน์ไม่นับเป็นเวลาเรียนจริง (นับเฉพาะตอนออนไลน์)" : "Offline time is not counted as active time."}</p>
        <div className="flex gap-2">
          <Button size="sm" disabled={!online || busy} onClick={async () => { setBusy(true); await syncQueue(uid); setBusy(false); }}>{th ? "ซิงก์ตอนนี้" : "Sync now"}</Button>
          <Button size="sm" variant="outline" asChild><Link to="/offline" search={{ lesson: undefined }}>{th ? "บทเรียนออฟไลน์" : "Offline lessons"}</Link></Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
