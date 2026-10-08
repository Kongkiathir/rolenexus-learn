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
- Authorization lives in Postgres RLS + SECURITY DEFINER helpers (`session_ok`, `can_view_course`, `can_teach_course`, `can_submit_course`); UI checks are cosmetic only. Why: direct API calls must be blocked.
- Roles live in `user_roles` with optional faculty_id OR course_id scope; faculty scope covers all its courses. Why: one table, no privilege data on profiles.
- Account status changes go only through `admin_set_account_status` (reason required) plus auth ban in `setAccountStatus`. Why: consistent audit + sign-in block.
- Audit rows are written by triggers using `auth.uid()`; service-role writes must insert their own audit row with actor_id. Why: no user can forge audit entries.
- Guest tables have no RLS policies and are reached only via server functions; ownership = httpOnly cookie token (hashed in DB). Why: never merge another session's history.
- Integration status (DEMO/SANDBOX/CONNECTED/VERIFIED) is changed only via server fn using `checkStatusChange`; VERIFIED requires a real health check. Why: never claim an unverified connection.
- Demo/seed data carries `is_demo = true` and a DEMO badge; tests create `@test.invalid` users and delete them. Why: keep test data apart from live data.
- Live permission tests: `src/test/access.integration.test.ts` (runs against the real backend; skipped without server env).
- Catalog: `courses` = Course Definition, `course_runs` = per-term offering; enrollment only via `enroll_in_run` (checks open/paid/restricted/observer). Why: rules enforced in one server-side place.
- Faculty admins act through `is_faculty_admin(uid, faculty)`; cross-table policy lookups use SECURITY DEFINER helpers (`program_faculty`, `path_faculty`, `course_faculty`). Why: avoids RLS recursion between programs and program_courses.
- Program pass/progress is computed only by `program_progress()`; learning-path cycles are blocked by the `prevent_path_cycle` trigger. Why: single source of truth, safe against direct API writes.
- Course-opening request status changes only via `request_transition()` (role, faculty scope, self-approval and reason checks inside); submitted data is snapshotted in immutable `course_request_revisions`. Why: one server-side authority and diffable history.
- Request history (requests/revisions/events) is undeletable before `retention_until` (trigger; only is_demo rows exempt). Why: retention policy must hold even for service-role code.
- Open edX provisioning runs only through `runProvisioning` (admin) → `provisioning_claim`/`provisioning_finish` (service-role only); courses stay `lifecycle='provisioning'` and runs cannot open until success. Why: never show a course as ready before it really exists.
- Enrollment window, prerequisites and Early Bird price are enforced in `enroll_in_run` using server `now()`; UI shows times in Asia/Bangkok only. Why: client clocks can't bypass rules.
- Run suspend/cancel rules (reason required, cancel is final, notify enrollees, refund jobs) live in `guard_run_status`/`after_run_status` triggers, so every write path obeys them. Why: faculty admins can write runs directly.
- Notifications go through `notification_jobs` (dedupe key, tracked status; email rows `skipped` until the adapter is connected); an hourly pg_cron `run_notification_tick` queues closing reminders and retries. Why: delivery must be traceable and honest.
- Refund job final status may only come from a verified gateway result; `submitRefund` records failed attempts while no gateway is connected. Why: never claim a refund that didn't happen.
- Every seat decision (enroll, waitlist promotion, override, transfer, payment) locks the course_runs row FOR UPDATE inside one SECURITY DEFINER function; seats = confirmed + unexpired active `seat_reservations`. Why: concurrent requests can never oversell a run.
- One `run_enrollments` row per (run,user) carries status pending/confirmed/waitlisted/ineligible/withdrawn/cancelled; waitlist order = `waitlist_seq`, freed seats go to the queue before newcomers. Why: no duplicates, fair ordering.
- Paid seats are time-limited `seat_reservations`; payment results enter only via `payment_confirm` (service role, idempotent by gateway_ref) applying the `late_payment_policy` setting. Why: separate held seats from confirmed enrollments.
- Prices, Bundle/coupon discounts, VAT and fee estimates are computed only in `compute_pricing()` (via `preview_order`/`create_order`); the client never sends amounts. Why: one server-side price authority.
- An order becomes paid only through `order_payment_confirm` (service role) called from a signature-verified gateway webhook (`processGatewayWebhook`); amount+currency must equal the order, idempotent by (gateway,event_id) and (gateway,gateway_ref); mismatches/duplicates go to `suspense`. Why: redirects are never proof of payment.
- Revenue figures come only from the append-only double-entry `ledger_entries` (balanced per entry_group; only is_demo rows deletable); unpaid orders never touch the ledger. Why: auditable money trail and reconciliation.
- Refunds: learners request via `request_refund` (policy in `refund_policy` setting), faculty/central approve via `review_refund`; ledger reversal happens only when a verified gateway refund result marks the refund job succeeded (`after_refund_job`). Why: never book a refund that didn't happen.
- Payment gateways are adapters in `payment-gateway.server.ts`; the `demo` adapter is an admin-only simulator whose results are is_demo, use the DEMO receipt series and are excluded from reports by default. Why: test end-to-end without faking real money or official receipt numbers.
