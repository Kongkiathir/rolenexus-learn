import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Bell } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { STATUS_LABEL, type RequestStatus } from "@/lib/request-rules";

export function StatusBadge({ status }: { status: RequestStatus }) {
  const { locale } = useI18n();
  const tone =
    status === "approved" ? "bg-success text-success-foreground hover:bg-success"
    : status === "rejected" ? "bg-destructive text-destructive-foreground hover:bg-destructive"
    : status === "returned" ? "bg-warning text-warning-foreground hover:bg-warning"
    : status === "draft" ? "bg-muted text-muted-foreground hover:bg-muted"
    : "bg-info text-info-foreground hover:bg-info";
  return <Badge className={tone}>{STATUS_LABEL[status][locale]}</Badge>;
}

/** In-app notifications (email/LINE delivery waits for those integrations). */
export function NotificationBell() {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => {
      const { data, error } = await supabase.from("notifications").select("id, request_id, message_th, message_en, read_at, created_at").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data;
    },
    refetchInterval: 60_000,
  });
  const markAll = useMutation({
    mutationFn: async () => {
      const ids = (q.data ?? []).filter((n) => !n.read_at).map((n) => n.id);
      if (ids.length) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unread = (q.data ?? []).filter((n) => !n.read_at).length;
  return (
    <div className="relative">
      <Button variant="ghost" size="icon" aria-label={th ? "การแจ้งเตือน" : "Notifications"} onClick={() => setOpen((o) => !o)}>
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 rounded-full bg-destructive px-1 text-[10px] leading-4 text-destructive-foreground">{unread}</span>}
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-lg border bg-popover p-2 shadow-lg">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-sm font-semibold">{th ? "การแจ้งเตือน" : "Notifications"}</span>
            {unread > 0 && <button className="text-xs text-brand-ink" onClick={() => markAll.mutate()}>{th ? "อ่านทั้งหมด" : "Mark all read"}</button>}
          </div>
          {(q.data ?? []).length === 0 ? <p className="px-2 py-4 text-center text-sm text-muted-foreground">{th ? "ไม่มีการแจ้งเตือน" : "Nothing yet"}</p> : (
            <ul className="max-h-80 overflow-y-auto">
              {q.data!.map((n) => (
                <li key={n.id}>
                  {n.request_id ? (
                    <Link to="/requests/$requestId" params={{ requestId: n.request_id }} onClick={() => setOpen(false)} className={`block rounded px-2 py-2 text-sm hover:bg-muted ${n.read_at ? "text-muted-foreground" : "font-medium"}`}>
                      {th ? n.message_th : n.message_en}
                    </Link>
                  ) : <p className="px-2 py-2 text-sm">{th ? n.message_th : n.message_en}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
