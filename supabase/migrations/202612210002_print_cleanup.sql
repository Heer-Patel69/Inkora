-- Receipt only for the automated rollout. Never scan or delete arbitrary bucket contents.
alter table printflix.counter_files add column cloud_removed_at timestamptz;
create function public.pf_dispatch_cleanup(sid uuid,pc text,printer text,proof text,removed uuid[] default '{}')
returns uuid[] language plpgsql security definer set search_path='' as $$
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.dispatch_devices a
   where a.shop_id=sid and a.device=pc and a.printer=pf_dispatch_cleanup.printer and a.enabled
   and a.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise exception 'Unauthorized' using errcode='42501';end if;
 if cardinality(removed)>0 then
  update printflix.counter_files f set cloud_removed_at=now() from printflix.orders o
   where o.id=f.order_id and o.shop_id=sid and o.quote->>'automation'='true' and f.object_id=any(removed)
   and o.state in ('COUNTER_CANCELLED','COUNTER_READY','COUNTER_COLLECTED') and f.phase not in ('submitting','review');
  return '{}';
 end if;
 return array(select f.object_id from printflix.orders o join printflix.counter_files f on o.id=f.order_id
  where o.shop_id=sid and f.cloud_removed_at is null and o.quote->>'automation'='true'
  and o.state in ('COUNTER_CANCELLED','COUNTER_READY','COUNTER_COLLECTED') and f.phase not in ('submitting','review')
  order by o.created_at limit 5);
end $$;
revoke all on function public.pf_dispatch_cleanup(uuid,text,text,text,uuid[]) from public;
grant execute on function public.pf_dispatch_cleanup(uuid,text,text,text,uuid[]) to anon;
