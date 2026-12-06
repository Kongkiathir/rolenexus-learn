# RUS-EdX Roadmap

## Standalone (off Lovable Cloud) — Dec 2026
- [x] Google sign-in uses native Supabase OAuth (`VITE_AUTH_BROKER=lovable` keeps the old broker); Course AI provider configurable via `AI_*` env (Lovable gateway remains the fallback).
- [x] `.env` untracked, `.env.example` added; migration scripts in `scripts/migrate/` (restore script smoke-tested on a local Postgres fixture); guide in docs/MIGRATION.md.
- [x] Build passes outside Lovable (Nitro → Cloudflare Workers); 165/165 unit tests pass (added missing `@testing-library/dom` devDependency). Integration tests not run: need a staging Supabase.
- [x] CLAUDE.md development guide and docs/tor/original-requirements.md (module requirements as originally specified).
- [ ] Restore the database export into the new Supabase project, upload storage files, configure Auth/Google/SMTP, deploy, move rus-edx.site.

## Video resume and lesson progress
- [x] Added private per-user/lesson resume position and merged watched ranges; authenticated functions and authorized RPCs enforce isolation, validation and observer read-only access with test-account audit.
- [x] Restore playback and show watched percentage under video and beside lesson entries; save every 10 seconds, on pause/seek and best-effort on navigation. Seeking alone adds no watched coverage; existing completion rules are unchanged.
- [x] 20 targeted tests passed including live persistence, invalid data, isolated reads, observer/anonymous denial and direct-write protection. Signed-in browser played a 30-second WebM, saved at 6.52 seconds/20%, reloaded to the same position and displayed 20% in the outline with zero page errors. DLTV H264 playback remains subject to the previously recorded sandbox codec limitation.

## DLTV lesson 67029
- [x] Imported original metadata, speaker attribution, cover still and original DLTV HLS into non-demo DLTV-67029; published lesson and free open 1/2569 run (2026-10-29 through 2027-10-29, matching previous imports).
- [x] Verified authenticated course/lesson readback, enrollment RPC, cover and HLS HTTP 200, decoded video frame and playback error state; 12 player/content tests passed. Actual browser playback remains unverified because sandbox Chromium lacks H264/AAC.

## DLTV lesson 58989
- [x] Imported original metadata, speaker attribution, extracted cover and original DLTV HLS into non-demo DLTV-58989; published lesson and open free 1/2569 run with the previous imports' one-year dates. Authenticated RLS writes and enrollment RPC succeeded.
- [x] Verified signed-in course/lesson readback, cover and stream HTTP 200, video frame decoding and unsupported-codec error state. Actual browser playback remains unverified because sandbox Chromium lacks H264/AAC.

## DLTV lesson 108850
- [x] Imported original metadata, speaker attribution, extracted cover and DLTV HLS link into non-demo DLTV-108850; published lesson and open free 1/2569 run, same one-year dates as the previous import. Authenticated RLS writes and enrollment RPC succeeded.
- [x] Verified authenticated course/lesson readback, cover and stream HTTP 200, original video frame decoding and unsupported-codec error state. Actual browser playback remains unverified: sandbox Chromium lacks H264/AAC. No new player or permission logic was added.

## DLTV lesson 66950
- [x] Inspect source metadata and HLS/MP4 responses; preserve DLTV attribution and use an original-video still as cover.
- [x] Create non-demo DLTV-66950 course, published video lesson and open free run through the authenticated committee admin and existing RLS; enrollment RPC succeeded.
- [x] Verify signed-in course/lesson readback and error state; 22 tests passed including live permissions. Stream HTTP 200 and ffmpeg decoding confirmed. Actual browser playback remains unverified: sandbox Chromium lacks both H264 and AAC codecs (MediaSource reports false).

## Course cover focus
- [x] Persist validated cover focus with existing course permissions and immutable request revisions (0046).
- [x] Add nine-position focus selector and live 16:9 preview across upload/edit surfaces and all covers.
- [x] Verify save/readback, invalid and unauthorized changes: 63 targeted tests passed, including 28 live enforcement tests. Browser save/reload, dashboard/catalog crops and management preview checked at 375/768px; zero page errors. Temporary fixtures cleaned; original course focus restored.

