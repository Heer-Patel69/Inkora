begin;
-- Same paired panel call and meter processing. Only public order numbers and coarse states leave this projection.
create function public.pf_agent_notices(sid uuid,pc text,proof text,devices jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare numbers jsonb; stages jsonb;
begin
 numbers:=public.pf_agent_panel(sid,pc,proof,devices);
 if numbers is null or not exists(select from printflix.dispatch_devices d
  where d.shop_id=sid and d.device=pc and d.enabled and d.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex'))
 then return null; end if;
 select coalesce(jsonb_object_agg(x.public_no,x.stage),'{}') into stages from (
  select c.public_no,case
   when o.state='COUNTER_READY' then 'Ready'
   when f.phase='review' then 'Check print'
   when f.phase='submitting' then 'Printing'
   when o.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') then 'Accepted'
   else 'New order' end stage
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
  left join printflix.counter_files f on f.order_id=o.id
  where o.shop_id=sid and o.created_at>now()-interval '1 day' and c.public_no is not null
   and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED','COUNTER_READY')
  order by o.created_at desc,o.id limit 100
 ) x;
 return jsonb_build_object('orderNumbers',numbers,'orderStages',stages);
end $$;
revoke all on function public.pf_agent_notices(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_agent_notices(uuid,text,text,jsonb) to anon,authenticated;
commit;
