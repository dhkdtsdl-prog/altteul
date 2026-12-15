-- The operator may inspect account metadata, never item contents.
create function public.alt_members() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from alt_private.control where operator_id=auth.uid()) then
   raise exception 'DENIED' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'uid',u.id,'handle',coalesce(l.handle,u.raw_app_meta_data->>'alt_handle'),
   'mapped',l.handle is not null,'name',left(u.raw_user_meta_data->>'altteul_name',20),
   'created',u.created_at,'last',u.last_sign_in_at,'self',u.id=auth.uid(),
   'status',case when t.book is null then 'none' when p.member is null then 'single' else 'pair' end,
   'partner',pl.handle,'partnerName',left(pu.raw_user_meta_data->>'altteul_name',20),
   'partnerId',p.member
 ) order by u.created_at desc,u.id),'[]'::jsonb)
 from auth.users u left join alt_private.logins l on l.member=u.id
 left join public.alt_ticks t on t.member=u.id
 left join public.alt_ticks p on p.book=t.book and p.member<>u.id
 left join alt_private.logins pl on pl.member=p.member
 left join auth.users pu on pu.id=p.member);
end $$;
revoke all on function public.alt_members() from public,anon,authenticated;
grant execute on function public.alt_members() to authenticated;

-- Triggered by Auth's cascading removal, never by a standalone membership edit.
create function alt_private.member_removed() returns trigger
language plpgsql security definer set search_path='' as $$
declare v bigint;
begin
 if exists(select from auth.users where id=old.member) then return old; end if;
 perform 1 from alt_private.books where id=old.book for update;
 if exists(select from public.alt_ticks where book=old.book) then
   update alt_private.books set seq=seq+1,prune_rev=seq+1,
     invitation=null,destination=null,expires=null where id=old.book returning seq into v;
   delete from alt_private.links where book=old.book;
   update public.alt_ticks set rev=v where book=old.book;
 else
   delete from alt_private.items where book=old.book;
   delete from alt_private.books where id=old.book;
 end if;
 return old;
end $$;
revoke all on function alt_private.member_removed() from public,anon,authenticated;
create trigger alt_member_removed after delete on public.alt_ticks
 for each row execute function alt_private.member_removed();
notify pgrst,'reload schema';