## Responsive course covers
- [x] Stabilize 16:9 covers; verified loaded images and no overflow on dashboard, catalog, course detail/edit preview and management form at 375/768/1280px (12 views, zero page errors); 5 targeted tests passed.

## Cover permission regression
- [x] Test upload handler rejection and live storage/course permission matrix with isolated fixtures: 33/33 tests passed; temporary users, courses and files removed.

## Course thumbnails
- [x] Generate and persist subject-specific covers for all four existing courses.
- [x] Add thumbnail upload to course creation/editing, request drafts and instructor course details; show covers in listings/details.
- [x] Verify authenticated save/readback, image validation, learner/anonymous restrictions and targeted tests. Two unrelated legacy catalog tests failed (restricted enrollment and direct passed-status update); see docs/course-thumbnails.md.

## Published OG inspector
- [x] Add a signed-in inspection page for published project URLs with metadata, image preview and actionable errors.
- [x] Verify real published fetch, invalid URLs, metadata validation and navigation; distinguish checks from platform previews (16 tests passed; committee sign-in, real 1200×630 image, invalid-host rejection and zero browser page errors; live page missing og:url/canonical correctly reported).

## Uploaded homepage and share image
- [x] Use the supplied image for the homepage background and a 1200×630 social rendition; preserve existing text and official navigation emblem.
- [x] Check image delivery, matching OG/Twitter metadata, and homepage readability (20% background opacity, image HTTP 200, routing test passed, zero browser errors, build OK); changes reach live site on next publish.

## Social share image and browser icon
- [x] Compose a 1200×630 university-branded OG image with unchanged official emblem and Sarabun; wire homepage social metadata and refresh browser icons (78 KB JPEG, 64px PNG plus multi-size ICO).
- [x] Inspect image clarity, verify delivered metadata/assets in the browser and note publishing requirement (homepage OG/Twitter match, assets HTTP 200, no root image override, zero browser errors; live site requires next publish).

## Test-account audit log
- [x] Persist verified sign-in sessions and label test-account mutations server-side, including tables without existing audit coverage (service-role attribution limits documented in docs/test-account-audit.md).
- [x] Add admin filters/details; verify real sign-in and data-change readback, unauthorized access and immutability tests (60/60 targeted tests passed; committee-account browser verification passed).

## Authenticated system-name role audit
- [x] Inspect all 29 protected content-route patterns in Thai/English for Admin, Instructor, Learner and Observer using isolated test accounts (386 recorded page/tab/menu states; zero prohibited-name matches).
- [x] Record coverage and limits in docs/system-name-role-audit.md; no presentation issues reproduced; temporary test-data cleanup confirmed.

## Committee test admin account
- [x] Create a dedicated DEMO root admin account with a generated password using the existing authorization model; record provisioning audit.
- [x] Verify real password sign-in, admin access, sign-out and invalid-password rejection; provide private credentials.

## Remove external learning-platform name from presentation
- [x] Replace Thai/English visible references, metadata, help text and dynamic service labels without changing integrations or permissions.
- [x] Check public screens and help tabs, inspect authenticated presentation paths, and run relevant regression tests.
- [x] Verify authenticated admin integration and operations tabs in the browser using the requested committee test account.

## Complete Thai DOCX user manual
- [x] Inventory all roles and screens from actual project code; distinguish external blockers and provisional policies.
- [x] Generate branded, detailed Word manual with procedures, permissions, troubleshooting and technical appendices.
- [x] Render and inspect all 59 pages; validate DOCX and deliver `RUS-EdX_User_Manual_All_Roles_v1.docx` in Files.

## Remaining-page WCAG AA role audit
- [x] Check previously unaudited content pages and populated detail states with isolated Admin, Instructor, Learner and Observer accounts (235 axe-core runs, including public states).
- [x] Check for reproduced contrast failures (zero failing/incomplete nodes; no additional color changes needed).
- [x] Record per-role results and limits in docs/wcag-remaining-role-audit.md; 23/23 regression tests passed and temporary-data cleanup verified.

## WCAG contrast audit
- [x] Run axe-core color-contrast checks on public and authenticated screens.
- [x] Correct white-on-white minimum-enrollment warning and faded message/region labels.
- [x] Repeat contrast checks including hover, breadcrumb and status samples; remove temporary audit account and record actual evidence in docs/wcag-contrast-audit.md (zero contrast violations in checked states; 12/12 regression tests).

