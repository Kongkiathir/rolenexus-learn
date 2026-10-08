// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { renderCertificatePdf, thaiDate } from "@/lib/certificate-pdf";

const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = vi.fn(async (u: RequestInfo | URL) => {
    const p = String(u);
    if (p.startsWith("/fonts/")) return new Response(readFileSync(`public${p}`));
    return new Response("nope", { status: 404 });
  }) as typeof fetch;
});
afterAll(() => { globalThis.fetch = realFetch; });

const cert = (over: Record<string, unknown> = {}) => ({
  serial: "RUS-2026-000001", kind: "course_certificate", recipient_name: "นางสาวทดสอบ ใจดี", title_th: "วิศวกรรมไฟฟ้าเบื้องต้น", title_en: "Intro EE",
  issued_at: "2026-10-08T03:00:00Z", status: "valid", is_demo: false,
  snapshot: { faculty_name: "คณะวิศวกรรมศาสตร์", term: "1/2569", template: { title_th: "ประกาศนียบัตร", title_en: "Certificate", body_th: "ได้ผ่านการเรียนรายวิชา", primary_color: "#1f4d3a", accent_color: "#b8912f", signers: [{ name: "ผศ.ดร.ทดสอบ", position: "คณบดี" }] } },
  ...over,
});

describe("certificate PDF", () => {
  it("embeds the Thai font and records the verify URL and serial", async () => {
    const bytes = await renderCertificatePdf({ cert: cert(), verifyUrl: "https://rus-edx.site/verify/abc", logoUrl: null, signatureUrls: [null] });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getSubject()).toContain("https://rus-edx.site/verify/abc");
    expect(doc.getKeywords()).toContain("no-cryptographic-signature");
    const objs = doc.context.enumerateIndirectObjects().map(([, o]) => String(o)).join("\n");
    expect(objs).toContain("/FontFile2");
    expect(objs).toMatch(/Sarabun/);
  });
  it("badges use a square page", async () => {
    const doc = await PDFDocument.load(await renderCertificatePdf({ cert: cert({ kind: "micro_badge" }), verifyUrl: "https://rus-edx.site/verify/x", logoUrl: null, signatureUrls: [] }));
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBe(height);
  });
  it("dates use the Thai Buddhist calendar in Bangkok time", () => {
    expect(thaiDate("2026-10-07T18:00:00Z")).toContain("2569");
    expect(thaiDate("2026-10-07T18:00:00Z")).toContain("8");
  });
});
