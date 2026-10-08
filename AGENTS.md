<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Authorization = Postgres RLS + SECURITY DEFINER helpers (`session_ok`, `can_view_course`, `can_teach_course`, `is_faculty_admin`, `course_faculty`…); UI checks are cosmetic. Why: direct API calls must be blocked; helpers avoid RLS recursion.
- Roles live in `user_roles` scoped by faculty_id OR course_id (faculty covers its courses). Why: no privilege data on profiles.
- Account status only via `admin_set_account_status` (reason) + auth ban. Audit rows come from triggers (`auth.uid()`); service-role writes add their own audit row. Why: unforgeable audit.
- Guest tables have no policies; reached only via server fns with hashed httpOnly cookie token. Why: never merge another session's history.
- Integration status changes only via `checkStatusChange`; VERIFIED needs a real health check. Why: never claim unverified connections.
- Demo/seed rows carry `is_demo` + DEMO badge and are the only rows exempt from retention/immutability; tests use `@test.invalid` users and clean up. Live tests: `src/test/*.integration.test.ts`.
- Catalog: `courses` = definition, `course_runs` = term offering. Enrollment only via `enroll_in_run` (window, prerequisites, Early Bird, server `now()`; UI shows Asia/Bangkok). Why: one server-side rule place.
- Program progress only via `program_progress()`; path cycles blocked by `prevent_path_cycle`.
- Course requests change only via `request_transition()`; revisions immutable; history undeletable before `retention_until`. Why: one authority, retention holds.
- Open edX provisioning: `runProvisioning` → `provisioning_claim/finish` (service role); runs can't open until success. Why: never show unready courses.
- Run suspend/cancel rules live in `guard_run_status`/`after_run_status` triggers. Why: every write path obeys them.
- Notifications go through `notification_jobs` (dedupe, tracked status; email `skipped` until connected). Why: traceable, honest delivery.
- Seat decisions lock the course_runs row FOR UPDATE in one SECURITY DEFINER fn; seats = confirmed + active unexpired `seat_reservations`; one `run_enrollments` row per (run,user), waitlist by `waitlist_seq`. Why: no overselling, fair order.
- Money: prices/discounts/VAT only in `compute_pricing()` (client never sends amounts); orders become paid only via `order_payment_confirm` from a signature-verified webhook (`payment-gateway.server.ts`), amount must match, idempotent by event_id/gateway_ref, mismatches to `suspense`. Why: redirects are never proof.
- Revenue comes only from append-only, balanced `ledger_entries`; refunds reverse it only when a verified gateway result marks the refund job succeeded. Why: auditable money trail.
- `demo` gateway is an admin-only simulator: results is_demo, DEMO receipt series, excluded from reports by default. Why: test without faking real money.
- Content: lesson visibility only via `lesson_lock_reason`/`can_view_lesson` (draft, release_at, prerequisite, `access_expires_at` from run `access_days`). `content_source='openedx'` = Studio owns structure, one-way sync (`syncFromStudio`); `guard_studio_owned` (security invoker) blocks portal edits. Why: one owner, no two-way conflicts.
- SCORM files are served same-origin by `/api/public/scorm/$token/$` with HMAC launch tokens; attempts persist only via `scorm_commit`. Transcode/xAPI/Zoom/Meet statuses change only from real provider results. Why: never fake ready/sent states.
- Assessments: learners never read `questions`; attempts go only through `start_attempt`/`attempt_state`/`save_answers` (server deadline + 30 s grace, snapshot with keys stays server-side, keys/scores per `quiz_released`). Expired attempts finalize lazily on next access (no polling job). Why: keys never reach the browser early; one timing authority.
- Grades: gradebook writes only via `gb_*` SECURITY DEFINER RPCs (tables are SELECT-only to clients); `gb_compute` is the single grading formula; certifier (faculty admin) ≠ submitter/requester; `official_grades` append-only versions (demo runs deletable). Why: one authority, separation of duties, auditable amendments.
- Grade import/export/registrar jobs: every run writes a `grade_jobs` row with real counts; registrar push jobs are closed only by server code (service role `gb_finish_job`) from the real HTTP result. Why: never report unsent data as sent.
- Course AI is RAG only: sources are teacher-approved `ai_sources` → `ai_chunks` (server-only, no client policies); retrieval only via `ai_match` (as the user: course permission + `can_view_lesson`), gating via `ai_gate` (enabled/rate/budget); answers must cite retrieved passages or are refused; question bank/answer keys never ingested; AI drafts become content only via `ai_decide_draft`. Fine-tuning is a separate disabled adapter (`fine-tune.server.ts`). Why: grounded, permission-safe answers; never conflate RAG with fine-tuning.
- Certificates: issued only via `issue_certificate`/`reissue_certificate`/`revoke_certificate` (eligibility = current passing official grade in a PUBLISHED gradebook; one valid per user+kind+ref by partial unique index + advisory lock); each certificate stores a template snapshot so later template edits never alter issued ones; public data only via `verify_certificate`/`public_collection` (no email/ids). PDFs are rendered in the browser from the record (embedded subset Thai font — subset mode is required so GSUB mark variants get widths); signature images are pictures only, no cryptographic signing (`pdf_signing` adapter disabled). Why: server-side eligibility, no duplicates, honest signing status.
