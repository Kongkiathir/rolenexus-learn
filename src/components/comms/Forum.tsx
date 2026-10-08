import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

export function Forum({ courseId, canPost, canModerate, uid }: { courseId: string; canPost: boolean; canModerate: boolean; uid: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [open, setOpen] = useState<string | null>(null);
  const [nt, setNt] = useState({ title: "", body: "", kind: "question" });
  const list = useQuery({
    queryKey: ["forum", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("forum_threads").select("*, forum_posts(count)").eq("course_id", courseId).order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      if (nt.title.trim().length < 3 || !nt.body.trim()) throw new Error(th ? "กรอกหัวข้อ (≥3 ตัวอักษร) และรายละเอียด" : "Title and body required");
      const { error } = await supabase.from("forum_threads").insert({ course_id: courseId, title: nt.title.trim(), body: nt.body.trim(), kind: nt.kind });
      if (error) throw error;
    },
    onSuccess: () => { setNt({ title: "", body: "", kind: "question" }); list.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (list.isLoading) return <LoadingState />;
  if (list.error) return <ErrorState message={friendlyError(list.error, locale)} onRetry={() => list.refetch()} />;
  if (open) return <Thread id={open} back={() => { setOpen(null); list.refetch(); }} canPost={canPost} canModerate={canModerate} uid={uid} />;
  return (
    <div className="space-y-4">
      {canPost ? (
        <form className="space-y-2 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="flex gap-2">
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={nt.kind} onChange={(e) => setNt({ ...nt, kind: e.target.value })}>
              <option value="question">{th ? "คำถาม" : "Question"}</option><option value="discussion">{th ? "อภิปราย" : "Discussion"}</option>
            </select>
            <Input placeholder={th ? "หัวข้อ" : "Title"} value={nt.title} maxLength={200} onChange={(e) => setNt({ ...nt, title: e.target.value })} />
          </div>
          <Textarea placeholder={th ? "รายละเอียด" : "Details"} value={nt.body} maxLength={10000} onChange={(e) => setNt({ ...nt, body: e.target.value })} />
          <Button type="submit" disabled={create.isPending}>{th ? "ตั้งกระทู้" : "Post"}</Button>
        </form>
      ) : <p className="text-sm text-muted-foreground">{th ? "อ่านได้อย่างเดียว (ต้องลงทะเบียนรายวิชาและไม่ใช่ Observer จึงจะโพสต์ได้)" : "Read-only"}</p>}
      {!list.data!.length ? <EmptyState message={th ? "ยังไม่มีกระทู้" : "No threads yet"} /> : (
        <ul className="divide-y rounded-xl border bg-card">{list.data!.map((t) => (
          <li key={t.id}><button className="flex w-full flex-wrap items-center gap-2 p-3 text-left hover:bg-muted/50" onClick={() => setOpen(t.id)}>
            <Badge variant="outline">{t.kind === "question" ? (th ? "ถาม" : "Q") : (th ? "อภิปราย" : "Talk")}</Badge>
            <span className="font-medium">{t.title}</span>
            {t.accepted_post_id && <CheckCircle2 className="h-4 w-4 text-brand-ink" aria-label={th ? "มีคำตอบที่ยอมรับ" : "Answered"} />}
            {t.is_locked && <Lock className="h-4 w-4 text-muted-foreground" aria-label="locked" />}
            <span className="ml-auto text-xs text-muted-foreground">{(t.forum_posts as unknown as Array<{ count: number }>)[0]?.count ?? 0} {th ? "ตอบ" : "replies"} · {fmtBangkok(t.updated_at, locale)}</span>
          </button></li>
        ))}</ul>
      )}
    </div>
  );
}

function Thread({ id, back, canPost, canModerate, uid }: { id: string; back: () => void; canPost: boolean; canModerate: boolean; uid: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [reply, setReply] = useState("");
  const q = useQuery({
    queryKey: ["thread", id],
    queryFn: async () => {
      const [t, p] = await Promise.all([
        supabase.from("forum_threads").select("*").eq("id", id).single(),
        supabase.from("forum_posts").select("*").eq("thread_id", id).order("created_at"),
      ]);
      if (t.error) throw t.error;
      const ids = [...new Set([t.data.author_id, ...(p.data ?? []).map((x) => x.author_id)])];
      const names = Object.fromEntries(((await supabase.from("profiles").select("id, full_name").in("id", ids)).data ?? []).map((x) => [x.id, x.full_name]));
      return { t: t.data, posts: p.data ?? [], names };
    },
  });
  const post = useMutation({
    mutationFn: async () => { if (!reply.trim()) throw new Error(th ? "กรุณาพิมพ์คำตอบ" : "Write a reply"); const { error } = await supabase.from("forum_posts").insert({ thread_id: id, body: reply.trim() }); if (error) throw error; },
    onSuccess: () => { setReply(""); q.refetch(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const mod = useMutation({
    mutationFn: async (v: { action: string; post?: string }) => { const { error } = await supabase.rpc("forum_moderate", { _thread: id, _post: (v.post ?? null) as string, _action: v.action }); if (error) throw error; },
    onSuccess: () => q.refetch(), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { t, posts, names } = q.data!;
  const canAccept = t.kind === "question" && (canModerate || (t.author_id === uid && canPost));
  return (
    <div className="space-y-3">
      <button className="text-sm text-muted-foreground hover:underline" onClick={back}>← {th ? "กลับ" : "Back"}</button>
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{t.title}</h2>{t.is_locked && <Badge variant="secondary">{th ? "ปิดกระทู้" : "Locked"}</Badge>}
          {canModerate && <Button size="sm" variant="outline" className="ml-auto" onClick={() => mod.mutate({ action: t.is_locked ? "unlock" : "lock" })}>{t.is_locked ? (th ? "เปิดกระทู้" : "Unlock") : (th ? "ปิดกระทู้" : "Lock")}</Button>}</div>
        <p className="text-xs text-muted-foreground">{names[t.author_id] ?? "—"} · {fmtBangkok(t.created_at, locale)}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{t.body}</p>
      </div>
      <ul className="space-y-2">{posts.map((p) => (
        <li key={p.id} className={`rounded-lg border p-3 text-sm ${t.accepted_post_id === p.id ? "border-primary bg-primary/5" : "bg-card"}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{names[p.author_id] ?? "—"}</span>{fmtBangkok(p.created_at, locale)}{p.edited_at && ` · ${th ? "แก้ไขแล้ว" : "edited"}`}
            {t.accepted_post_id === p.id && <Badge>{th ? "คำตอบที่ยอมรับ" : "Accepted"}</Badge>}
            <span className="ml-auto flex gap-1">
              {canAccept && !p.deleted_at && t.accepted_post_id !== p.id && <Button size="sm" variant="ghost" onClick={() => mod.mutate({ action: "accept", post: p.id })}>{th ? "ยอมรับคำตอบ" : "Accept"}</Button>}
              {!p.deleted_at && (canModerate || p.author_id === uid) && <Button size="sm" variant="ghost" onClick={() => mod.mutate({ action: "delete_post", post: p.id })}>{th ? "ลบ" : "Delete"}</Button>}
            </span></div>
          <p className="mt-1 whitespace-pre-wrap">{p.deleted_at ? <i className="text-muted-foreground">{th ? "ข้อความถูกลบ" : "Deleted"}</i> : p.body}</p>
        </li>
      ))}</ul>
      {canPost && !t.is_locked && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); post.mutate(); }}>
          <Textarea value={reply} maxLength={10000} onChange={(e) => setReply(e.target.value)} placeholder={th ? "ตอบกระทู้" : "Reply"} />
          <Button type="submit" disabled={post.isPending}>{th ? "ส่งคำตอบ" : "Reply"}</Button>
        </form>
      )}
    </div>
  );
}
