# WCAG contrast audit — 2026-10-08

## Method and scope
- Accessibility review using axe-core 4.10.3 `color-contrast` (WCAG 2.1 AA, SC 1.4.3), Chromium at 1280 × 1800.
- Public screens: `/`, `/auth`, `/help`. Authenticated screens: `/dashboard`, `/catalog`, `/manage`, `/requests`, `/my-grades`, `/orders`, `/finance`, `/announcements`, `/analytics`, `/reports`, `/certificates`, `/profile`, `/admin`, `/ops`, `/training`, `/help`, `/offline`.
- Authenticated checks used a temporary `@test.invalid` DEMO admin account, deleted after checks; verified no profile remained. No production course, enrollment, payment, or message was changed.

## Findings and corrections
- Minimum-enrollment warning in `RunAdminPanel`: white foreground on white card (1:1). Changed to semantic warning text (#C2410C on white: passes normal-text AA).
- Course AI timestamp: removed reduced text opacity, using foreground on gold/muted surfaces.
- Chat sender/time: removed reduced text opacity, using foreground on gold/muted surfaces.
- Region labels: removed whole-tile opacity that faded text with the background. Counts and suppression labels unchanged.
- Existing dark-on-gold buttons and status palettes retained. Primary normal ratio: 6.18:1; hover: 4.51:1. Breadcrumb text retained.

## Actual results
- Before/after authenticated checks: zero color-contrast violations on 17 screens; after checks included the executive analytics tab. Some screens have empty states; this is not evidence for every populated workflow.
- Public checks: zero violations. Home gradient produced five incomplete results; resolved with WCAG sRGB luminance calculations against all three gradient endpoint colors. Minimum ratio: 7.05:1 for muted text and 13.69:1 for foreground.
- Browser-mounted actual Button, Badge and Breadcrumb primitives: zero violations/incomplete results in normal state and each of six button hover states. Samples included corrected warning, message metadata, and suppressed/non-suppressed region labels. Samples were browser-only, not shipped in the app.
- Inspected screenshots of page, controls and analytics. No contrast issues found in inspected corrected samples.
- Relevant regression tests: `app-routing.test.tsx` and `content-rules.test.ts`, 12/12 passed. No analytics-rules test file exists; it was not counted as a passing test.
- Latest preview build: OK at 08:32:24 UTC.

## Limits
This is a text-contrast audit, not full WCAG certification. Browser-only samples verify colors but do not establish end-to-end warning/chat/AI workflows. All role-specific detail pages, dialogs, charts, disabled controls, and alternative viewport sizes were not exhaustively audited in this turn. Existing gold-hover heading on `/auth` is large bold text and passes the applicable 3:1 criterion. Disabled controls are exempt from SC 1.4.3. University logo artwork was not recolored.