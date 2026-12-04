-- Cafe (idle game): one save row per account. The app never deletes it; writes carry an optimistic revision.
create table public.cafe_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint cafe_payload_shape check (
    jsonb_typeof(payload) = 'object'
    and payload->>'version' = '1'
    and payload->>'id' = 'main'
    and octet_length(payload::text) < 65536
  )
);
alter table public.cafe_saves enable row level security;
revoke all on public.cafe_saves from public, anon, authenticated;
grant select, insert, update on public.cafe_saves to authenticated;
create policy cafe_owner_select on public.cafe_saves for select to authenticated
  using ((select auth.uid()) = user_id);
create policy cafe_owner_insert on public.cafe_saves for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy cafe_owner_update on public.cafe_saves for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.cafe_revision_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then raise exception 'initial revision must be 1'; end if;
  else
    if new.user_id <> old.user_id then raise exception 'owner cannot change'; end if;
    if new.revision <> old.revision + 1 then raise exception 'invalid revision'; end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.cafe_revision_guard() from public, anon;
grant execute on function public.cafe_revision_guard() to authenticated;
create trigger cafe_save_revision before insert or update on public.cafe_saves
  for each row execute function public.cafe_revision_guard();
