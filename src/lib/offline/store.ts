// Per-account offline storage. Each signed-in account gets its OWN IndexedDB database; logout deletes it.
// The service worker caches only the public app shell (no personal data).
import { openDB, deleteDB, type IDBPDatabase } from "idb";
import { isExpired, type QueuedEvent } from "./sync-rules";

export interface OfflineLesson {
  lesson_id: string; course_id: string; course_title: string; title: string; kind: "text" | "pdf" | "video";
  body: string | null; media_mime: string | null; media_size: number | null; offline_until: string; packaged_at: string; saved_at: string;
}

const ACTIVE_KEY = "rusedx.offline.activeUser"; // pointer to which account's database to open while offline (no data)
const dbName = (uid: string) => `rusedx-offline-${uid}`;
const cache = new Map<string, Promise<IDBPDatabase>>();

export function userDb(uid: string) {
  if (!/^[0-9a-f-]{36}$/.test(uid)) throw new Error("invalid_user");
  let p = cache.get(uid);
  if (!p) {
    p = openDB(dbName(uid), 1, {
      upgrade(db) {
        db.createObjectStore("lessons", { keyPath: "lesson_id" });
        db.createObjectStore("media");
        const q = db.createObjectStore("queue", { keyPath: "event_id" });
        q.createIndex("status", "status");
        db.createObjectStore("meta");
      },
    });
    cache.set(uid, p);
  }
  return p;
}

export function setActiveUser(uid: string | null) {
  if (typeof localStorage === "undefined") return;
  if (uid) localStorage.setItem(ACTIVE_KEY, uid); else localStorage.removeItem(ACTIVE_KEY);
}
export function getActiveUser(): string | null {
  return typeof localStorage === "undefined" ? null : localStorage.getItem(ACTIVE_KEY);
}

export async function saveLesson(uid: string, l: OfflineLesson, media: Blob | null) {
  const db = await userDb(uid);
  const tx = db.transaction(["lessons", "media"], "readwrite");
  await tx.objectStore("lessons").put(l);
  if (media) await tx.objectStore("media").put(media, l.lesson_id); else await tx.objectStore("media").delete(l.lesson_id);
  await tx.done;
}
export async function removeLesson(uid: string, lessonId: string) {
  const db = await userDb(uid);
  const tx = db.transaction(["lessons", "media"], "readwrite");
  await tx.objectStore("lessons").delete(lessonId);
  await tx.objectStore("media").delete(lessonId);
  await tx.done;
}
/** Lists saved lessons; copies past their offline expiry are deleted, not shown. */
export async function listLessons(uid: string): Promise<OfflineLesson[]> {
  const db = await userDb(uid);
  const all = (await db.getAll("lessons")) as OfflineLesson[];
  const live: OfflineLesson[] = [];
  for (const l of all) { if (isExpired(l.offline_until)) await removeLesson(uid, l.lesson_id); else live.push(l); }
  return live.sort((a, b) => a.course_title.localeCompare(b.course_title) || a.title.localeCompare(b.title));
}
export async function getLesson(uid: string, id: string) {
  const db = await userDb(uid);
  const l = (await db.get("lessons", id)) as OfflineLesson | undefined;
  if (!l) return null;
  if (isExpired(l.offline_until)) { await removeLesson(uid, id); return null; }
  return { lesson: l, media: ((await db.get("media", id)) as Blob | undefined) ?? null };
}

export async function enqueue(uid: string, events: Array<Omit<QueuedEvent, "user_id" | "status" | "attempts">>) {
  const db = await userDb(uid);
  const tx = db.transaction("queue", "readwrite");
  for (const e of events) {
    // put-if-absent: the same event_id is never stored twice
    if (!(await tx.store.get(e.event_id))) await tx.store.put({ ...e, user_id: uid, status: "pending", attempts: 0 } satisfies QueuedEvent);
  }
  await tx.done;
}
export async function allQueued(uid: string) { return (await (await userDb(uid)).getAll("queue")) as QueuedEvent[]; }
export async function removeQueued(uid: string, ids: string[]) {
  const db = await userDb(uid);
  const tx = db.transaction("queue", "readwrite");
  for (const id of ids) await tx.store.delete(id);
  await tx.done;
}
export async function markRejected(uid: string, reasons: Map<string, string>) {
  const db = await userDb(uid);
  const tx = db.transaction("queue", "readwrite");
  for (const [id, reason] of reasons) {
    const e = (await tx.store.get(id)) as QueuedEvent | undefined;
    if (e) await tx.store.put({ ...e, status: "rejected", reason });
  }
  await tx.done;
}
export async function bumpAttempts(uid: string, ids: string[]) {
  const db = await userDb(uid);
  const tx = db.transaction("queue", "readwrite");
  for (const id of ids) { const e = (await tx.store.get(id)) as QueuedEvent | undefined; if (e) await tx.store.put({ ...e, attempts: e.attempts + 1 }); }
  await tx.done;
}
export async function getMeta<T>(uid: string, key: string) { return (await (await userDb(uid)).get("meta", key)) as T | undefined; }
export async function setMeta(uid: string, key: string, v: unknown) { await (await userDb(uid)).put("meta", v, key); }

/** Logout: delete this account's database and the pointer. Other accounts' databases are untouched. */
export async function clearUserData(uid: string) {
  const p = cache.get(uid);
  if (p) { (await p).close(); cache.delete(uid); }
  await deleteDB(dbName(uid));
  if (getActiveUser() === uid) setActiveUser(null);
}
