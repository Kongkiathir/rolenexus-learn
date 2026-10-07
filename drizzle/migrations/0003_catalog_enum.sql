alter type public.app_role add value if not exists 'faculty_admin';
create type public.access_type as enum ('free','paid','restricted');
create type public.program_kind as enum ('curriculum','course_set','micro_module');
create type public.run_status as enum ('draft','open','closed');
create type public.requirement_type as enum ('required','elective');