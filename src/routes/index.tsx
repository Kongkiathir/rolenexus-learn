import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Users, BookOpen, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RUS-EdX — พอร์ทัลการเรียนรู้ มทร.สุวรรณภูมิ" },
      { name: "description", content: "เรียนออนไลน์กับ RUS-EdX พอร์ทัลและส่วนต่อขยาย Open edX ของมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ" },
      { property: "og:title", content: "RUS-EdX — พอร์ทัลการเรียนรู้ มทร.สุวรรณภูมิ" },
      { property: "og:description", content: "พอร์ทัลการเรียนรู้ออนไลน์ พร้อมสิทธิ์ตามคณะและรายวิชา" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { t, locale } = useI18n();
  const features = [
    { icon: ShieldCheck, th: "สิทธิ์ตรวจฝั่งเซิร์ฟเวอร์ ตามคณะและรายวิชา", en: "Server-enforced access by faculty and course" },
    { icon: Users, th: "Admin · Instructor · Learner · Observer", en: "Admin · Instructor · Learner · Observer" },
    { icon: BookOpen, th: "ทดลองเรียนแบบ Guest ก่อนสมัคร", en: "Guest preview before signing up" },
    { icon: PlugZap, th: "เตรียมเชื่อม Open edX ทะเบียน ThaID และอื่น ๆ", en: "Adapters for Open edX, Registrar, ThaID and more" },
  ];
  return (
    <div>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-6xl px-4 py-20 md:py-28">
          <p className="mb-4 text-sm uppercase tracking-widest text-accent">{t("app_tagline")}</p>
          <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-6xl">{t("hero_title")}</h1>
          <p className="mt-6 max-w-2xl text-lg opacity-90">{t("hero_sub")}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
              <Link to="/auth" search={{ mode: "signup" }}>{t("sign_up")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
              <Link to="/preview">{t("try_preview")}</Link>
            </Button>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <div key={f.en} className="rounded-xl border bg-card p-6 shadow-card">
            <f.icon className="mb-3 h-6 w-6 text-brand-ink" />
            <p className="font-medium">{locale === "th" ? f.th : f.en}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
