# Test-account audit log

## Scope and implementation
- `0042_test_account_audit.sql`: audit actor snapshots (`actor_is_test`, `actor_label`), unique source-event IDs, recursive structured-data redaction, immutable history, and test-only INSERT/UPDATE/DELETE triggers for public tables without existing operation coverage.
- `0043_capture_test_auth_sessions.sql`: successful test-account Auth session creation is recorded directly in a database trigger. Browser delivery is not required. `capture_test_signins` provides idempotent recovery from real sessions, not a client claim about a login.
- Test identity means `profiles.is_demo` on the actor, not the affected record. Identity is retained in the audit row after the temporary account is removed.
- Existing audit triggers continue recording normal mutations. New fallback triggers run only for a verified test actor (`auth.uid()`); existing service-role audit inserts are stamped from their explicit actor ID.
- Integration status changes now use the verified user's database client and the existing RLS/trigger in one transaction, instead of a service-role update followed by a separate audit insert.
- Admin → บันทึกการตรวจสอบ / Audit log: defaults to test accounts, supports sign-in/data-change filters, actor-name search, pagination, Bangkok timestamps, DEMO labels and expandable before/after data.
- History cannot be updated or deleted through the application, including service-role REST writes. Audit evidence is deliberately retained after test fixture cleanup.

## Verification
Final targeted run: `bunx vitest run src/test/rules.test.ts src/test/ops-rules.test.ts src/test/audit.integration.test.ts src/test/access.integration.test.ts` — **60/60 passed**.

Live audit tests verify:
1. A real successful login persists without a browser event report, with no password/access/refresh tokens in the event.
2. Repeated session recovery does not duplicate events; unauthenticated access and forged inserts are rejected; learner reads return no audit rows.
3. Profile updates preserve attributed before/after values and produce one event with the existing audit trigger.
4. Previously unaudited notification-preference INSERT/UPDATE operations are captured; nested secrets and assessment keys are redacted.
5. Service-role UPDATE/DELETE of audit history is rejected and original history remains unchanged.

Browser verification used the existing committee account through password login at 1280×1800. Sign-in filter, actor search, data-change filter and expanded session details succeeded; zero page errors and no prohibited external-platform name in visible text. Evidence: `/tmp/browser/test-account-audit/signins.png`, `changes.png` (temporary sandbox evidence).

## Limits
- SIGN_IN represents successful Auth session creation, not failed password attempts, token refreshes, logout or a later MFA upgrade.
- Recovery imports available test-user sessions from the configured deployment cutoff; it does not reconstruct unavailable historical sessions or invent earlier login events.
- Database operations using a user JWT are attributed by `auth.uid()`. Service-role operations have no user JWT: their existing explicit actor-bearing audit entries are labelled, but this change does not globally make every external/background service write actor-attributed or transactional.
- Redaction removes structured credential/token/key fields recursively; free-form notes are not a safe place to store credentials.
- No broad new responsive or WCAG certification is claimed for this audit view; the reviewed browser evidence is desktop only.