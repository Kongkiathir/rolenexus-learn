// Browser-side PDF rendering of an ISSUED certificate record (the record, not the PDF, is the source of truth).
// The Thai font (Sarabun, OFL) is embedded in full. Signature images are pictures only:
// this PDF carries NO cryptographic digital signature (not supported until a signing certificate/HSM exists).
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { BRAND } from "@/lib/brand";

/** Certificates issued from this moment get the university header by default; earlier issued documents render unchanged. */
export const BRAND_HEADER_FROM = "2026-10-08T05:00:00Z";

export interface RenderInput {
  cert: { serial: string; kind: string; recipient_name: string; title_th: string; title_en: string; issued_at: string; status: string; is_demo: boolean; snapshot: any };
  verifyUrl: string;
  logoUrl: string | null;
  signatureUrls: Array<string | null>;
}

const hex = (h: string) => { const n = parseInt(h.replace("#", ""), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
export const thaiDate = (iso: string) => new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(new Date(iso));
const KIND: Record<string, string> = { course_certificate: "Course Certificate", program_certificate: "Program Certificate", micro_badge: "Micro Module Badge" };

async function bytes(url: string) { const r = await fetch(url); if (!r.ok) throw new Error("asset_fetch_failed"); return new Uint8Array(await r.arrayBuffer()); }
async function embedImage(doc: PDFDocument, url: string | null) {
  if (!url) return null;
  try { const b = await bytes(url); return b[0] === 0x89 ? await doc.embedPng(b) : await doc.embedJpg(b); } catch { return null; }
}
function center(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = rgb(0.1, 0.1, 0.1)) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (page.getWidth() - w) / 2, y, size, font, color });
}

export async function renderCertificatePdf(i: RenderInput): Promise<Uint8Array> {
  const t = i.cert.snapshot.template;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${i.cert.title_th} — ${i.cert.serial}`);
  doc.setSubject(`${KIND[i.cert.kind]} ${i.cert.serial}. Verify: ${i.verifyUrl}`);
  doc.setProducer("RUS-EdX");
  doc.setKeywords([i.cert.serial, "no-cryptographic-signature"]);
  const reg = await doc.embedFont(await bytes("/fonts/Sarabun-Regular.ttf"), { subset: true });
  const bold = await doc.embedFont(await bytes("/fonts/Sarabun-Bold.ttf"), { subset: true });
  const badge = i.cert.kind === "micro_badge";
  const page = badge ? doc.addPage([595, 595]) : doc.addPage([842, 595]);
  const W = page.getWidth(), H = page.getHeight();
  const P = hex(t.primary_color), A = hex(t.accent_color);

  page.drawRectangle({ x: 14, y: 14, width: W - 28, height: H - 28, borderColor: P, borderWidth: 6 });
  page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: A, borderWidth: 1.5 });
  if (badge) page.drawCircle({ x: W / 2, y: H - 150, size: 60, borderColor: A, borderWidth: 4, color: rgb(1, 1, 1) });

  const brandHeader = !i.logoUrl && new Date(i.cert.issued_at) >= new Date(BRAND_HEADER_FROM);
  const logo = await embedImage(doc, i.logoUrl ?? (brandHeader ? BRAND.emblemUrl : null));
  if (!logo && badge) center(page, "MICRO MODULE", H - 155, bold, 14, A);
  if (logo) { const s = 70 / Math.max(logo.width, logo.height); page.drawImage(logo, { x: W / 2 - (logo.width * s) / 2, y: badge ? H - 185 : H - 120, width: logo.width * s, height: logo.height * s }); }

  if (brandHeader && !badge && logo) center(page, BRAND.nameTh, H - 136, reg, 11, rgb(0.12, 0.16, 0.22));
  let y = badge ? H - 250 : H - 165;
  center(page, t.title_th, y, bold, badge ? 26 : 34, P); y -= 26;
  if (t.title_en) { center(page, t.title_en, y, reg, 14, A); y -= 34; }
  center(page, "มอบให้ไว้เพื่อแสดงว่า", y, reg, 14); y -= 40;
  center(page, i.cert.recipient_name, y, bold, badge ? 24 : 30); y -= 34;
  center(page, t.body_th, y, reg, 14); y -= 28;
  center(page, i.cert.title_th, y, bold, 18, P); y -= 22;
  const sub = [i.cert.snapshot.faculty_name, i.cert.snapshot.term ? `ภาคการศึกษา ${i.cert.snapshot.term}` : null].filter(Boolean).join(" · ");
  if (sub) { center(page, sub, y, reg, 12); y -= 20; }
  center(page, `ให้ไว้ ณ วันที่ ${thaiDate(i.cert.issued_at)}`, y, reg, 12);

  // signers: signature IMAGE (picture only) + printed name/position
  const signers: Array<{ name: string; position: string }> = t.signers ?? [];
  const sigY = 95, slot = (W - 260) / Math.max(signers.length, 1);
  for (let k = 0; k < signers.length; k++) {
    const cx = 60 + slot * k + slot / 2;
    const img = await embedImage(doc, i.signatureUrls[k] ?? null);
    if (img) { const s = Math.min(110 / img.width, 40 / img.height); page.drawImage(img, { x: cx - (img.width * s) / 2, y: sigY + 22, width: img.width * s, height: img.height * s }); }
    page.drawLine({ start: { x: cx - 70, y: sigY + 18 }, end: { x: cx + 70, y: sigY + 18 }, thickness: 0.6, color: rgb(0.4, 0.4, 0.4) });
    const nw = reg.widthOfTextAtSize(signers[k]!.name, 11); page.drawText(signers[k]!.name, { x: cx - nw / 2, y: sigY + 4, size: 11, font: reg });
    const pw = reg.widthOfTextAtSize(signers[k]!.position, 9); page.drawText(signers[k]!.position, { x: cx - pw / 2, y: sigY - 9, size: 9, font: reg, color: rgb(0.35, 0.35, 0.35) });
  }

  const qr = await doc.embedPng(await QRCode.toDataURL(i.verifyUrl, { margin: 1, width: 240, errorCorrectionLevel: "M" }));
  page.drawImage(qr, { x: W - 140, y: 42, width: 90, height: 90 });
  page.drawText(`เลขที่ ${i.cert.serial}`, { x: 40, y: 50, size: 9, font: reg });
  page.drawText(`ตรวจสอบ: ${i.verifyUrl}`, { x: 40, y: 38, size: 7, font: reg, color: rgb(0.35, 0.35, 0.35) });
  page.drawText("เอกสารนี้ไม่มีลายเซ็นดิจิทัลเชิงรหัส (ภาพลายเซ็นเป็นเพียงภาพ) โปรดตรวจสอบสถานะที่ URL/QR", { x: 40, y: 28, size: 7, font: reg, color: rgb(0.35, 0.35, 0.35) });
  if (i.cert.is_demo) page.drawText("DEMO — ไม่ใช่เอกสารจริง", { x: 40, y: H - 50, size: 14, font: bold, color: rgb(0.8, 0.1, 0.1) });
  if (i.cert.status !== "valid") center(page, i.cert.status === "revoked" ? "ถูกเพิกถอน (REVOKED)" : "ถูกแทนที่ด้วยฉบับใหม่ (SUPERSEDED)", H / 2, bold, 40, rgb(0.8, 0.1, 0.1));
  return doc.save();
}

export function downloadBytes(b: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([b as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
