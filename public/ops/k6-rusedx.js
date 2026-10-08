// RUS-EdX load test for k6 (https://k6.io) — run from an EXTERNAL test machine, never from the portal.
//
//   k6 run -e BASE=https://rus-edx.site -e API=<backend url> -e ANON=<publishable key> \
//          -e SCENARIO=mixed -e TARGET=100 -e TOKENS=tokens.json k6-rusedx.js
//
// SCENARIO: browse_catalog | learn_lesson | quiz_attempt | mixed
// TARGET:   100 | 150 | 300 (confirmed targets)   10000 (pending customer confirmation — needs a distributed k6 setup)
// TOKENS:   JSON array of { access_token, lesson_id, quiz_id? } for TEST accounts (@test.invalid) enrolled in a test run.
// Output:   rusedx-summary-<scenario>-<target>.json  → upload it in Operations Console › Load tests.
// Keep the host agent running during the test so CPU/RAM peaks are matched to the run window.
import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const BASE = __ENV.BASE, API = __ENV.API, ANON = __ENV.ANON;
const SCENARIO = __ENV.SCENARIO || "mixed";
const TARGET = Number(__ENV.TARGET || 100);
const HOLD = __ENV.HOLD || "10m";
const STARTED = new Date().toISOString();
const tokens = new SharedArray("tokens", () => (__ENV.TOKENS ? JSON.parse(open(__ENV.TOKENS)) : []));

export const options = {
  scenarios: {
    load: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [{ duration: "3m", target: TARGET }, { duration: HOLD, target: TARGET }, { duration: "2m", target: 0 }],
      gracefulRampDown: "30s",
    },
  },
  thresholds: { http_req_failed: ["rate<0.01"], http_req_duration: ["p(95)<2000"] },
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
};

const rest = (path, token, body) => {
  const h = { apikey: ANON, "Content-Type": "application/json", Authorization: `Bearer ${token || ANON}` };
  return body ? http.post(`${API}${path}`, JSON.stringify(body), { headers: h }) : http.get(`${API}${path}`, { headers: h });
};
const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === "x" ? r : (r & 3) | 8).toString(16); });

function browse() {
  check(http.get(`${BASE}/`), { "home 200": (r) => r.status === 200 });
  check(rest("/rest/v1/rpc/catalog_courses", null, {}), { "catalog ok": (r) => r.status === 200 });
  sleep(2 + Math.random() * 3);
}
function learn() {
  if (!tokens.length) return browse();
  const t = tokens[__VU % tokens.length];
  check(rest(`/rest/v1/lessons?id=eq.${t.lesson_id}&select=id,title_th,kind`, t.access_token), { "lesson ok": (r) => r.status === 200 });
  check(rest("/rest/v1/rpc/learning_heartbeat", t.access_token, { _session: uuid(), _lesson: t.lesson_id, _visible: true, _active: true }), { "heartbeat ok": (r) => r.status === 200 || r.status === 204 });
  check(rest("/rest/v1/rpc/record_learning_events", t.access_token, { _events: [{ event_id: uuid(), lesson_id: t.lesson_id, event_type: "lesson_open", client_time: new Date().toISOString(), detail: { loadtest: true } }] }), { "events ok": (r) => r.status === 200 });
  sleep(5 + Math.random() * 10);
}
function quiz() {
  const t = tokens.length ? tokens[__VU % tokens.length] : null;
  if (!t || !t.quiz_id) return learn();
  check(rest(`/rest/v1/quizzes?id=eq.${t.quiz_id}&select=id,title`, t.access_token), { "quiz ok": (r) => r.status === 200 });
  sleep(10 + Math.random() * 10);
}

export default function () {
  if (SCENARIO === "browse_catalog") return browse();
  if (SCENARIO === "learn_lesson") return learn();
  if (SCENARIO === "quiz_attempt") return quiz();
  const x = Math.random();
  return x < 0.5 ? browse() : x < 0.9 ? learn() : quiz();
}

export function handleSummary(data) {
  data.rusedx = { scenario: SCENARIO, target_users: TARGET, started_at: STARTED, base: BASE };
  return { [`rusedx-summary-${SCENARIO}-${TARGET}.json`]: JSON.stringify(data, null, 1), stdout: `\nSummary written to rusedx-summary-${SCENARIO}-${TARGET}.json\n` };
}
