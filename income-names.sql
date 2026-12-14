-- Keep legacy income keys stable even when a display name is changed.
alter table public.alt_ticks add column income_slot smallint;
with slots as (
 select t.member, row_number() over(partition by book order by
   (t.member=c.operator_id) desc nulls last,u.created_at,t.member)-1 as idx
 from public.alt_ticks t join auth.users u on u.id=t.member cross join alt_private.control c
)
update public.alt_ticks t set income_slot=s.idx from slots s where t.member=s.member;
alter table public.alt_ticks alter column income_slot set not null,
 add constraint income_pair unique(book,income_slot),
 add constraint income_slot_valid check(income_slot in (0,1));

create function alt_private.assign_income_slot() returns trigger
language plpgsql set search_path='' as $$
begin
 new.income_slot:=case when exists(select 1 from public.alt_ticks where book=new.book and income_slot=0)
                       then 1 else 0 end;
 return new;
end $$;
revoke all on function alt_private.assign_income_slot() from public,anon,authenticated;
create trigger assign_income_slot before insert on public.alt_ticks
 for each row execute function alt_private.assign_income_slot();

-- The caller cannot supply a book or a user ID. Expose only the two labels and own position.
create function public.alt_income_names() returns table(slot smallint, label text, mine boolean)
language sql stable security definer set search_path='' as $$
 select t.income_slot,
   left(coalesce(nullif(trim(u.raw_user_meta_data->>'altteul_name'),''),
                 nullif(trim(u.raw_user_meta_data->>'display_name'),'')),20),
   t.member=me.member
 from public.alt_ticks me join public.alt_ticks t on t.book=me.book
 join auth.users u on u.id=t.member
 where me.member=auth.uid() order by t.income_slot
$$;
revoke all on function public.alt_income_names() from public,anon;
grant execute on function public.alt_income_names() to authenticated;
notify pgrst,'reload schema';
