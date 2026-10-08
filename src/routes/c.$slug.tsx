import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { thaiDate } from "@/lib/certificate-pdf";

export const Route = createFileRoute("/c/$slug")({
  head: () => ({
    meta: [
      { title: "คอลเลกชันใบรับรอง — RUS-EdX" },
      { name: "description", content: "ใบรับรองและ Badge ที่เจ้าของเลือกเผยแพร่ ตรวจสอบได้ทุกรายการ" },
      { property: "og:title", content: "คอลเลกชันใบรับรอง RUS-EdX" },
      { property: "og:description", content: "ใบรับรองที่ตรวจสอบได้จาก มทร.สุวรรณภูมิ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CollectionPage,
});

const KIND: Record<string, string> = { course_certificate: "ใบรับรองรายวิชา", program_certificate: "ใบรับรองชุดวิชา", micro_badge: "Micro Module Badge" };

function CollectionPage() {
  const { slug } = Route.useParams();
  const q = useQuery({ queryKey: ["collection", slug], queryFn: async () => { const { data, error } = await supabase.rpc("public_collection", { _slug: slug }); if (error) throw error; return data as any; } });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <div className="mx-auto max-w-2xl p-6"><ErrorState message="โหลดไม่สำเร็จ" onRetry={() => q.refetch()} /></div>;
  if (!q.data?.found) return <div className="mx-auto max-w-2xl p-10"><EmptyState message="ไม่พบคอลเลกชัน หรือเจ้าของปิดการเผยแพร่แล้ว" /></div>;
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-ink">{q.data.title}</h1>
      {!q.data.items.length ? <EmptyState message="ยังไม่มีใบรับรองที่ใช้ได้ในคอลเลกชันนี้" /> : (
        <ul className="grid gap-3 sm:grid-cols-2">{q.data.items.map((i: any) => (
          <li key={i.code} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap gap-2"><Badge variant="outline">{KIND[i.kind]}</Badge>{i.is_demo && <Badge variant="destructive">DEMO</Badge>}</div>
            <p className="mt-2 font-semibold">{i.title_th}</p>
            <p className="text-sm text-muted-foreground">{i.recipient} · {i.faculty} · {thaiDate(i.issued_at)}</p>
            <Link to="/verify/$code" params={{ code: i.code }} className="mt-2 inline-block text-sm text-brand-ink underline">ตรวจสอบ ({i.serial})</Link>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
