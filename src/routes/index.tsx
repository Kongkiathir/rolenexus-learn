import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Users, BookOpen, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { BRAND } from "@/lib/brand";
import homepageImage from "@/assets/brand/learning-community.jpg.asset.json";
import socialImage from "@/assets/brand/learning-community-social.jpg.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RUS-EdX — พอร์ทัลการเรียนรู้ มทร.สุวรรณภูมิ" },
      { name: "description", content: "เรียนออนไลน์กับ RUS-EdX พอร์ทัลการเรียนรู้ของมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ" },
      { property: "og:title", content: "RUS-EdX — พอร์ทัลการเรียนรู้ มทร.สุวรรณภูมิ" },
      { property: "og:description", content: "พอร์ทัลการเรียนรู้ออนไลน์ พร้อมสิทธิ์ตามคณะและรายวิชา" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: `https://rus-edx.site${socialImage.url}` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:alt", content: "ภาพประกอบชุมชนผู้เรียนหลากหลายวัย — RUS-EdX" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `https://rus-edx.site${socialImage.url}` },
      { name: "twitter:image:alt", content: "ภาพประกอบชุมชนผู้เรียนหลากหลายวัย — RUS-EdX" },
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
    { icon: PlugZap, th: "เตรียมเชื่อมระบบทะเบียน ThaID และอื่น ๆ", en: "Adapters for Registrar, ThaID and more" },
  ];
  return (
    <div>
      <section className="relative isolate overflow-hidden border-b bg-background text-foreground">
        <img src={homepageImage.url} alt="" aria-hidden="true" width={1920} height={1288} fetchPriority="high" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-center opacity-54" />
        <div className="mx-auto max-w-6xl px-4 py-20 md:py-28">
          <div className="mb-6 flex items-center gap-4">
            <img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={56} height={100} className="h-24 w-auto object-contain" />
            <div className="leading-snug"><p className="text-lg font-bold md:text-xl">{BRAND.nameTh}</p><p className="text-sm text-muted-foreground">{BRAND.nameEn}</p></div>
          </div>
          <p className="mb-4 w-fit border-l-4 border-primary pl-2 text-sm font-semibold text-brand-ink">{t("app_tagline")}</p>
          <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-6xl">{t("hero_title")}</h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">{t("hero_sub")}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/auth" search={{ mode: "signup" }}>{t("sign_up")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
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
