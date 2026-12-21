-- Keep unresolved attempts fenced. After the same service reports an idle
-- printer again, a different job may run. Never requeue an uncertain attempt.
alter table printflix.dispatch_devices add column last_idle_poll timestamptz, add column can_duplex boolean, add column can_colour boolean;
alter table printflix.counter_files add column review_at timestamptz;
-- Existing authenticated review reports get the same cooldown; never infer output.
update printflix.counter_files f set review_at=clock_timestamp() from printflix.orders o
 where o.id=f.order_id and o.quote->>'automation'='true' and f.phase='review' and f.lease is not null and f.confirmed=0;
create or replace function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'reference','PF-'||upper(substr(replace(o.id::text,'-',''),1,10)),
 'phase',(select case when phase='waiting' and o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_ACCEPTED') and o.quote->>'automation'='true' then 'held' else phase end from printflix.counter_files where order_id=o.id),
 'confirmedSides',(select case when phase='printed' then (o.quote->>'totalPages')::int when confirmed>0 then confirmed end from printflix.counter_files where order_id=o.id),
 'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and not exists(select 1 from printflix.counter_files where order_id=o.id and phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode',case when o.quote?'documents' then 'UPLOADED' else 'BRING_TO_COUNTER' end)
$$;
create or replace function public.pf_printer_enrollment(p_device text default null,p_printer text default null,p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid();
 if sid is null then raise exception 'Owner required' using errcode='42501';end if;
 if p_enabled is not null then
  if p_enabled and (printflix.suspended(sid) or not exists(select from printflix.operation_controls where scope=sid::text and feature='dispatch' and enabled)) then
   raise exception 'Shop rollout required';
  end if;
  update printflix.dispatch_devices a set enabled=p_enabled
   where a.shop_id=sid and a.device=p_device and a.printer=p_printer;
  if not found then raise exception 'Device unavailable';end if;
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('device',device,'printer',printer,'enabled',enabled,'lastPoll',last_idle_poll,'duplex',can_duplex,'colour',can_colour) order by device,printer),'[]'::jsonb)
  from printflix.dispatch_devices where shop_id=sid);
end $$;
create or replace function public.pf_dispatch(sid uuid,pc text,printer text,proof text,op text,ticket uuid default null,colour boolean default false,duplex boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f printflix.counter_files; o printflix.orders; binding text;
begin
 if op='claim' and pc ~ '^[a-f0-9]{24}$' and printer ~ '^[a-f0-9]{32}$' and length(proof)=64
    and exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))
    and not exists(select from printflix.dispatch_devices a where a.shop_id=sid and a.device=pc and a.printer=pf_dispatch.printer) then
  perform pg_advisory_xact_lock(hashtextextended(sid::text,0));
  if (select count(*) from printflix.dispatch_devices where shop_id=sid)<64 then
   insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled)
   values(sid,pc,printer,encode(sha256(convert_to(proof,'UTF8')),'hex'),false) on conflict do nothing;
  end if;
  return null;
 end if;
 if length(proof) is distinct from 64 or not exists(select from printflix.dispatch_devices a
   where a.shop_id=sid and a.device=pc and a.printer=pf_dispatch.printer and (a.enabled or op='review')
   and a.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise exception 'Unauthorized' using errcode='42501';end if;
 binding:=pc||':'||printer;
 if op='claim' then
  -- Protocol 2 claims follow a fresh Windows + IPP idle check. Rate limit telemetry writes.
  update printflix.dispatch_devices a set last_idle_poll=clock_timestamp(),can_duplex=pf_dispatch.duplex,can_colour=pf_dispatch.colour
    where a.shop_id=sid and a.device=pc and a.printer=pf_dispatch.printer and a.enabled
      and (a.last_idle_poll is null or a.last_idle_poll<clock_timestamp()-interval '20 seconds'
        or a.can_duplex is distinct from pf_dispatch.duplex or a.can_colour is distinct from pf_dispatch.colour);
  if not printflix.op_allowed(sid,'dispatch') or printflix.suspended(sid) then return null;end if;
  perform pg_advisory_xact_lock(hashtextextended(sid::text||printer,0));
  if exists(select from printflix.counter_files c join printflix.orders x on x.id=c.order_id
    where x.shop_id=sid and c.device like '%:%' and split_part(c.device,':',2)=printer and (c.phase='submitting'
      or (c.phase='review' and (c.confirmed>0 or c.device<>binding or c.review_at is null or c.review_at>clock_timestamp()-interval '20 seconds')) or (c.phase='leased' and c.until_at>now()))) then return null;end if;
  select x.* into o from printflix.orders x join printflix.counter_files c on x.id=c.order_id
   where x.shop_id=sid and x.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') and x.quote->>'automation'='true'
   and exists(select from printflix.counter_requests r where r.order_id=x.id and (r.cash_received_at is not null or r.expires_at>now()+interval '90 seconds'))
   and (c.phase='queued' or (c.phase='leased' and c.until_at<now()))
   and x.created_at>now()-interval '23 hours 58 minutes'
   and (colour or x.quote->>'color'='false') and (duplex or x.quote->>'duplex'='false')
   order by least((x.quote->>'totalPages')::int,100)+extract(epoch from now()-x.created_at)/6 desc,x.created_at,x.id
   limit 1 for update of x,c skip locked;
  if not found then return null;end if;
  update printflix.counter_files set phase='leased',device=binding,lease=gen_random_uuid(),until_at=now()+interval '90 seconds' where order_id=o.id returning * into f;
 else
  select x.* into o from printflix.orders x join printflix.counter_files c on x.id=c.order_id
    where x.shop_id=sid and (x.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') or (op='review' and x.state in ('COUNTER_READY','COUNTER_COLLECTED'))) and x.quote->>'automation'='true'
    and c.lease=ticket and c.device=binding for update of x,c;
  if not found then return null;end if;
  select * into f from printflix.counter_files where order_id=o.id;
  -- A delayed acknowledgement cannot erase counted output or undo pickup.
  if op='review' and f.phase in ('review','printed') then return jsonb_build_object('ok',true);end if;
  if op='review' then
   if not printflix.document_progress(sid,binding,o.id,ticket,'review',0) then return jsonb_build_object('ok',false);end if;
   update printflix.counter_files set review_at=clock_timestamp() where order_id=o.id;
   return jsonb_build_object('ok',true);
  end if;
  if f.phase<>'leased' or f.until_at<=now() or printflix.suspended(sid) or not printflix.op_allowed(sid,'dispatch') then return null;end if;
  if op='start' then return jsonb_build_object('ok',printflix.document_progress(sid,binding,o.id,ticket,'submitting',0));end if;
  if op is distinct from 'document' then return null;end if;
 end if;
 return jsonb_build_object('job',o.id,'object',f.object_id,'ticket',f.lease,'duplex',o.quote->'duplex','colour',o.quote->'color','sides',o.quote->'totalPages');
end $$;
