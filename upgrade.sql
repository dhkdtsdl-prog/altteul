-- Run once in the existing Supabase project's SQL Editor after deploying the compatible client.
-- One transaction. Keep the old ledger as a read-only snapshot. Re-running stops at CREATE SCHEMA.
begin;
create schema alt_private;
revoke all on schema alt_private from public,anon,authenticated;
create table alt_private.control(
 singleton boolean primary key default true check(singleton),
 operator_id uuid unique references auth.users(id) on delete set null,
 accepting boolean not null default true
);
insert into alt_private.control default values;
create table alt_private.books(
 id uuid primary key default gen_random_uuid(),
 settings jsonb not null default '{}', seq bigint not null default 1, prune_rev bigint not null default 0,
 invitation bytea unique, destination bytea, expires timestamptz
);
create table public.alt_ticks(
 member uuid primary key references auth.users(id) on delete cascade,
 book uuid not null references alt_private.books(id), rev bigint not null default 1
);
create index on public.alt_ticks(book);
alter table public.alt_ticks enable row level security;
revoke all on public.alt_ticks from public,anon,authenticated;
grant select on public.alt_ticks to authenticated;
create policy own_tick on public.alt_ticks for select to authenticated using(member=(select auth.uid()));
create table alt_private.items(
 book uuid not null references alt_private.books(id),
 kind text not null check(kind in ('rows','events')),
 id text not null check(id ~ '^[0-9a-f]{32}$'),
 owner_id uuid references auth.users(id) on delete cascade,
 body jsonb not null, stamp bigint not null,
 primary key(book,kind,id),
 check(body->>'id' is not distinct from id),
 check((kind='rows' and owner_id is null and body ? 'date') or
 (kind='events' and body ?& array['start','end','name'] and
 (owner_id is not null) = coalesce((body->>'personal')::boolean,false)))
);
create index on alt_private.items(book,(body->>'date')) where kind='rows';
create index on alt_private.items(book,(body->>'end')) where kind='events';
create table alt_private.recovery(member uuid primary key references auth.users(id) on delete cascade, digest bytea unique not null);
revoke all on all tables in schema alt_private from public,anon,authenticated;

-- Only migrate the two existing, explicit policy UUIDs. Never guess from signup order.
lock table public.family_book in access exclusive mode;
do $$
declare ids uuid[]; bid uuid; d jsonb;
begin
 select array_agg(distinct hit[1]::uuid) into ids from pg_policies p,
 lateral regexp_matches(p.qual,'([a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})','g') hit
 where p.schemaname='public' and p.tablename='family_book' and p.policyname='family_read';
 if coalesce(cardinality(ids),0)<>2 or (select count(*) from auth.users where id=any(ids))<>2 then
  raise exception 'Cannot identify both legacy members. No changes applied.'; end if;
 select coalesce(db,'{}') into strict d from public.family_book where id=1;
 insert into alt_private.books(settings) values(d-'events'-'rows') returning id into bid;
 insert into public.alt_ticks(member,book) select unnest(ids),bid;
 insert into alt_private.items(book,kind,id,body,stamp)
 select bid,'rows',r->>'id',r,1 from jsonb_array_elements(d->'rows') r
 union all select bid,'events',e->>'id',e-'personal',1 from jsonb_array_elements(d->'events') e;
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
  alter publication supabase_realtime add table public.alt_ticks;
 end if;
end $$;
revoke all on public.family_book from public,anon,authenticated;
revoke update(rev,db) on public.family_book from public,anon,authenticated;

-- A random recovery code is shown only to the signed-in owner. No lookup by name.
create function public.alt_email(code text) returns text language sql security definer set search_path='' as $$
 select u.email::text from alt_private.recovery r join auth.users u on u.id=r.member
 where length(code)=32 and r.digest=sha256(convert_to(code,'UTF8'))
$$;
revoke all on function public.alt_email(text) from public;
grant execute on function public.alt_email(text) to anon,authenticated;

create function public.alt_api(op text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); bid uuid; current_rev bigint; v bigint; token text; addr text;
 k text; r jsonb; previous alt_private.items; own uuid; shared boolean:=false;
 cfg jsonb; start_month text; end_month text; prev_month text;
 since_rev bigint; result jsonb; full_read boolean; changes jsonb; prune bigint;
