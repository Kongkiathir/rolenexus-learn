// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createScormRuntime } from "@/lib/scorm-runtime";
import { parseManifest, safePath } from "@/lib/scorm-manifest";
import { classifyUpload, EXTERNAL_KEY_RE, fmtTimestamp } from "@/lib/content-rules";
import { makeScormToken, readScormToken } from "@/lib/content.server";

const learner = { id: "u1", name: "ผู้เรียน" };

describe("SCORM runtime", () => {
  it("1.2: initialise, set, commit only changed values", async () => {
    const commits: Record<string, string>[] = [];
    const rt = createScormRuntime({ version: "1.2", saved: {}, learner, commit: async (c) => { commits.push(c); } });
    expect(rt.api12.LMSGetValue("cmi.core.lesson_status")).toBe("");
    expect(rt.api12.LMSGetLastError()).toBe("301");
    expect(rt.api12.LMSInitialize("")).toBe("true");
    expect(rt.api12.LMSGetValue("cmi.core.entry")).toBe("ab-initio");
    expect(rt.api12.LMSSetValue("cmi.core.lesson_status", "completed")).toBe("true");
    expect(rt.api12.LMSSetValue("cmi.core.score.raw", "85")).toBe("true");
    await rt.flush();
    expect(commits).toEqual([{ "cmi.core.lesson_status": "completed", "cmi.core.score.raw": "85" }]);
  });
  it("rejects read-only, bad status and bad score", () => {
    const rt = createScormRuntime({ version: "1.2", saved: {}, learner, commit: async () => {} });
    rt.api12.LMSInitialize("");
    expect(rt.api12.LMSSetValue("cmi.core.student_id", "x")).toBe("false");
    expect(rt.api12.LMSGetLastError()).toBe("403");
    expect(rt.api12.LMSSetValue("cmi.core.lesson_status", "done")).toBe("false");
    expect(rt.api12.LMSSetValue("cmi.core.score.raw", "abc")).toBe("false");
  });
  it("2004: resumes with saved location and suspend data", () => {
    const rt = createScormRuntime({ version: "2004", saved: { "cmi.location": "page-3", "cmi.suspend_data": "abc" }, learner, commit: async () => {} });
    rt.api2004.Initialize("");
    expect(rt.api2004.GetValue("cmi.entry")).toBe("resume");
    expect(rt.api2004.GetValue("cmi.location")).toBe("page-3");
    expect(rt.api2004.SetValue("cmi.score.scaled", "1.5")).toBe("false");
  });
  it("read-only (observer) runtime refuses writes", () => {
    const rt = createScormRuntime({ version: "2004", saved: {}, learner, readOnly: true, commit: async () => {} });
    rt.api2004.Initialize("");
    expect(rt.api2004.SetValue("cmi.location", "x")).toBe("false");
  });
});

describe("SCORM manifest", () => {
  it("detects 1.2 and launch file", () => {
    const m = parseManifest(`<manifest><metadata><schemaversion>1.2</schemaversion></metadata><organizations><organization><title>Intro</title></organization></organizations><resources><resource identifier="r1" type="webcontent" adlcp:scormtype="sco" href="index.html"/></resources></manifest>`);
    expect(m).toEqual({ version: "1.2", title: "Intro", launch: "index.html" });
  });
  it("detects 2004", () => {
    const m = parseManifest(`<manifest><metadata><schemaversion>2004 4th Edition</schemaversion></metadata><resources><resource adlcp:scormType="sco" href="content/start.html?x=1"/></resources></manifest>`);
    expect(m.version).toBe("2004");
    expect(m.launch).toBe("content/start.html");
  });
  it("rejects path traversal", () => {
    expect(() => safePath("../etc/passwd")).toThrow();
    expect(() => parseManifest(`<manifest><resources><resource scormtype="sco" href="../x.html"/></resources></manifest>`)).toThrow();
  });
});

describe("workspace rules", () => {
  it("external course key format", () => {
    expect(EXTERNAL_KEY_RE.test("course-v1:RUS+CS101+2026_T1")).toBe(true);
    expect(EXTERNAL_KEY_RE.test("CS101")).toBe(false);
  });
  it("accepts only MP4/MOV/PDF/zip within limits", () => {
    expect(classifyUpload({ name: "a.MOV", type: "video/quicktime", size: 10 })).toEqual({ kind: "video" });
    expect(classifyUpload({ name: "a.pdf", type: "application/pdf", size: 60 * 1024 * 1024 })).toEqual({ error: "file_too_large" });
    expect(classifyUpload({ name: "a.exe", type: "", size: 10 })).toEqual({ error: "unsupported_type" });
  });
  it("timestamps", () => { expect(fmtTimestamp(75)).toBe("1:15"); expect(fmtTimestamp(3725)).toBe("1:02:05"); });
});

describe("SCORM launch token", () => {
  const prev = process.env["SCORM_LAUNCH_SECRET"];
  afterEach(() => { if (prev === undefined) delete process.env["SCORM_LAUNCH_SECRET"]; else process.env["SCORM_LAUNCH_SECRET"] = prev; });
  it("round-trips and rejects tampering or expiry", () => {
    process.env["SCORM_LAUNCH_SECRET"] = "unit-secret";
    const t = makeScormToken("pkg", "user");
    expect(readScormToken(t)).toEqual({ pkgId: "pkg", uid: "user" });
    expect(readScormToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(readScormToken(makeScormToken("pkg", "user", -10))).toBeNull();
  });
});
