-- Authors may edit only title/body (threads) and body (posts); moderation fields change only via forum_moderate.
create or replace function public.forum_guard_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_table_name = 'forum_threads' and (new.accepted_post_id is distinct from old.accepted_post_id or new.is_locked <> old.is_locked
       or new.course_id <> old.course_id or new.author_id <> old.author_id or new.kind <> old.kind or new.is_demo <> old.is_demo) then
      raise exception 'protected_field';
    end if;
    if tg_table_name = 'forum_posts' and (new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by
       or new.thread_id <> old.thread_id or new.author_id <> old.author_id) then
      raise exception 'protected_field';
    end if;
  end if;
  return new;
end $$;
create trigger forum_threads_guard before update on public.forum_threads for each row execute function public.forum_guard_fields();
create trigger forum_posts_guard before update on public.forum_posts for each row execute function public.forum_guard_fields();