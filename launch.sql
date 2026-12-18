-- One round trip for returning users. All access checks remain in the
-- original RPCs, executed with the caller's role and JWT.
create function public.alt_launch(p_month text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare state jsonb; pairing jsonb; ledger jsonb; profiles jsonb;
begin
 if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
   raise exception 'INVALID_MONTH';
 end if;
 pairing:=public.alt_pair('status','');
 state:=public.alt_api('status','{}'::jsonb);
 if state->>'joined'='true' then
   ledger:=public.alt_plan_read(jsonb_build_object('month',p_month,'since',-1));
   select coalesce(jsonb_agg(n),'[]'::jsonb) into profiles from public.alt_income_names() n;
 end if;
 return jsonb_build_object('state',state,'pairing',pairing,'ledger',ledger,'profiles',profiles);
end $$;
revoke all on function public.alt_launch(text) from public,anon;
grant execute on function public.alt_launch(text) to authenticated;
notify pgrst,'reload schema';
