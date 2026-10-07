// Open edX course creation. Server-only: reads secrets from process.env.
export interface OpenEdxConfig {
  lmsUrl?: string | undefined;
  studioUrl?: string | undefined;
  clientId?: string | undefined;
  clientSecret?: string | undefined;
  org?: string | undefined;
}

export interface ProvisionData {
  code: string;
  title_th: string;
  title_en: string;
  term: string;
  start_date: string;
  end_date: string;
}

export type ProvisionResult = { ok: true; externalId: string } | { ok: false; error: string };

export function readOpenEdxConfig(): OpenEdxConfig {
  return {
    lmsUrl: process.env["OPENEDX_BASE_URL"],
    studioUrl: process.env["OPENEDX_STUDIO_URL"],
    clientId: process.env["OPENEDX_CLIENT_ID"],
    clientSecret: process.env["OPENEDX_CLIENT_SECRET"],
    org: process.env["OPENEDX_ORG"],
  };
}

/** Run id such as "2569T1" from term "1/2569". */
export function runKey(term: string): string {
  const [t, y] = term.split("/");
  return `${y}T${t}`;
}

export async function provisionOpenEdx(cfg: OpenEdxConfig, d: ProvisionData, f: typeof fetch = fetch): Promise<ProvisionResult> {
  const missing = (["lmsUrl", "studioUrl", "clientId", "clientSecret", "org"] as const).filter((k) => !cfg[k]);
  if (missing.length) return { ok: false, error: `Open edX not configured (missing: ${missing.join(", ")})` };
  try {
    const tokRes = await f(`${cfg.lmsUrl!.replace(/\/$/, "")}/oauth2/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: cfg.clientId!, client_secret: cfg.clientSecret!, token_type: "jwt" }),
    });
    if (!tokRes.ok) return { ok: false, error: `Open edX token request failed (HTTP ${tokRes.status})` };
    const tok = (await tokRes.json()) as { access_token?: string };
    if (!tok.access_token) return { ok: false, error: "Open edX token response had no access_token" };

    const res = await f(`${cfg.studioUrl!.replace(/\/$/, "")}/api/v1/course_runs/`, {
      method: "POST",
      headers: { Authorization: `JWT ${tok.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${d.title_th} / ${d.title_en}`,
        org: cfg.org,
        number: d.code,
        run: runKey(d.term),
        schedule: { start: `${d.start_date}T00:00:00Z`, end: `${d.end_date}T23:59:59Z` },
        pacing_type: "instructor_paced",
        team: [],
      }),
    });
    if (!res.ok) return { ok: false, error: `Open edX course creation failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}` };
    const body = (await res.json()) as { id?: string };
    if (!body.id) return { ok: false, error: "Open edX response had no course id" };
    return { ok: true, externalId: body.id };
  } catch (e) {
    return { ok: false, error: `Open edX unreachable: ${e instanceof Error ? e.message : String(e)}` };
  }
}
