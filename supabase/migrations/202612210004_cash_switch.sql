-- Toggle intake without touching opening hours, amounts, existing orders or KYC.
create function public.pf_cash_switch(p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid() for update;
 if sid is null then raise exception 'Owner required' using errcode='42501';end if;
 if p_enabled is null then raise exception 'Choose ON or OFF';end if;
 insert into printflix.counter_order_settings(shop_id,enabled) values(sid,p_enabled)
 on conflict(shop_id) do update set enabled=excluded.enabled;
 return p_enabled;
end $$;
revoke all on function public.pf_cash_switch(boolean) from public,anon;
grant execute on function public.pf_cash_switch(boolean) to authenticated;
