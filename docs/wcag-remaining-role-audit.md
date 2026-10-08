# Remaining-page WCAG AA contrast audit — 2026-10-08

## Method
- Accessibility Review using axe-core 4.10.3 `color-contrast`, WCAG 2.1 AA SC 1.4.3: normal text ≥4.5:1; large text ≥3:1.
- Chromium, actual running application, 1280 × 1800 CSS pixels. Thai screens plus the English course-detail screen for each role.
- Four separate authenticated, confirmed `@test.invalid` DEMO accounts: Admin, Instructor, Learner and Observer. Instructor and Observer had course-scoped roles; Instructor also had faculty scope for the course-request screen. No production user or course was modified.
- Real persisted DEMO content: published/draft text lessons, MCQ quiz, assignment/rubric/submission, published grades, course/program, draft course request, forum thread/reply, chat room/messages, pending then paid order, receipt, certificate and public collection.
- Payment used the explicitly labelled DEMO simulator only. No real gateway charge or refund was made.
- Each check waited for the page/selected tab; axe was run against the rendered document. Supplementary interactions opened the actual room, thread and dialogs rather than counting their empty container as populated coverage.

## Results by role

Counts are **audit runs of page/selected-tab/dialog/interaction states**, not unique pages. Repeated checks are included. Access-denied and empty states are included only as the states actually rendered, not proof of inaccessible content.

| Role | Audit runs | Distinct URLs | Failing text nodes | Incomplete contrast nodes |
| --- | ---: | ---: | ---: | ---: |
| Admin | 51 | 16 | 0 | 0 |
| Instructor | 70 | 31 | 0 | 0 |
| Learner | 55 | 32 | 0 | 0 |
| Observer | 53 | 31 | 0 | 0 |
| Public/signed out | 6 | 5 | 0 | 0 |
| **Total** | **235** | Not summed across roles | **0** | **0** |

### Admin
- Course/lesson/quiz/assignment/program details, workspace four tabs, assessment tabs, gradebook six tabs with published grades, draft request, checkout, order and receipt.
- Course community tabs, opened Q&A thread; the room entry was visible, but Admin was not a room member, so the opened room did **not** render member messages. Member-message coverage comes from the other three roles.
- Question editor for all five types (MCQ, T/F, short, fill, matching), save-button hover, paid-status hover, navigation menu and English course details.

### Instructor
- Staff workspace, assessment/question editor, populated published gradebook and its tabs, draft request and course/program/content detail views.
- Opened forum thread/reply and chat containing both instructor and learner messages; checked sender/date text on muted and gold bubbles.
- Additional top-level pages not previously audited as Instructor, with actual permitted or denied states recorded.
- All five question-editor type forms, save-button hover, navigation and English course details. The learner-owned receipt/order screens were checked only as their actual staff-access or denied states, not claimed as ownership coverage.

### Learner
- Enrolled course/lesson/program, quiz details, actual in-progress attempt, selected answer, submission-confirmation dialog and reloaded result with answer key withheld.
- Submitted a DEMO assignment through the UI and reloaded its submitted state; inspected rubric and submitted badge.
- Published My Grades, community messages/thread, checkout pricing, pending/paid order and DEMO receipt in screen and print media.
- Staff-only screens rendered their existing denial/empty states. No claim that Learner could inspect staff content.
- Navigation menu, payment-badge hover and English course details.

### Observer
- Scoped course/lesson/quiz/assignment/program details and populated published gradebook tabs in read-only mode.
- Opened forum thread and member chat with messages. This audit only read content as Observer; no observer exam, submission or grade mutation was performed.
- Staff-only and learner-owned payment screens were checked as the actual denied/empty states, not their hidden content.
- Navigation and English course details; draft lesson correctly remained inaccessible.

### Public
- `/reset-password`, `/preview`, real DEMO `/verify/$code`, real public DEMO `/c/$slug`, and not-found screen.
- Valid certificate status, DEMO warning, recipient/faculty/date/serial fields and public collection text; valid certificate rechecked once.

## Corrections
**No additional failing text colors were reproduced. No application palette or presentation code was changed in this audit.** Earlier contrast fixes remain in place. Changing passing colors would be unnecessary and would conflict with the established university palette.

## Verification and cleanup
- Visually inspected screenshots of populated chat, selected exam answer, reloaded exam result, published gradebook, question dialog, public certificate and receipt in print media.
- Unit/regression tests actually run: `app-routing.test.tsx` (1), `content-rules.test.ts` (11), `assessment-rules.test.ts` (4), `grade-rules.test.ts` (7): **23/23 passed**. These are regression tests, not substitutes for the axe browser checks.
- Required content-route metadata inspected: none missing. Hosted preview status reported successful and in sync; its latest build finished at 08:36:18 UTC. No application source changes required a new build.
- Temporary accounts, course/runs, questions/attempt, submission, grade data, request, program, messages, order/payment/ledger, receipt, certificate/template/collection and generated notifications removed. Final reads confirmed zero remaining test profiles, course, runs, order, receipt, certificate, request, program, room and user notification jobs. Audit history generated by triggers was not erased.

## Limits
- This is text-contrast coverage, **not full WCAG certification**, not a check of all non-text controls under SC 1.4.11, and not a security certification.
- One desktop viewport was used; this turn does not establish tablet/mobile contrast coverage.
- No exhaustive audit of every possible dialog or dynamic state: MFA enrollment, pending/returned/certified gradebook states, all certificate revocation/reissue states, refund dialogs, real provider video/PDF/SCORM/live-session players, charts/tooltips and offline-cached populated lessons remain outside this pass.
- Question editor covered all five types; the learner's real submitted attempt used one MCQ, not all five runtime types.
- Print-media contrast is a browser check, not a physical printer proof. Disabled controls are exempt from SC 1.4.3. Logo artwork was not recolored.
- Public guest preview was checked in its actual initial state; no claim of complete guest-content coverage. Reset-password was checked without a recovery-link session.