# Course thumbnails

Four subject-specific generated 16:9 photographs cover all existing courses: engineering, electric circuits, marketing and assessment. Asset pointers are under src/assets/courses; courses.thumbnail_url persists the selected image.

## Usage
- Focus: choose one of nine arrow/center positions below the 16:9 preview. Management and request forms save it with the form; course details save the selection immediately. Existing covers default to center. Original image files are unchanged; object-cover crops vary by selected position. Images already at 16:9 may show no difference.
- Admin/faculty admin: Manage catalog → Courses & runs → choose a JPG, PNG or WebP in the new course form, then Save. Edit course / thumbnail opens the existing definition.
- Instructor: Course details → Edit course thumbnail. A successful upload is saved immediately; removal also saves immediately.
- Course-opening request: select the cover, then Save draft or Submit. Approval copies the submitted revision's cover to the created course.
- Recommended aspect ratio: 16:9; maximum file size: 5 MiB. Covers are public media, so do not upload personal or confidential information.

## Security
Server function authenticates users, checks eligible roles, byte limit and actual image format. Storage requires active sessions, eligible roles and owner-prefixed UUID paths. Saving course metadata remains protected by courses RLS. Catalog thumbnails use the same visibility scope as catalog_courses. Database triggers reject unmanaged thumbnail URL formats and propagate the immutable request revision.

## Verification
2026-10-11 focus controls: 63/63 targeted tests passed (28 live permissions, 8 upload-handler tests, 5 image rules, 21 request rules, 1 routing). All nine positions persisted; invalid values rejected by the database; learners, observers, unassigned, pending, suspended and unrelated instructors could not change focus. Migration 0046 copies focus from submitted immutable revisions on approval; that approval propagation was implemented but not separately exercised end-to-end in this round. Browser checks verified course save/reload, matching dashboard/catalog crop, and management preview at 375/768px, with no page errors or horizontal overflow. Screenshots: /tmp/browser/cover-focus. Test users/courses/files cleaned up; browser test restored the original course focus. Build OK.
2026-10-11 permission regression: 33/33 tests passed (21 live enforcement, 8 upload-handler unit tests, 4 image rules). Admin, faculty admin and scoped instructor can replace/remove a managed cover; cross-faculty admins and unrelated instructors cannot. Learner, Observer, unassigned, pending, suspended and anonymous callers cannot change covers; readback confirms unchanged values. Eligible active managers can upload in their own folder; other roles and spoofed owner folders are rejected. Handler tests verify denial before storage writes, failed role lookup, owner paths and propagation of storage denial. Unit handler tests mock the framework builder and role lookup; live tests exercise real authenticated Data API/Storage RLS rather than the browser UI. Upload is a staging operation for course creation/request drafts; binding to an existing course is separately protected by course-scoped RLS. Cleanup of all nine temporary accounts, two courses and test file paths succeeded; immutable audit evidence remains intentionally retained. No application permissions or UI were changed.

Browser: four loaded dashboard covers; catalog covers; admin upload, persisted save and reload; invalid SVG rejected; engineering detail image loaded; zero page errors. Generated covers and layout inspected in screenshots under /tmp/browser/course-thumbnails.

Initial regression run: 52/54 passed, including request integration and routing. Legacy catalog failures concern restricted-enrollment fixtures and direct enrollment passed-status updates, unrelated to thumbnails; no enrollment/grade logic changed. Additional targeted thumbnail tests cover persistence, invalid URLs, learner write/upload rejection and anonymous catalog rejection.

Changes require publishing before the production frontend shows the new controls.