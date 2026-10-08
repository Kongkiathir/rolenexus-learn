import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

type Msg = { id: string; room_id: string; sender_id: string; body: string; created_at: string };

export function Chat({ courseId, canPost, canTeach, uid }: { courseId: string; canPost: boolean; canTeach: boolean; uid: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [room, setRoom] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const rooms = useQuery({
    queryKey: ["chat-rooms", courseId],
    queryFn: async () => {
      const [r, staff] = await Promise.all([
        supabase.from("chat_rooms").select("id, name, kind").eq("course_id", courseId).order("created_at"),
        supabase.from("user_roles").select("user_id, role").eq("course_id", courseId).in("role", ["instructor"]),
      ]);
      if (r.error) throw r.error;
      return { rooms: r.data, staff: (staff.data ?? []).filter((s) => s.user_id !== uid) };
    },
  });
  const create = useMutation({
    mutationFn: async () => { if (!newName.trim()) throw new Error(th ? "ตั้งชื่อห้อง" : "Name required"); const { data, error } = await supabase.rpc("chat_create_room", { _course: courseId, _name: newName, _members: [] }); if (error) throw error; return data as string; },
    onSuccess: (id) => { setNewName(""); rooms.refetch(); setRoom(id); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const direct = useMutation({
    mutationFn: async (other: string) => { const { data, error } = await supabase.rpc("chat_open_direct", { _course: courseId, _other: other }); if (error) throw error; return data as string; },
    onSuccess: (id) => { rooms.refetch(); setRoom(id); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (rooms.isLoading) return <LoadingState />;
  if (rooms.error) return <ErrorState message={friendlyError(rooms.error, locale)} onRetry={() => rooms.refetch()} />;
  return (
    <div className="grid gap-4 md:grid-cols-[240px_1fr]">
      <aside className="space-y-3">
        <ul className="space-y-1">{rooms.data!.rooms.map((r) => (
          <li key={r.id}><button className={`w-full rounded-md px-3 py-2 text-left text-sm ${room === r.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => setRoom(r.id)}>{r.kind === "direct" ? (th ? "ข้อความส่วนตัว" : "Direct") : r.name}</button></li>
        ))}</ul>
        {!rooms.data!.rooms.length && <p className="text-sm text-muted-foreground">{th ? "คุณยังไม่ได้อยู่ในห้องสนทนาใด" : "No rooms"}</p>}
        {canTeach && (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <Input placeholder={th ? "ห้องใหม่" : "New room"} value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} /><Button type="submit" size="sm">+</Button>
          </form>
        )}
        {canPost && !canTeach && rooms.data!.staff.length > 0 && (
          <div className="space-y-1"><p className="text-xs text-muted-foreground">{th ? "ส่งข้อความถึงผู้สอน" : "Message an instructor"}</p>
            {rooms.data!.staff.map((s) => <Button key={s.user_id} size="sm" variant="outline" className="w-full" onClick={() => direct.mutate(s.user_id)}>{th ? "ผู้สอน" : "Instructor"} {s.user_id.slice(0, 4)}</Button>)}</div>
        )}
      </aside>
      {room ? <Room key={room} roomId={room} courseId={courseId} canTeach={canTeach} uid={uid} /> : <EmptyState message={th ? "เลือกห้องสนทนา" : "Pick a room"} />}
    </div>
  );
}

function Room({ roomId, courseId, canTeach, uid }: { roomId: string; courseId: string; canTeach: boolean; uid: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const people = useQuery({
    queryKey: ["chat-people", roomId],
    queryFn: async () => { const { data, error } = await supabase.rpc("chat_room_people", { _room: roomId }); if (error) throw error; return data; },
  });
  const load = useQuery({
    queryKey: ["chat-msgs", roomId],
    queryFn: async () => { const { data, error } = await supabase.from("chat_messages").select("id, room_id, sender_id, body, created_at").eq("room_id", roomId).is("deleted_at", null).order("created_at", { ascending: false }).limit(200); if (error) throw error; return data.reverse(); },
  });
  useEffect(() => { if (load.data) setMsgs(load.data); }, [load.data]);
  useEffect(() => {
    // realtime delivery is filtered by the same row-level membership check as reads
    const ch = supabase.channel(`room-${roomId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `room_id=eq.${roomId}` }, (p) => {
        const m = p.new as Msg;
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [roomId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = useMutation({
    mutationFn: async () => {
      const body = text.trim();
      if (!body) return;
      const { data, error } = await supabase.from("chat_messages").insert({ room_id: roomId, body }).select("id, room_id, sender_id, body, created_at").single();
      if (error) throw error;
      setMsgs((cur) => (cur.some((x) => x.id === data.id) ? cur : [...cur, data]));
    },
    onSuccess: () => setText(""),
    onError: (e) => toast.error(friendlyError(e, locale) || (th ? "คุณไม่ได้เป็นสมาชิกห้องนี้แล้ว" : "Not a member")),
  });
  const member = useMutation({
    mutationFn: async (v: { user?: string; add: boolean }) => {
      let target = v.user;
      if (!target) {
        const { data } = await supabase.from("profiles").select("id").eq("email", addEmail.trim().toLowerCase()).maybeSingle();
        if (!data) throw new Error("user_not_found");
        target = data.id;
      }
      const { error } = await supabase.rpc("chat_set_member", { _room: roomId, _user: target, _add: v.add });
      if (error) throw error;
    },
    onSuccess: () => { setAddEmail(""); people.refetch(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const names = Object.fromEntries((people.data ?? []).map((p) => [p.user_id, p.full_name ?? p.email]));
  void courseId;
  if (load.error) return <ErrorState message={friendlyError(load.error, locale)} onRetry={() => load.refetch()} />;
  return (
    <section className="flex min-h-[420px] flex-col rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-1 border-b p-2 text-xs text-muted-foreground">
        {th ? "สมาชิก" : "Members"}: {(people.data ?? []).map((p) => (
          <span key={p.user_id} className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5">{p.full_name ?? p.email}
            {canTeach && p.user_id !== uid && <button aria-label="remove" onClick={() => member.mutate({ user: p.user_id, add: false })}><UserMinus className="h-3 w-3" /></button>}</span>
        ))}
        {canTeach && (
          <form className="ml-auto flex gap-1" onSubmit={(e) => { e.preventDefault(); member.mutate({ add: true }); }}>
            <Input className="h-7 w-48 text-xs" placeholder={th ? "อีเมลสมาชิกรายวิชา" : "Member email"} value={addEmail} onChange={(e) => setAddEmail(e.target.value)} />
            <Button size="sm" variant="outline" type="submit" aria-label="add"><UserPlus className="h-3 w-3" /></Button>
          </form>
        )}
      </div>
      <div className="max-h-[50vh] flex-1 space-y-2 overflow-y-auto p-3">
        {load.isLoading ? <LoadingState /> : !msgs.length ? <EmptyState message={th ? "ยังไม่มีข้อความ" : "No messages"} /> : msgs.map((m) => (
          <div key={m.id} className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${m.sender_id === uid ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
            <div className="text-[10px] text-foreground">{names[m.sender_id] ?? "—"} · {fmtBangkok(m.created_at, locale)}</div>
            <div className="whitespace-pre-wrap break-words">{m.body}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        <Input value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder={th ? "พิมพ์ข้อความ" : "Type a message"} />
        <Button type="submit" size="icon" aria-label={th ? "ส่ง" : "Send"} disabled={send.isPending}><Send className="h-4 w-4" /></Button>
      </form>
    </section>
  );
}
