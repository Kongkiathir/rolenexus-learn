import { Parser } from 'htmlparser2';
export const PUBLISHED_ORIGIN = 'https://rus-edx.site';
const hosts = new Set(['rus-edx.site', 'www.rus-edx.site', 'rolenexus-learn.lovable.app']);
export function publishedUrl(input: string): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw new Error('invalid_url'); }
  if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.port || url.username || url.password) throw new Error('project_url_only');
  if (url.hash) throw new Error('fragment_url');
  return url;
}
export type OgIssue = { level: 'error' | 'warning'; th: string; en: string };
export type OgMetadata = { title: string; description: string; ogTitle: string; ogDescription: string; ogUrl: string; canonical: string; image: string; twitterImage: string; imageAlt: string; ogType: string; twitterCard: string; robots: string; duplicates: string[] };
export type ImageCheck = { url: string; ok: boolean; status: number; type: string; bytes: number; width: number; height: number; error?: string };
export function parseOg(html: string): OgMetadata {
  const tags: Record<string, string[]> = {};
  let title = '', inHead = false, inTitle = false;
  const add = (key: string, value: string) => { (tags[key] ??= []).push(value.trim()); };
  new Parser({
    onopentag(name, attrs) {
      if (name === 'head') inHead = true;
      if (!inHead) return;
      if (name === 'title') inTitle = true;
      if (name === 'meta') {
        const key = (attrs['property'] || attrs['name'] || '').toLowerCase();
        if (key) add(key, attrs['content'] || '');
      }
      if (name === 'link' && (attrs['rel'] || '').toLowerCase().split(/\s+/).includes('canonical')) add('canonical', attrs['href'] || '');
    },
    ontext(text) { if (inHead && inTitle) title += text; },
    onclosetag(name) { if (name === 'title' && inHead) { add('title', title); title = ''; inTitle = false; } if (name === 'head') inHead = false; },
  }, { decodeEntities: true }).end(html);
  const get = (key: string) => tags[key]?.[0] || '';
  return { title: get('title'), description: get('description'), ogTitle: get('og:title'), ogDescription: get('og:description'), ogUrl: get('og:url'), canonical: get('canonical'), image: get('og:image'), twitterImage: get('twitter:image'), imageAlt: get('og:image:alt'), ogType: get('og:type'), twitterCard: get('twitter:card'), robots: get('robots'), duplicates: Object.keys(tags).filter(key => (tags[key]?.length || 0) > 1 && ['title', 'description', 'og:title', 'og:description', 'og:url', 'canonical', 'og:image', 'twitter:image'].includes(key)) };
}
export function validateOg(meta: OgMetadata, finalUrl: string, image: ImageCheck | null, status = 200, xRobots = ''): OgIssue[] {
  const issues: OgIssue[] = [];
  const add = (level: OgIssue['level'], th: string, en: string) => issues.push({ level, th, en });
  if (status !== 200) add('error', `หน้าเว็บตอบกลับ HTTP ${status}`, `Page returned HTTP ${status}.`);
  for (const [label, value] of [['title', meta.title], ['description', meta.description], ['og:title', meta.ogTitle], ['og:description', meta.ogDescription], ['og:url', meta.ogUrl], ['og:image', meta.image], ['og:type', meta.ogType]]) {
    if (!value?.trim()) add('error', `ไม่พบ ${label}`, `Missing ${label}.`);
  }
  const absolute = (value: string) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };
  for (const [label, value] of [['og:url', meta.ogUrl], ['canonical', meta.canonical]]) {
    if (value && (!absolute(value) || new URL(value).href !== new URL(finalUrl).href)) add('error', `${label} ไม่ตรงกับ URL หน้านี้ หรือไม่ใช่ HTTPS แบบเต็ม`, `${label} must be an absolute HTTPS URL pointing to this page.`);
  }
  if (!meta.canonical) add('warning', 'ไม่พบ canonical URL', 'Missing canonical URL.');
  if (meta.image && !absolute(meta.image)) add('error', 'og:image ต้องเป็น URL แบบเต็มที่ใช้ HTTPS', 'og:image must be an absolute HTTPS URL.');
  if (!meta.twitterCard) add('warning', 'ไม่พบ twitter:card สำหรับ X', 'Missing twitter:card for X.');
  else if (!['summary', 'summary_large_image'].includes(meta.twitterCard)) add('warning', 'twitter:card ไม่ใช่รูปแบบภาพตัวอย่างทั่วไป', 'twitter:card is not a standard link preview card.');
  if (!meta.twitterImage) add('warning', 'ไม่พบ twitter:image สำหรับ X', 'Missing twitter:image for X.');
  else if (!absolute(meta.twitterImage) || meta.twitterImage !== meta.image) add('warning', 'twitter:image ควรเป็น HTTPS และใช้ภาพเดียวกับ og:image', 'twitter:image should use HTTPS and match og:image.');
  if (!meta.imageAlt) add('warning', 'ไม่พบคำอธิบายภาพ og:image:alt', 'Missing og:image:alt.');
  for (const tag of meta.duplicates) add('warning', `พบ ${tag} ซ้ำ แพลตฟอร์มอาจเลือกค่าต่างกัน`, `Duplicate ${tag}; platforms may choose different values.`);
  if (/\b(noindex|none|noimageindex)\b/i.test(`${meta.robots} ${xRobots}`)) add('warning', 'หน้านี้จำกัดการจัดทำดัชนีหรือภาพ ควรตรวจว่าเป็นหน้าสาธารณะก่อนแชร์', 'Indexing is restricted; confirm this is a public page before sharing.');
  if (/open[\s_-]*edx|lovable (app|generated project)/i.test([meta.title, meta.description, meta.ogTitle, meta.ogDescription, meta.imageAlt].join(' '))) add('error', 'พบชื่อระบบหรือข้อความเริ่มต้นที่ไม่ตรงกับชื่อปัจจุบัน', 'Metadata contains a retired platform name or template text.');
  if (image && !image.ok) add('error', 'ตรวจภาพไม่ได้: ภาพอาจโหลดไม่สำเร็จ ไม่เปิดเผย หรือ URL อยู่นอกเว็บไซต์โครงการ', 'Image check failed: unavailable, non-public or outside the project websites.');
  if (image?.ok) {
    if (!/image\/(jpeg|png|webp)/i.test(image.type)) add('warning', 'รูปแบบภาพอาจไม่รองรับในบางแพลตฟอร์ม แนะนำ JPEG หรือ PNG', 'Some platforms may not support this format; prefer JPEG or PNG.');
    if (image.width !== 1200 || image.height !== 630) add('warning', `ภาพ ${image.width}×${image.height} ไม่ใช่ขนาดแนะนำ 1200×630`, `Image is ${image.width}×${image.height}; recommended size is 1200×630.`);
    if (image.bytes > 1024 * 1024) add('warning', 'ภาพใหญ่กว่า 1 MB ควรลดให้เหลือไม่กี่ร้อย KB', 'Image exceeds 1 MB; reduce to a few hundred KB for reliable previews.');
  }
  return issues;
}
