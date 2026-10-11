# Course thumbnails

Four subject-specific generated 16:9 photographs cover all existing courses: engineering, electric circuits, marketing and assessment. Asset pointers are under src/assets/courses; courses.thumbnail_url persists the selected image.

## Usage
- Admin/faculty admin: Manage catalog → Courses & runs → choose a JPG, PNG or WebP in the new course form, then Save. Edit course / thumbnail opens the existing definition.
- Instructor: Course details → Edit course thumbnail. A successful upload is saved immediately; removal also saves immediately.
- Course-opening request: select the cover, then Save draft or Submit. Approval copies the submitted revision's cover to the created course.
- Recommended aspect ratio: 16:9; maximum file size: 5 MiB. Covers are public media, so do not upload personal or confidential information.

## Security
Server function authenticates users, checks eligible roles, byte limit and actual image format. Storage requires active sessions, eligible roles and owner-prefixed UUID paths. Saving course metadata remains protected by courses RLS. Catalog thumbnails use the same visibility scope as catalog_courses. Database triggers reject unmanaged thumbnail URL formats and propagate the immutable request revision.

## Verification
Browser: four loaded dashboard covers; catalog covers; admin upload, persisted save and reload; invalid SVG rejected; engineering detail image loaded; zero page errors. Generated covers and layout inspected in screenshots under /tmp/browser/course-thumbnails.

Initial regression run: 52/54 passed, including request integration and routing. Legacy catalog failures concern restricted-enrollment fixtures and direct enrollment passed-status updates, unrelated to thumbnails; no enrollment/grade logic changed. Additional targeted thumbnail tests cover persistence, invalid URLs, learner write/upload rejection and anonymous catalog rejection.

Changes require publishing before the production frontend shows the new controls.