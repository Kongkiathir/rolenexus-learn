// SCORM 1.2 (window.API) and SCORM 2004 (window.API_1484_11) runtime. Pure: persistence is injected.
// The server (scorm_commit) re-validates every value; this layer only implements the API contract.

export type ScormVersion = "1.2" | "2004";
export type Cmi = Record<string, string>;

const ERR: Record<string, string> = {
  "0": "No error", "101": "General exception", "201": "Invalid argument", "301": "Not initialized",
  "401": "Not implemented", "403": "Element is read only", "405": "Incorrect data type",
};

const READ_ONLY_12 = new Set(["cmi.core.student_id", "cmi.core.student_name", "cmi.core.entry", "cmi.core.credit", "cmi.core.total_time", "cmi.launch_data"]);
const READ_ONLY_2004 = new Set(["cmi.learner_id", "cmi.learner_name", "cmi.entry", "cmi.credit", "cmi.total_time", "cmi.launch_data", "cmi.mode"]);
const STATUS_12 = new Set(["passed", "completed", "failed", "incomplete", "browsed", "not attempted"]);

export interface RuntimeOptions {
  version: ScormVersion;
  saved: Cmi;
  learner: { id: string; name: string };
  commit: (changed: Cmi) => Promise<void>;
  readOnly?: boolean;
}

export function buildInitialCmi(o: Pick<RuntimeOptions, "version" | "saved" | "learner">): Cmi {
  const resumed = Object.keys(o.saved).length > 0;
  if (o.version === "1.2") {
    return {
      "cmi.core.lesson_status": "not attempted", "cmi.core.lesson_location": "", "cmi.core.score.raw": "", "cmi.suspend_data": "",
      ...o.saved,
      "cmi.core.student_id": o.learner.id, "cmi.core.student_name": o.learner.name,
      "cmi.core.entry": resumed && o.saved["cmi.suspend_data"] ? "resume" : "ab-initio", "cmi.core.credit": "credit",
    };
  }
  return {
    "cmi.completion_status": "unknown", "cmi.success_status": "unknown", "cmi.location": "", "cmi.suspend_data": "", "cmi.score.scaled": "",
    ...o.saved,
    "cmi.learner_id": o.learner.id, "cmi.learner_name": o.learner.name,
    "cmi.entry": resumed && o.saved["cmi.suspend_data"] ? "resume" : "ab-initio", "cmi.credit": "credit", "cmi.mode": "normal",
  };
}

export function createScormRuntime(o: RuntimeOptions) {
  const cmi = buildInitialCmi(o);
  const dirty: Cmi = {};
  let initialized = false, finished = false, lastError = "0";
  const ro = o.version === "1.2" ? READ_ONLY_12 : READ_ONLY_2004;

  const ok = (v = "true") => { lastError = "0"; return v; };
  const fail = (code: string, v = "false") => { lastError = code; return v; };

  function getValue(k: string): string {
    if (!initialized || finished) return fail("301", "");
    if (!k.startsWith("cmi.")) return fail("201", "");
    return ok(cmi[k] ?? "");
  }
  function setValue(k: string, v: unknown): string {
    if (!initialized || finished) return fail("301");
    if (o.readOnly) return fail("403");
    if (typeof k !== "string" || !/^cmi\.[A-Za-z0-9_.]+$/.test(k)) return fail("201");
    if (ro.has(k)) return fail("403");
    const s = String(v ?? "");
    if (k === "cmi.core.lesson_status" && !STATUS_12.has(s)) return fail("405");
    if ((k === "cmi.core.score.raw" || k === "cmi.score.raw") && s !== "" && !/^-?\d+(\.\d+)?$/.test(s)) return fail("405");
    if (k === "cmi.score.scaled" && s !== "" && (!/^-?\d+(\.\d+)?$/.test(s) || Math.abs(Number(s)) > 1)) return fail("405");
    cmi[k] = s; dirty[k] = s;
    return ok();
  }
  async function flush(): Promise<boolean> {
    if (o.readOnly || Object.keys(dirty).length === 0) return true;
    const batch = { ...dirty };
    try { await o.commit(batch); for (const k of Object.keys(batch)) if (dirty[k] === batch[k]) delete dirty[k]; return true; }
    catch { lastError = "101"; return false; }
  }
  const initialize = (_p?: string) => { if (initialized) return fail("101"); initialized = true; return ok(); };
  const commit = (_p?: string) => { if (!initialized || finished) return fail("301"); void flush(); return ok(); };
  const terminate = (_p?: string) => { if (!initialized || finished) return fail("301"); finished = true; void flush(); return ok(); };
  const getLastError = () => lastError;
  const getErrorString = (c: string) => ERR[String(c)] ?? "Unknown error";

  const api12 = {
    LMSInitialize: initialize, LMSFinish: terminate, LMSGetValue: getValue, LMSSetValue: setValue, LMSCommit: commit,
    LMSGetLastError: getLastError, LMSGetErrorString: getErrorString, LMSGetDiagnostic: getErrorString,
  };
  const api2004 = {
    Initialize: initialize, Terminate: terminate, GetValue: getValue, SetValue: setValue, Commit: commit,
    GetLastError: getLastError, GetErrorString: getErrorString, GetDiagnostic: getErrorString,
  };
  return { api12, api2004, flush, snapshot: () => ({ ...cmi }), pending: () => ({ ...dirty }) };
}
