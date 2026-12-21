-- Read the ordinary ledger window plus savings history, visible schedules
-- and their explicitly linked expenses. Keep private links on events only.
create or replace function public.alt_plan_read(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); bid uuid; cfg jsonb; v bigint; prune bigint;
 since_rev bigint:=coalesce((p->>'since')::bigint,-1);
 first_m text:=p->>'month'; last_m text:=first_m; prev_m text; result jsonb;
begin
 select book into bid from public.alt_ticks where member=me;
 if bid is null then raise exception 'NO_BOOK'; end if;
 select settings,prune_rev into cfg,prune from alt_private.books where id=bid for share;
 select rev into v from public.alt_ticks where member=me and book=bid;
 if v is null then raise exception 'NO_BOOK'; end if;
 if v=since_rev then return jsonb_build_object('rev',v); end if;
 if p->>'year'='true' then first_m:=left(first_m,4)||'-01';last_m:=left(first_m,4)||'-12';end if;
 prev_m:=to_char((first_m||'-01')::date-1,'YYYY-MM');
 with ev as (
  select id,body,stamp from alt_private.items where book=bid and kind='events' and (owner_id is null or owner_id=me)
 ), linked as (
  select x.rid,max(e.stamp) stamp from ev e cross join lateral jsonb_array_elements_text(
   case when jsonb_typeof(e.body->'charges')='array' then e.body->'charges' else '[]'::jsonb end
  ) x(rid) group by x.rid
 ), visible as (
  select 'events' kind,id,body,stamp from ev
  union all
  select i.kind,i.id,i.body,greatest(i.stamp,l.stamp) from alt_private.items i
    left join linked l on i.id=l.rid where i.book=bid and i.kind='rows' and i.owner_id is null
    and (p->>'full'='true' or i.body->>'t'='4' or i.body ? 'bill' or l.rid is not null
     or i.body->>'date' between first_m||'-01' and last_m||'-31'
     or (i.body->>'t'='1' and left(i.body->>'date',7)=prev_m))
 )
 select jsonb_build_object('rev',v,'cfg',cfg,'prior',0,
  'rows',coalesce(jsonb_agg(body order by stamp desc,id) filter(where kind='rows' and stamp>since_rev),'[]'),
  'events',coalesce(jsonb_agg(body order by stamp,id) filter(where kind='events' and stamp>since_rev),'[]'),
  'keep',case when since_rev>=0 and (since_rev<prune or exists(select from ev where stamp>since_rev)
     or exists(select from alt_private.items x where x.book=bid and x.kind='rows' and x.stamp>since_rev
         and not exists(select from visible y where y.kind='rows' and y.id=x.id)))
   then coalesce(jsonb_agg(kind||id) filter(where stamp<=since_rev),'[]') end)
 into result from visible;
 return result || jsonb_build_object('counts',(select coalesce(jsonb_object_agg(category,num),'{}') from
   (select (body->>'t')||':'||(body->>'cat') category,count(*) num from alt_private.items
    where book=bid and kind='rows' group by 1) totals),
   'paired',(select count(*)=2 from public.alt_ticks where book=bid));
end $$;
revoke all on function public.alt_plan_read(jsonb) from public,anon;
grant execute on function public.alt_plan_read(jsonb) to authenticated;
notify pgrst,'reload schema';
