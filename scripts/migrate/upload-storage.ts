// Upload storage files downloaded from Lovable (More → Storage) into your own Supabase project.
//
// Put the files in this layout, one folder per bucket, keeping each file's original path:
//   storage-export/<bucket>/<path/inside/bucket>
// e.g. storage-export/course-thumbnails/<courseId>/cover.webp
//
// Usage:
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//   npx tsx scripts/migrate/upload-storage.ts [storage-export]
//
// The object paths must match what the database rows reference (e.g. syllabus_path, thumbnail paths),
// so do not rename files or folders.
import { createClient } from "@supabase/supabase-js";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, extname } from "node:path";

const root = process.argv[2] ?? "storage-export";
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(url, key, { auth: { persistSession: false } });

const TYPES: Record<string, string> = {
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif", ".mp4": "video/mp4",
  ".webm": "video/webm", ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t",
  ".zip": "application/zip", ".html": "text/html", ".htm": "text/html", ".js": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile() && e.name !== ".DS_Store") yield p;
  }
}

let ok = 0, failed = 0;
for (const bucket of await readdir(root)) {
  if (!(await stat(join(root, bucket))).isDirectory()) continue;
  for await (const file of walk(join(root, bucket))) {
    const path = relative(join(root, bucket), file).split("\\").join("/");
    const body = await readFile(file);
    const { error } = await db.storage.from(bucket).upload(path, body, {
      upsert: true,
      contentType: TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
    });
    if (error) { failed++; console.error(`✗ ${bucket}/${path}: ${error.message}`); }
    else { ok++; console.log(`✓ ${bucket}/${path}`); }
  }
}
console.log(`\nUploaded ${ok}, failed ${failed}`);
process.exit(failed ? 1 : 0);
