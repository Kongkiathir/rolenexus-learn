-- Storage buckets used by the app (as configured in Lovable Cloud, Dec 2026).
-- Public: faculty-logos, course-thumbnails. Everything else is private and served via signed URLs / RLS.
insert into storage.buckets (id, name, public) values
  ('faculty-logos',      'faculty-logos',      true),
  ('course-thumbnails',  'course-thumbnails',  true),
  ('syllabi',            'syllabi',            false),
  ('course-media',       'course-media',       false),
  ('scorm-content',      'scorm-content',      false),
  ('assignment-files',   'assignment-files',   false),
  ('appeal-evidence',    'appeal-evidence',    false),
  ('certificate-assets', 'certificate-assets', false),
  ('ops-evidence',       'ops-evidence',       false)
on conflict (id) do update set public = excluded.public;
