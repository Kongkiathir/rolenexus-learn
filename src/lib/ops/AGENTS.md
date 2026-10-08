## Operations console rules
- Telemetry, backup results and host logs enter only via `/api/public/ops/ingest` (per-agent bearer token, sha256-hashed) → `ops_ingest` (service role). The portal never synthesises metrics; missing/stale data renders as unknown. Why: the dashboard must reflect real hosts only.
- Alerts are opened/resolved only by `ops_evaluate` (on ingest + hourly cron); delivery statuses come from the real LINE API response or `not_configured`. Why: honest alerting.
- `system_logs` are append-only with a retention hold (≥90 days); only `test:` keyed rows (demo/test accounts) are exempt. Why: audit evidence.
- Restore drills only via `record_restore_drill` (admin, evidence files in private `ops-evidence`, RTO/RPO computed in the DB). Load-test numbers come only from k6 summaries parsed server-side (`uploadLoadTest`); targets above 300 users are tier `pending_confirmation`. Why: report only real runs.
