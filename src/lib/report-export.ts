// Report rendering for stored report snapshots (CSV / XLSX / PDF via the browser's print-to-PDF).
import writeXlsxFile from "write-excel-file/browser";

export interface ReportData {
  title?: string;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  kpis?: Record<string, unknown>;
  computed_at?: string;
}

const cell = (v: unknown) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function reportCsv(d: ReportData) {
  const cols = d.columns ?? Object.keys(d.rows?.[0] ?? {});
  const esc = (s: string) => (/[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s);
  const lines = [cols.join(","), ...(d.rows ?? []).map((r) => cols.map((c) => esc(cell(r[c]))).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function kpiLines(kpis: Record<string, unknown> = {}) {
  return Object.entries(kpis).map(([k, v]) => {
    const o = v as { value?: unknown; numerator?: unknown; denominator?: unknown; formula?: string; period?: string } | null;
    return o && typeof o === "object" && "formula" in o
      ? { name: k, value: cell(o.value), detail: `${o.formula ?? ""} · ${o.numerator ?? "-"}/${o.denominator ?? "-"} · ${o.period ?? ""}` }
      : { name: k, value: cell(v), detail: "" };
  });
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function reportXlsx(d: ReportData, name: string) {
  const cols = d.columns ?? Object.keys(d.rows?.[0] ?? {});
  const kp = kpiLines(d.kpis);
  const data = [
    [{ value: d.title ?? name, fontWeight: "bold" as const }],
    [`computed_at: ${d.computed_at ?? ""}`],
    ...kp.map((k) => [k.name, k.value, k.detail]),
    [],
    cols.map((c) => ({ value: c, fontWeight: "bold" as const })),
    ...(d.rows ?? []).map((r) => cols.map((c) => cell(r[c]))),
  ];
  await writeXlsxFile(data).toFile(name + ".xlsx");
}

const html = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Opens a print view; the user saves it as PDF with the browser's print dialog. */
export function reportPrint(d: ReportData) {
  const cols = d.columns ?? Object.keys(d.rows?.[0] ?? {});
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${html(d.title ?? "report")}</title>
<style>body{font-family:"Sarabun","Noto Sans Thai",sans-serif;padding:24px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #999;padding:4px 6px;text-align:left}h1{font-size:18px}.k{font-size:12px;margin:2px 0}</style></head><body>
<h1>${html(d.title ?? "")}</h1><p class="k">computed_at: ${html(d.computed_at ?? "")}</p>
${kpiLines(d.kpis).map((k) => `<p class="k"><b>${html(k.name)}</b>: ${html(k.value)} <small>${html(k.detail)}</small></p>`).join("")}
<table><thead><tr>${cols.map((c) => `<th>${html(c)}</th>`).join("")}</tr></thead><tbody>
${(d.rows ?? []).map((r) => `<tr>${cols.map((c) => `<td>${html(cell(r[c]))}</td>`).join("")}</tr>`).join("")}
</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
  return true;
}
