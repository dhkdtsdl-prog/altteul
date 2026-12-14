begin;
create table if not exists public.family_book (
  id integer primary key check(id=1),
  rev bigint not null default 0,
  db jsonb
);
alter table public.family_book enable row level security;
revoke all on public.family_book from public, anon, authenticated;
grant select, update(rev, db) on public.family_book to authenticated;
insert into public.family_book(id) values(1) on conflict do nothing;
drop policy if exists family_read on public.family_book;
drop policy if exists family_write on public.family_book;
create policy family_read on public.family_book for select to authenticated
  using ((select auth.uid()) in ('USER_A'::uuid,'USER_B'::uuid));
create policy family_write on public.family_book for update to authenticated
  using ((select auth.uid()) in ('USER_A'::uuid,'USER_B'::uuid))
  with check ((select auth.uid()) in ('USER_A'::uuid,'USER_B'::uuid) and id=1);
do $$
begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='family_book') then
   alter publication supabase_realtime add table public.family_book;
 end if;
end $$;
commit;
