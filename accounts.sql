create table alt_private.logins(
 handle text primary key check(handle ~ '^[a-z0-9_]{4,24}$'),
 member uuid unique not null references auth.users(id) on delete cascade,
 recovery bytea unique
);
create table alt_private.limits(bucket text primary key, hits int not null, until_at timestamptz not null);
create table alt_private.links(
 book uuid primary key references alt_private.books on delete cascade,
 digest bytea unique not null, expires timestamptz not null,
 applicant uuid unique references auth.users on delete cascade,
 request_id uuid not null default gen_random_uuid()
);
-- Reserve the handle inside the Auth INSERT transaction. Only admin-created app metadata counts.
create function alt_private.claim_login() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.raw_app_meta_data ? 'alt_handle' then
  insert into alt_private.logins(handle,member) values(new.raw_app_meta_data->>'alt_handle',new.id);
 end if;
 return new;
end $$;
revoke all on function alt_private.claim_login() from public,anon,authenticated;
create trigger alt_claim_login after insert on auth.users for each row execute function alt_private.claim_login();

-- Service-only lookup and single-use code redemption. Never expose email mappings via public clients.
create function public.alt_gateway(op text, val text, bucket text) returns jsonb language plpgsql security definer set search_path='' as $$
declare n int; m uuid; a text; h text;
begin
 delete from alt_private.limits where until_at<=now();
 insert into alt_private.limits as l values(bucket,1,now()+interval '10 minutes')
 on conflict on constraint limits_pkey do update set hits=l.hits+1 returning hits into n;
 if n>(case when op='register' then 20 else 60 end) then return '{"limited":true}'; end if;
 if op='recover' then
  update alt_private.logins set recovery=null where recovery=sha256(convert_to(val,'UTF8')) returning member,handle into m,h;
  return jsonb_build_object('id',m,'handle',h);
 end if;
 select u.email into a from alt_private.logins l join auth.users u on u.id=l.member where l.handle=val;
 return jsonb_build_object('email',a);
end $$;
revoke all on function public.alt_gateway(text,text,text) from public,anon,authenticated;
grant execute on function public.alt_gateway(text,text,text) to service_role;

create function public.alt_pair(op text, val text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); b uuid; s text; rec alt_private.links; v bigint; h text;
begin
 if me is null then raise exception 'LOGIN'; end if;
 perform 1 from auth.users where id=me for update;
 select book into b from public.alt_ticks where member=me;
 select handle into h from alt_private.logins where member=me;
 if op='status' then
  select * into rec from alt_private.links where expires>now() and (book=b or applicant=me);
  return jsonb_build_object('handle',h,'pending',coalesce(rec.applicant=me,false),
    'request',case when b=rec.book and rec.applicant is not null then rec.request_id end,
    'partner',case when b=rec.book then (select coalesce(l.handle, left(u.raw_user_meta_data->>'altteul_name',20),'기존 회원')
       from auth.users u left join alt_private.logins l on l.member=u.id where u.id=rec.applicant) end);
 end if;
 if op='recovery' then
  if h is null then raise exception 'HANDLE'; end if;
  s:=replace(gen_random_uuid()::text,'-','');
  update alt_private.logins set recovery=sha256(convert_to(s,'UTF8')) where member=me;
  return to_jsonb(s);
 end if;
 if op='claim' and h is null and val ~ '^[a-z0-9_]{4,24}$' then
  insert into alt_private.logins(handle,member) values(val,me);
  return 'true';
 end if;
 if op='withdraw' and b is null then
  delete from alt_private.links where applicant=me; return 'true';
 end if;
 if op='request' and b is null then
  delete from alt_private.links where applicant=me and expires<=now();
  update alt_private.links set applicant=me where digest=sha256(convert_to(val,'UTF8'))
    and expires>now() and applicant is null returning book into b;
  if b is null then raise exception 'INVITE'; end if;
  return 'true';
 end if;
 if b is null then raise exception 'BOOK'; end if;
 perform 1 from alt_private.books where id=b for update;
 if (select count(*) from public.alt_ticks where book=b)<>1 then raise exception 'FULL'; end if;
 if op='issue' then
  s:=replace(gen_random_uuid()::text,'-','');
  delete from alt_private.links where book=b;
  update alt_private.books set invitation=null,destination=null,expires=null where id=b;
  insert into alt_private.links(book,digest,expires) values(b,sha256(convert_to(s,'UTF8')),now()+interval '24 hours');
  return to_jsonb(s);
 end if;
 if op='cancel' then
  delete from alt_private.links where book=b;
  update alt_private.books set invitation=null,destination=null,expires=null where id=b;
  return 'true';
 end if;
 if op='approve' then
  delete from alt_private.links where book=b and request_id::text=val and expires>now() and applicant is not null returning * into rec;
  if rec.applicant is null then raise exception 'EXPIRED'; end if;
  insert into public.alt_ticks(member,book) values(rec.applicant,b);
  update alt_private.books set seq=seq+1,invitation=null,destination=null,expires=null where id=b returning seq into v;
  update public.alt_ticks set rev=v where book=b;
  return 'true';
 end if;
 raise exception 'INVALID';
end $$;
revoke all on function public.alt_pair(text,text) from public,anon;
grant execute on function public.alt_pair(text,text) to authenticated;
notify pgrst,'reload schema';
create trigger alt_claim_updated_login after update of raw_app_meta_data on auth.users
for each row when (new.raw_app_meta_data ? 'alt_handle' and (old.raw_app_meta_data->>'alt_handle') is distinct from (new.raw_app_meta_data->>'alt_handle'))
execute function alt_private.claim_login();
-- Migrate only after checking collisions and invalid existing prefixes.
insert into alt_private.logins(handle,member)
 select split_part(lower(email),'@',1),id from auth.users u
 where not exists(select 1 from alt_private.logins l where l.member=u.id)
 and split_part(lower(email),'@',1) ~ '^[a-z0-9_]{4,24}$' on conflict do nothing;
revoke execute on function public.alt_email(text) from anon,authenticated,public;
notify pgrst,'reload schema';