## Detail-page role and viewport audit
- [x] Check course, lesson, quiz/attempt and gradebook with temporary instructor, learner and observer accounts at 1920, 768 and 375px.
- [x] Fix reproduced issues, run relevant regression tests and repeat browser checks (66 views without page overflow; 39/39 tests passed).
- [x] Remove temporary test accounts/data and record actual evidence in docs/detail-page-audit.md.

## Module 1 — Identity & Access (done)
- [x] Sign up / sign in / email verification / password reset (real auth)
- [x] Profile page
- [x] MFA (TOTP), enforced server-side once enrolled
- [x] Roles: Admin, Instructor, Learner, Observer — scoped by faculty and course
- [x] Instructor own courses only; learner enrolled courses only; observer read-only
- [x] Signup approval: auto / manual review setting
- [ ] CAPTCHA enforcement — blocked: needs Turnstile site key + secret key
- [x] Suspend / restore / delete account with reason + audit log
- [x] Guest Preview: admin-set public content + session limits
- [x] Merge verified-owner guest history on sign-in (never other sessions)
- [ ] ThaID live login — blocked: needs DOPA approval + credentials (adapter ready, shown as DEMO)
- [x] Tests: cross-faculty user, cross-course instructor, observer direct write API

## Module 2 — Catalog structure (done)
- [x] Faculties/units: name, logo, color, theme, faculty admins
- [x] Course Definition vs Course Run (multiple terms)
- [x] Curriculum / course set / Micro Module, many-to-many with courses
- [x] Free / paid / restricted access
- [x] Pass rules: all required + N electives; course + program progress
- [x] Instructor sees programs containing their course
- [x] Learning Path with cycle prevention
- [ ] Paid enrollment — blocked: payment provider credentials
- [ ] Automatic course progress from Open edX — blocked: Open edX URL + OAuth client (progress set by instructors for now)

## Later modules
- [ ] Open edX adapter (needs Open edX URL + OAuth client)
- [ ] Registrar, Payment, Email, LINE, AI adapters (needs credentials)
- [ ] Reports / dashboards
- [x] Module 3: course-opening request workflow, provisioning jobs (Open edX credentials pending)
- [x] Module 4: catalog filters, Coming Soon, interests, enrollment rules, notifications, suspend/cancel, refund jobs (email + payment gateway pending)
- [x] Module 8: question bank, versioned random quizzes, server-timed attempts, item analysis, assignments + rubric
- [x] Module 7: course workspace, chapters/lessons gating, access expiry, video/PDF/SCORM players, notes/bookmarks/annotations, xAPI queue, live sessions
- [ ] Open edX Studio sync — blocked: LMS URL + OAuth client
- [ ] Video transcoding (HLS) — blocked: transcoder provider + credentials
- [ ] xAPI LRS delivery — blocked: LRS endpoint + credentials
- [ ] Zoom/Meet meetings & recording access — blocked: OAuth apps
- [x] Module 6: orders, pricing/coupons/bundles, verified-webhook payments, tax-invoice receipts, refunds, ledger, reconciliation, revenue dashboard
- [ ] Real payment gateway (PromptPay/card) — blocked: university to choose provider + sandbox keys
- [ ] Receipt email — blocked: email sending not enabled yet (in-app notice works)
- [ ] Seller tax ID/address on tax invoices — blocked: university to supply real values
- [x] Module 5: transactional enrollment, waitlist, reservations, late-payment policy, overrides, transfers (payment gateway webhook secret pending)
- [x] Module 9: gradebook (components 100%, A–F/S/U, absolute/curve), Excel import with validation, certification workflow, published-only learner view, versioned post-publish changes with approver, appeals with evidence/timeline, registrar CSV/Excel export, import/export jobs
- [ ] Registrar API push — blocked: registrar URL/key and official file spec
- [ ] Confirm grading cutoffs / appeal window / student ID field — blocked: university regulations

## Course cover descriptions
- [x] Persist descriptions with existing course permissions and request revisions.
- [x] Add editing fields, alt text on all covers; 63 tests passed, authenticated save/reload and dashboard/catalog verified; original restored.
