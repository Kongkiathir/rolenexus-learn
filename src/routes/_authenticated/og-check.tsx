import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, Loader2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n';
import { inspectOg } from '@/lib/og.functions';
import { PUBLISHED_ORIGIN } from '@/lib/og-inspector';
export const Route = createFileRoute('/_authenticated/og-check')({
  head: () => ({
    meta: [
      { title: 'ตรวจสอบ OG หลัง Publish — RUS-EdX' },
      { name: 'description', content: 'ตรวจข้อมูลแชร์ลิงก์จากเว็บไซต์ RUS-EdX ที่เผยแพร่แล้ว พร้อมภาพตัวอย่างและข้อผิดพลาด' },
      { property: 'og:title', content: 'ตรวจสอบ OG หลัง Publish — RUS-EdX' },
      { property: 'og:description', content: 'ตรวจชื่อ คำอธิบาย URL และภาพแชร์จากเว็บไซต์ที่เผยแพร่แล้ว' },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: `${PUBLISHED_ORIGIN}/og-check` },
      { name: 'twitter:card', content: 'summary' },
    ],
    links: [{ rel: 'canonical', href: `${PUBLISHED_ORIGIN}/og-check` }],
  }), component: OgCheckPage,
});
function OgCheckPage() {
  const { locale } = useI18n();
  const th = locale === 'th';
  const pick = (thai: string, en: string) => th ? thai : en;
  const [url, setUrl] = useState(`${PUBLISHED_ORIGIN}/`);
  const [imageFailed, setImageFailed] = useState(false);
  const inspect = useServerFn(inspectOg);
  const check = useMutation({ mutationFn: (value: string) => inspect({ data: { url: value } }) });
  const result = check.data;
  const errors = result?.issues.filter(i => i.level === 'error').length || 0;
  const warnings = result?.issues.filter(i => i.level === 'warning').length || 0;
  const failure = ['invalid_url', 'project_url_only', 'fragment_url'].includes(check.error?.message || '')
    ? pick('ใช้ URL แบบเต็ม HTTPS ของ rus-edx.site, www.rus-edx.site หรือ rolenexus-learn.lovable.app โดยไม่มี # หรือข้อมูลเข้าสู่ระบบ', 'Use a full HTTPS URL on rus-edx.site, www.rus-edx.site or rolenexus-learn.lovable.app without fragments or credentials.')
    : pick('ตรวจเว็บไซต์ไม่สำเร็จ กรุณาตรวจว่าเผยแพร่แล้ว เปิดอ่านได้โดยไม่เข้าสู่ระบบ และลองอีกครั้ง', 'Could not inspect the website. Confirm it is published and publicly accessible, then try again.');
  return <main className="mx-auto max-w-6xl space-y-8 px-4 py-10">
    <header className="space-y-2"><p className="text-sm font-semibold text-muted-foreground">RUS-EdX</p><h1 className="text-3xl font-bold text-brand-ink">{pick('ตรวจสอบ OG หลัง Publish', 'Published OG inspector')}</h1></header>
    <form className="space-y-3 border-y py-6" onSubmit={e => { e.preventDefault(); check.reset(); setImageFailed(false); check.mutate(url.trim()); }}>
      <Label htmlFor="og-url">{pick('URL เว็บไซต์ที่เผยแพร่แล้ว', 'Published page URL')}</Label>
      <div className="flex flex-col gap-3 sm:flex-row"><Input id="og-url" type="url" required maxLength={2048} value={url} onChange={e => setUrl(e.target.value)} className="min-w-0 flex-1" /><Button type="submit" disabled={check.isPending} className="shrink-0">{check.isPending ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <Search className="size-4" />}{check.isPending ? pick('กำลังตรวจ', 'Checking') : pick('ตรวจสอบลิงก์', 'Inspect link')}</Button></div>
      <p className="text-sm text-muted-foreground">{pick('อ่านจากเว็บไซต์จริงที่เผยแพร่ล่าสุด ไม่ใช่ฉบับที่กำลังแก้ไขในหน้าตัวอย่าง', 'Reads the latest published website, not unpublished editor changes.')}</p>
    </form>
    {check.isError && <p role="alert" className="rounded-md border border-destructive p-4 text-destructive">{failure}</p>}
    {check.isPending && <p role="status" className="text-muted-foreground">{pick('กำลังอ่านข้อมูลหน้าเว็บและตรวจภาพ…', 'Reading page metadata and checking image…')}</p>}
    {result && !check.isPending && <>
      <section aria-live="polite" className="space-y-3 border-b pb-6">
        <h2 className={`flex items-center gap-2 text-xl font-semibold ${errors ? 'text-destructive' : warnings ? 'text-warning' : 'text-success'}`}>{errors || warnings ? <AlertTriangle className="size-5 shrink-0" /> : <CheckCircle2 className="size-5 shrink-0" />}{errors ? pick(`พบข้อผิดพลาด ${errors} รายการ`, `${errors} metadata errors`) : warnings ? pick(`พบคำเตือน ${warnings} รายการ`, `${warnings} warnings`) : pick('ไม่พบข้อผิดพลาดในการตรวจครั้งนี้', 'No issues found in this check')}</h2>
        <p className="break-all text-sm text-muted-foreground">HTTP {result.status} · {new Date(result.checkedAt).toLocaleString(th ? 'th-TH' : 'en-GB', { timeZone: 'Asia/Bangkok' })} (UTC+7)</p>
        {result.issues.length > 0 && <ul className="space-y-2">{result.issues.map((issue, i) => <li key={i} className={`flex gap-2 text-sm ${issue.level === 'error' ? 'text-destructive' : 'text-warning'}`}><AlertTriangle className="mt-1 size-4 shrink-0" /><span><strong>{issue.level === 'error' ? pick('ข้อผิดพลาด: ', 'Error: ') : pick('คำเตือน: ', 'Warning: ')}</strong>{th ? issue.th : issue.en}</span></li>)}</ul>}
      </section>
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <section className="min-w-0 space-y-4"><h2 className="text-xl font-semibold">{pick('ข้อมูลที่อ่านได้', 'Published metadata')}</h2><dl className="divide-y">{[
          ['Title', result.metadata.title], ['Description', result.metadata.description], ['og:title', result.metadata.ogTitle], ['og:description', result.metadata.ogDescription], [pick('URL ที่ตรวจ', 'Requested URL'), result.requestedUrl], [pick('URL หลังเปลี่ยนเส้นทาง', 'Final URL'), result.finalUrl], ['og:url', result.metadata.ogUrl], ['Canonical', result.metadata.canonical], ['og:type', result.metadata.ogType], ['og:image', result.metadata.image], ['twitter:card', result.metadata.twitterCard], ['twitter:image', result.metadata.twitterImage],
        ].map(([label, value]) => <div key={label} className="py-3"><dt className="text-xs font-semibold text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm [overflow-wrap:anywhere]">{value || pick('ไม่พบ', 'Missing')}</dd></div>)}</dl></section>
        <section className="min-w-0 space-y-4"><h2 className="text-xl font-semibold">{pick('ภาพตัวอย่างลิงก์', 'Link preview')}</h2>
          <article className="overflow-hidden rounded-md border bg-card"><div className="flex aspect-[1200/630] items-center justify-center bg-muted">{result.image?.ok && !imageFailed ? <img src={result.image.url} alt={result.metadata.imageAlt || pick('ภาพแชร์ลิงก์', 'Link sharing image')} referrerPolicy="no-referrer" className="h-full w-full object-contain" onError={() => setImageFailed(true)} /> : <p className="p-4 text-sm text-muted-foreground">{pick('ไม่มีภาพที่แสดงได้', 'No displayable image')}</p>}</div><div className="space-y-2 p-5"><p className="break-all text-xs text-muted-foreground">{new URL(result.finalUrl).hostname}</p><h3 className="break-words text-lg font-semibold [overflow-wrap:anywhere]">{result.metadata.ogTitle || result.metadata.title || pick('ไม่พบชื่อหน้า', 'Missing title')}</h3><p className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">{result.metadata.ogDescription || result.metadata.description || pick('ไม่พบคำอธิบาย', 'Missing description')}</p></div></article>
          {result.image?.ok && <p className="text-sm text-muted-foreground">{result.image.width}×{result.image.height} px · {Math.ceil(result.image.bytes / 1024)} KB · {result.image.type}</p>}
          {imageFailed && <p role="alert" className="text-sm text-destructive">{pick('เบราเซอร์โหลดภาพไม่สำเร็จ แม้การตรวจจากเว็บไซต์ผ่าน', 'The browser could not display the image despite the server check.')}</p>}
          <p className="text-sm text-muted-foreground">{pick('ตัวอย่างจากข้อมูลที่อ่านได้ ไม่ใช่ผลยืนยันจาก Facebook, LINE, LinkedIn, X หรือ WhatsApp; แต่ละแพลตฟอร์มอาจครอปภาพหรือเก็บข้อมูลเดิมไว้', 'This is a metadata-based preview, not verification by Facebook, LINE, LinkedIn, X or WhatsApp; platforms may crop images or cache earlier versions.')}</p>
          <Button variant="outline" asChild><a href={result.finalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" />{pick('เปิดเว็บไซต์จริง', 'Open published page')}</a></Button>
        </section>
      </div>
    </>}
  </main>;
}
