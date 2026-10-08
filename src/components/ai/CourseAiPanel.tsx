import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, FileText, MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { askCourseAi } from "@/lib/ai/course-ai.functions";
import type { Citation } from "@/lib/ai/course-ai-rules";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

type Msg = { id: string; role: string; content: string; citations: Citation[]; refused: boolean; created_at: string };

export function CourseAiPanel({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const ask = useServerFn(askCourseAi);
  const [mode, setMode] = useState<"normal" | "chat">("normal");
  const [conv, setConv] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const convs = useQuery({
    queryKey: ["ai-convs", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ai_conversations").select("id, mode, title, last_at").eq("course_id", courseId).order("last_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  const msgs = useQuery({
    queryKey: ["ai-msgs", conv],
    enabled: !!conv,
    queryFn: async () => {
      const { data, error } = await supabase.from("ai_messages").select("id, role, content, citations, refused, created_at").eq("conversation_id", conv!).order("created_at");
      if (error) throw error;
      return data as unknown as Msg[];
    },
  });
  const send = useMutation({
    mutationFn: () => ask({ data: { courseId, mode, conversationId: mode === "chat" ? conv : null, question: q } }),
    onSuccess: (r) => { setQ(""); setConv(r.conversationId); convs.refetch(); msgs.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("ai_conversations").delete().eq("id", id); if (error) throw error; },
    onSuccess: (_d, id) => { if (conv === id) setConv(null); convs.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  return (
    <section className="mt-8 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Bot className="h-5 w-5 text-brand-ink" />
        <h2 className="text-xl font-semibold">{th ? "ผู้ช่วย AI รายวิชา" : "Course AI assistant"}</h2>
        <Badge variant="outline">RAG</Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {th
          ? "ระบบนี้ใช้ RAG: ค้นเนื้อหาที่ผู้สอนอนุมัติของรายวิชานี้ก่อนตอบทุกครั้ง และอ้างบทเรียน/หน้าเอกสาร ไม่ใช่การ Fine-tune โมเดล หากไม่มีข้อมูลรองรับจะปฏิเสธการตอบ ไม่ตอบข้อสอบหรือเฉลย"
          : "RAG: answers come only from instructor-approved content in this course, with lesson/page citations. Not fine-tuning. Unsupported questions are refused; no exam answers."}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-[220px_1fr]">
        <aside className="space-y-2">
          <div className="flex gap-1" role="group" aria-label={th ? "โหมด" : "Mode"}>
            <Button size="sm" variant={mode === "normal" ? "default" : "outline"} onClick={() => { setMode("normal"); setConv(null); }}>{th ? "ถามครั้งเดียว" : "Normal"}</Button>
            <Button size="sm" variant={mode === "chat" ? "default" : "outline"} onClick={() => { setMode("chat"); setConv(null); }}>{th ? "สนทนา" : "Chat"}</Button>
          </div>
          {mode === "chat" && <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => setConv(null)}><Plus className="mr-1 h-4 w-4" />{th ? "สนทนาใหม่" : "New chat"}</Button>}
          <p className="pt-2 text-xs font-medium text-muted-foreground">{th ? "ประวัติ" : "History"}</p>
          {convs.isLoading ? <LoadingState /> : convs.error ? <ErrorState message={friendlyError(convs.error, locale)} onRetry={() => convs.refetch()} /> :
            !convs.data!.length ? <p className="text-xs text-muted-foreground">{th ? "ยังไม่มีประวัติ" : "No history"}</p> : (
              <ul className="max-h-72 space-y-1 overflow-y-auto">{convs.data!.map((c) => (
                <li key={c.id} className="group flex items-center gap-1">
                  <button className={`flex-1 truncate rounded px-2 py-1 text-left text-xs ${conv === c.id ? "bg-primary/10 font-medium" : "hover:bg-muted"}`} onClick={() => { setMode(c.mode as "normal" | "chat"); setConv(c.id); }}>
                    {c.mode === "chat" ? <MessageSquare className="mr-1 inline h-3 w-3" /> : null}{c.title || "—"}
                  </button>
                  <button aria-label={th ? "ลบ" : "Delete"} className="opacity-60 hover:opacity-100" onClick={() => del.mutate(c.id)}><Trash2 className="h-3 w-3" /></button>
                </li>
              ))}</ul>
            )}
        </aside>
        <div className="flex min-h-[320px] flex-col rounded-lg border">
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {!conv ? <EmptyState message={th ? "พิมพ์คำถามเกี่ยวกับเนื้อหาในรายวิชานี้" : "Ask about this course's content"} /> :
              msgs.isLoading ? <LoadingState /> : msgs.error ? <ErrorState message={friendlyError(msgs.error, locale)} onRetry={() => msgs.refetch()} /> :
              msgs.data!.map((m) => (
                <div key={m.id} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground" : "max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm"}>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.role === "assistant" && m.refused && <Badge variant="secondary" className="mt-1">{th ? "ไม่มีข้อมูลรองรับ" : "Not supported by content"}</Badge>}
                  {m.citations?.length > 0 && (
                    <ul className="mt-2 space-y-0.5 border-t pt-1 text-xs">{m.citations.map((c) => (
                      <li key={c.chunk_id} className="flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        {c.lesson_id ? <a className="underline" href={`/learn/${c.lesson_id}`}>{c.lesson_title ?? c.source_title}</a> : <span>{c.source_title}</span>}
                        {c.page != null && <span>· {th ? "หน้า" : "p."} {c.page}</span>}
                      </li>
                    ))}</ul>
                  )}
                  <div className="mt-1 text-[10px] text-foreground">{fmtBangkok(m.created_at, locale)}</div>
                </div>
              ))}
            {send.isPending && <p className="text-xs text-muted-foreground">{th ? "กำลังค้นเนื้อหาและเรียบเรียงคำตอบ…" : "Searching content…"}</p>}
          </div>
          <form className="flex gap-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); if (q.trim().length >= 2) send.mutate(); }}>
            <Textarea rows={2} maxLength={1000} value={q} onChange={(e) => setQ(e.target.value)} placeholder={th ? "ถามจากเนื้อหาที่อนุมัติ (2–1000 ตัวอักษร)" : "Ask (2–1000 chars)"} />
            <Button type="submit" disabled={send.isPending || q.trim().length < 2}>{th ? "ถาม" : "Ask"}</Button>
          </form>
        </div>
      </div>
    </section>
  );
}
