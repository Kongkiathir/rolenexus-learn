import { createFileRoute, Outlet, redirect, useRouterState, Link } from "@tanstack/react-router";
import { CloudOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isOnlineOnly } from "@/lib/offline/sync-rules";
import { useOnline } from "@/lib/offline/sync";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      // offline: the server can't be asked; only device-saved lessons are available
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw redirect({ to: "/offline", search: { lesson: undefined } });
      return { user: data.session.user };
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: Gate,
});

/** Payment, exams, permission changes and certificate issuance need a live connection. */
function Gate() {
  const online = useOnline();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (!online && isOnlineOnly(path)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <CloudOff className="mx-auto h-10 w-10 text-destructive" />
        <h1 className="mt-3 text-xl font-bold">ต้องเชื่อมต่ออินเทอร์เน็ต</h1>
        <p className="mt-2 text-sm text-muted-foreground">การชำระเงิน การทำข้อสอบ/ส่งงาน การเปลี่ยนสิทธิ์ และการออกใบรับรอง ทำได้เฉพาะเมื่อออนไลน์</p>
        <Link to="/offline" search={{ lesson: undefined }} className="mt-4 inline-block text-brand-ink underline">ไปที่บทเรียนออฟไลน์</Link>
      </div>
    );
  }
  return <Outlet />;
}
