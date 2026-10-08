// Pure imsmanifest.xml reader (no DOM needed, works in the server runtime).
export interface ScormManifest { version: "1.2" | "2004"; title: string; launch: string }

const attr = (tag: string, name: string) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];

export function parseManifest(xml: string): ScormManifest {
  if (!/<manifest[\s>]/i.test(xml)) throw new Error("invalid_manifest");
  const schemaVersion = /<schemaversion>\s*([^<]+)\s*<\/schemaversion>/i.exec(xml)?.[1]?.trim() ?? "";
  const version: "1.2" | "2004" = /2004|CAM\s*1\.3/i.test(schemaVersion) || /adlcp_v1p3|imscp_v1p1.*2004/i.test(xml) && !/1\.2/.test(schemaVersion) ? "2004" : "1.2";
  const orgTitle = /<organization[\s\S]*?<title>\s*([^<]+?)\s*<\/title>/i.exec(xml)?.[1];
  const resources = [...xml.matchAll(/<resource\b[^>]*>/gi)].map((m) => m[0]);
  const sco = resources.find((r) => /scormtype\s*=\s*["']sco["']/i.test(r) && attr(r, "href")) ?? resources.find((r) => attr(r, "href"));
  const href = sco ? attr(sco, "href") : undefined;
  if (!href) throw new Error("no_launch_resource");
  const base = /<resources\b[^>]*xml:base\s*=\s*["']([^"']*)["']/i.exec(xml)?.[1] ?? "";
  const launch = safePath(base + href.split("?")[0]!);
  return { version, title: (orgTitle ?? "SCORM").slice(0, 300), launch };
}

/** Normalise a package-relative path; rejects traversal and absolute paths. */
export function safePath(p: string): string {
  const parts = decodeURIComponent(p).replace(/\\/g, "/").split("/").filter((x) => x && x !== ".");
  if (parts.some((x) => x === "..") || parts.length === 0) throw new Error("unsafe_path");
  return parts.join("/");
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json",
  xml: "application/xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml",
  mp4: "video/mp4", mp3: "audio/mpeg", woff: "font/woff", woff2: "font/woff2", pdf: "application/pdf", swf: "application/x-shockwave-flash", txt: "text/plain",
};
export const contentType = (p: string) => TYPES[p.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
