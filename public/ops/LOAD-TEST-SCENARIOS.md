# RUS-EdX load-test scenarios

Run from an external test machine with k6 (`k6-rusedx.js`). Upload the summary JSON it writes to Operations Console › Load tests.
Only uploaded results from real runs are shown.

| Scenario | What a virtual user does | Mix in `mixed` |
|---|---|---|
| browse_catalog | Opens the home page and the course catalog, then waits 2–5 s | 50% |
| learn_lesson | Opens a lesson, sends an activity heartbeat and one progress event, then waits 5–15 s | 40% |
| quiz_attempt | Opens a quiz (with a test account), then waits 10–20 s | 10% |

## Targets
- **Confirmed:** 100, 150 and 300 concurrent users. Each run ramps up for 3 min, holds for 10 min (`HOLD`), then ramps down for 2 min.
- **Waiting for confirmation:** 10,000 concurrent users. Needs distributed k6 and a production-sized environment. Results are labelled "รอยืนยัน" (waiting for confirmation) and kept apart from the confirmed targets.

## Default thresholds (proposed)
- Error rate below 1%
- p95 latency below 2,000 ms

## Preparation
1. Use test accounts only (`@test.invalid`), enrolled in a test run. Do not use real learners.
2. Create `tokens.json`: `[{"access_token":"...","lesson_id":"...","quiz_id":"..."}]`
3. Keep `rusedx-agent.sh sample` running on every server so CPU and RAM peaks are matched to the test window.
4. Tell the hosting provider before running 300+ users, so the load isn't treated as an attack.
