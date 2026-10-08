# Detail-page audit — 2026-10-08

## Scope and method
- Temporary, confirmed `@test.invalid` accounts: course-scoped instructor, enrolled learner and course-scoped observer. Accounts and content marked DEMO; no production accounts altered.
- Chromium against the running application, authenticated through each account's actual session.
- Widths: 1920, 768 and 375 CSS pixels.
- Course details, published text lesson, quiz details, populated draft gradebook and its six tabs: 66 role/viewport/view combinations rechecked with zero document-level horizontal overflow.
- Learner exam: all five supported question types checked at all three widths (15 additional question views).

## Reproduced issues and fixes
- Long unbroken lesson URLs escaped the content area at every tested width. Detail and exam content now wraps long strings within its container.
- Grade cutoff fields were too narrow on mobile and in the two-column desktop settings panel. Their grid now uses two/four/seven columns as space permits.
- Matching-question choices now constrain native select width to the available column.
- Narrow grade tables split totals such as `85.00` and the Total heading across lines. Score and preview tables retain a minimum readable width with scrolling limited to the table, not the page.

## Actual browser actions
- Learner sent a DEMO submission and read it back after reload.
- Learner marked a lesson complete and read the completed state after reload.
- Learner saved answers for MCQ, true/false, short answer, fill-in and matching; all five remained answered after reload. Submission returned the result page while the answer key remained withheld by its existing release policy.
- Instructor saved score 85 and read it back after reload; score 101 was rejected for the 100-point component.
- Observer could read the scoped gradebook scores without score inputs, lesson-completion, submission or exam-start controls.
- Learner access to the staff gradebook correctly displayed the existing access-denied state; learner published grades remain on the separate My Grades page.

## Tests and cleanup
- 39/39 tests passed across content integration (9), assessment integration (10), grade integration (9), assessment rules (4) and grade rules (7).
- After the final table adjustment, the 11 assessment/grade rule tests passed again; both instructor and observer score tables were checked at all three widths.
- Latest preview build: OK. Metadata requirements inspected for all 37 content routes; none missing.
- Temporary course, quiz versions/attempts/questions, submission, learning events, gradebook and all three accounts removed; absence of temporary profiles verified.

## Limits
- Browser lesson inspection used a published text lesson, not real provider video, PDF, SCORM or live meeting content.
- Populated gradebook browser inspection used a draft run; certification, published-grade privacy, appeals and amendments were exercised by the live integration tests, not every corresponding browser dialog.
- External integrations and actual university user accounts were not changed or certified by this audit.