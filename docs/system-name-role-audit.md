# Authenticated system-name audit — 2026-10-08

## Scope and method
- Real password sign-in through `/auth` for four isolated active DEMO accounts; no committee account changes.
- Chromium at 1280 × 1800, Thai and English language selections. This is a naming audit, not a complete translation or security audit.
- Checked rendered body, visible accessibility labels/tooltips/placeholders/image alt text, document title and description/Open Graph/Twitter metadata for the prohibited external platform name, case-insensitive with spaces, hyphens or underscores. Confirmed `RUS-EdX` remained visible.
- Opened enabled tabs on Admin, Operations, Workspace, Assessments, Gradebook, Community, Finance, Certificates and Training; opened the navigation menu in both languages.
- Each role visited all 29 protected content-route patterns. Counts below include initial pages, selected tabs and navigation states; they are not counts of distinct pages.

## Results
| Role | Protected route patterns | Checked states | Prohibited-name matches | Missing RUS-EdX | Browser page errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Admin | 29 | 146 | 0 | 0 | 0 |
| Instructor | 29 | 98 | 0 | 0 | 0 |
| Learner | 29 | 70 | 0 | 0 | 0 |
| Observer | 29 | 72 | 0 | 0 | 0 |
| **Total** | **29 per role** | **386** | **0** | **0** | **0** |

## Coverage
- Common: Dashboard, Profile, Catalog, Requests, My Grades, Orders, Announcements, Analytics, Reports, Certificates and Checkout.
- Administrative: Manage, Finance, Admin, Operations and Training; unauthorized roles were inspected only in the denial/empty state actually rendered.
- Details: Course, Workspace, Assessment management, Community, Gradebook, Lesson, Quiz, Assignment, Program, Request, Attempt, Order and Receipt.
- Populated DEMO fixtures: course/run, published chapter/text lesson, published quiz with server-created learner attempt, published assignment, published program linked to course and draft request. The learner had both a confirmed enrollment and course-scoped learner role; instructor had faculty scope, observer had course scope. No rights were inferred from hidden controls.
- Observer lesson displayed its read-only label; learner lesson displayed the completion control; instructor Workspace showed Content system and source-system sync labels. Admin integrations and Operations tabs contained no prohibited platform name.
- All content routes, including public index, inspected for required head metadata: none missing.

## Evidence and corrections
- Browser result records and 40 selected page screenshots stored under `/tmp/browser/system-name-audit/` (temporary QA, not deliverables).
- Visually inspected Admin audit tab, Admin Operations settings, English Instructor integration/access tab, English Learner lesson and Thai Observer read-only lesson.
- **No prohibited system name reproduced in the checked states; no application presentation or authorization code changed.** Internal provider IDs remain unchanged.

## Limits
- Order/receipt detail used nonexistent UUIDs and showed not-found states, not populated order/receipt documents. Finance/certificates/reports/community/training and other empty sections establish only the visible states actually inspected.
- The gradebook was inspected in its initial/draft state, not populated certified/published results. Only the learner-owned attempt could provide learner attempt content; other roles' inaccessible content is not claimed as checked.
- No MFA setup/recovery dialogs, complete mutation/confirmation dialogs, source-owned synchronized content, real external-provider errors, populated agent/backup evidence, PDFs/emails, cached offline lessons, or user-authored historical text were exhaustively exercised. Therefore this does not establish all future dynamic content is free of the external name.
- Some screens retain Thai operational labels with English selected. This audit confirms system naming, not full bilingual translation.

## Cleanup
- Deleted temporary quiz attempts/versions, gradebook data created by inspection, learning activity, program, request, enrollments, scoped roles, run, course, notifications and four auth users.
- Final database reads confirmed zero temporary profiles, courses, runs, requests and programs. Existing committee account and production data were not modified; immutable audit history preserved.
- Initial setup rejected malformed term and unsupported enrollment column; setup corrected without application changes. Initial learner attempt preparation required a course-scoped learner grant; fixtures corrected. An overlong audit was split into role runs with per-state persistence; only completed recorded runs count above.