begin
 if me is null then raise exception 'LOGIN'; end if;
 select book into bid from public.alt_ticks where member=me;
 if op in ('operator','enrollment') then
   if not exists(select 1 from alt_private.control where operator_id=me) then raise exception 'DENIED'; end if;
   if op='enrollment' then
     update alt_private.control set accepting=(p->>'accepting')::boolean where operator_id=me;
   end if;
   return (select jsonb_build_object('accounts',coalesce(sum(n),0),'pairs',count(*) filter(where n=2),
    'singles',count(*) filter(where n=1),'accepting',(select accepting from alt_private.control))
    from (select count(*) n from public.alt_ticks group by book) grouped);
 end if;
 if op='status' then return jsonb_build_object('operator',exists(select 1 from alt_private.control where operator_id=me),'joined',bid is not null,'paired',
   (select count(*)=2 from public.alt_ticks where book=bid)); end if;
 if op='code' then
   token:=replace(gen_random_uuid()::text,'-','');
   insert into alt_private.recovery values(me,sha256(convert_to(token,'UTF8')))
    on conflict(member) do update set digest=excluded.digest;
   return to_jsonb(token);
 end if;
 if op='create' and bid is null then
   if not (select accepting from alt_private.control for share) then raise exception 'PAUSED';end if;
   insert into alt_private.books default values returning id into bid;
   insert into public.alt_ticks(member,book) values(me,bid); return 'true';
 end if;
 if op='join' and bid is null then
   select lower(trim(email)) into addr from auth.users where id=me and email_confirmed_at is not null;
   select id,seq into bid,v from alt_private.books
    where invitation=sha256(convert_to(p->>'token','UTF8')) and expires>now()
      and destination=sha256(convert_to(addr,'UTF8')) for update;
   if bid is null or (select count(*) from public.alt_ticks where book=bid)<>1 then raise exception 'INVITE'; end if;
   update alt_private.books set invitation=null,destination=null,expires=null,seq=v+1 where id=bid;
   insert into public.alt_ticks(member,book) values(me,bid);
   update public.alt_ticks set rev=v+1 where book=bid; return 'true';
 end if;
 if bid is null then raise exception 'NO_BOOK'; end if;
 if op='read' then
  select settings,prune_rev into cfg,prune from alt_private.books where id=bid for share;
  select rev into current_rev from public.alt_ticks where member=me;
  since_rev:=coalesce((p->>'since')::bigint,-1);
  if since_rev=current_rev then return jsonb_build_object('rev',current_rev); end if;
  full_read:=coalesce((p->>'full')::boolean,false);
  start_month:=p->>'month'; end_month:=start_month;
  if p->>'year'='true' then start_month:=left(start_month,4)||'-01';end_month:=left(start_month,4)||'-12';end if;
  prev_month:=to_char((start_month||'-01')::date-1,'YYYY-MM');
  with visible as (
   select kind,id,body,stamp from alt_private.items where book=bid and (owner_id is null or owner_id=me)
   and (full_read or (kind='rows' and ((body->>'date') between start_month||'-01' and end_month||'-31'
     or (body->>'t'='1' and left(body->>'date',7)=prev_month)))
    or (kind='events' and body->>'start'<=end_month||'-31' and body->>'end'>=start_month||'-01'))
  )
  select jsonb_build_object('rev',current_rev,'cfg',cfg,
   'rows',coalesce(jsonb_agg(body order by stamp desc) filter(where kind='rows' and stamp>since_rev),'[]'),
   'events',coalesce(jsonb_agg(body order by stamp,id) filter(where kind='events' and stamp>since_rev),'[]'),
   'keep',case when since_rev>=0 and since_rev<prune then coalesce(jsonb_agg(kind||id) filter(where stamp<=since_rev),'[]') end)
   into result from visible;
  return result || jsonb_build_object('prior',coalesce((select sum((body->>'amount')::bigint)
   from alt_private.items where book=bid and kind='rows' and body->>'t'='4' and body->>'date'<start_month||'-01'),0),
   'counts',(select coalesce(jsonb_object_agg(category,num),'{}') from
    (select (body->>'t')||':'||(body->>'cat') category,count(*) num from alt_private.items
     where book=bid and kind='rows' group by 1) totals),
   'paired',(select count(*)=2 from public.alt_ticks where book=bid));
 end if;
 select seq+1,settings,prune_rev into v,cfg,prune from alt_private.books where id=bid for update;
 if op in ('invite','cancel') then
  if (select count(*) from public.alt_ticks where book=bid)<>1 then raise exception 'FULL'; end if;
  if op='invite' then
   addr:=lower(trim(p->>'email'));
   if addr is null or position('@' in addr)<2 or exists(select 1 from auth.users where id=me and lower(email)=addr)
    then raise exception 'EMAIL'; end if;
   token:=replace(gen_random_uuid()::text,'-','');
  end if;
  update alt_private.books set invitation=sha256(convert_to(token,'UTF8')),destination=sha256(convert_to(addr,'UTF8')),expires=now()+interval '48 hours' where id=bid;
  return coalesce(to_jsonb(token),'true');
 end if;
 if op<>'write' or op is null then raise exception 'INVALID'; end if;
 select rev into current_rev from public.alt_ticks where member=me;
 if (p->>'rev')::bigint is distinct from current_rev then raise exception 'STALE'; end if;
 if p ? 'cfg' then
  cfg:=p->'cfg';
  if jsonb_typeof(cfg)<>'object' or cfg ?| array['events','rows'] then raise exception 'CONFIG';end if;
  shared:=true;
 end if;
 if p ? 'rename' then
  update alt_private.items set body=jsonb_set(body,'{cat}',p->'rename'->'name'),stamp=v
  where book=bid and kind='rows' and body->>'t'=p->'rename'->>'t' and body->>'cat'=p->'rename'->>'old';
  shared:=true;
 end if;
 for changes in select value from jsonb_array_elements(p->'changes') loop
  k:=changes->>'kind'; r:=changes->'value';
  select * into previous from alt_private.items where book=bid and kind=k and id=changes->>'id';
  if previous.owner_id is not null and previous.owner_id<>me then raise exception 'NOT_VISIBLE';end if;
  if previous.id is not null and previous.owner_id is null then shared:=true;end if;
  -- Only send a reconciliation key list when records could have left a visible window.
  if previous.id is not null and (r is null or
      (previous.body->'date') is distinct from (r->'date') or
      (previous.body->'t') is distinct from (r->'t') or
      (previous.body->'start') is distinct from (r->'start') or
      (previous.body->'end') is distinct from (r->'end') or
      (previous.body->'personal') is distinct from (r->'personal')) then prune:=v;end if;
  if r is null then
   delete from alt_private.items where book=bid and kind=k and id=previous.id;
  else
   own:=null;
   if k='events' and r->'personal'='true'::jsonb then own:=me;else shared:=true;end if;
   if k='events' and (length(r->>'name')>60 or (r->>'start')::date>(r->>'end')::date or
       r->>'start' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or r->>'end' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'DATE';end if;
   if k='rows' and ((r->>'amount')::bigint<=0 or r->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'ROW';end if;
   insert into alt_private.items(book,kind,id,owner_id,body,stamp) values(bid,k,changes->>'id',own,r,v)
    on conflict(book,kind,id) do update set body=excluded.body,owner_id=excluded.owner_id,stamp=excluded.stamp;
  end if;
 end loop;
 if p ? 'cfg' and exists(select 1 from alt_private.items where book=bid and kind='rows' and
  not coalesce((cfg->'cats'->((body->>'t')::int)) ? (body->>'cat'),false)) then raise exception 'CATEGORY'; end if;
 if p ? 'cfg' then
  update alt_private.books set seq=v,settings=cfg,prune_rev=prune where id=bid;
 else
  update alt_private.books set seq=v,prune_rev=prune where id=bid;
 end if;
 update public.alt_ticks set rev=v where book=bid and (shared or member=me);
 return jsonb_build_object('rev',v);
end $$;
revoke all on function public.alt_api(text,jsonb) from public,anon;
grant execute on function public.alt_api(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
