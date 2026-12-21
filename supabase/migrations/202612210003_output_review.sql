-- Dispatch eligibility never implies that an agent is online or output was verified.
create or replace function public.pf_order_availability(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('payAtShop',printflix.counter_available(s.id),'onlinePayment',false,'dispatch',(printflix.op_allowed(s.id,'dispatch') and not printflix.suspended(s.id) and exists(select from printflix.dispatch_devices a where a.shop_id=s.id and a.enabled)),
  'open',not s.paused and printflix.within_counter_hours(s.id),
  'reason',case when s.paused then 'closed' when not printflix.within_counter_hours(s.id) then 'hours'
   when not coalesce(c.enabled,false) then 'opt_out' when not printflix.counter_available(s.id) then 'paused' else 'available' end,
  'maxPages',c.max_pages,'maxPaise',c.max_paise,'expiryMinutes',c.expiry_minutes)
 from public.pf_shops s left join printflix.counter_order_settings c on c.shop_id=s.id
 where s.published and not printflix.suspended(s.id) and (s.handle=p_slug or s.slug=p_slug)
$$;
create or replace function public.pf_owner_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.pf_shops; start_at timestamptz:=(((now() at time zone 'Asia/Kolkata')::date-29)::timestamp at time zone 'Asia/Kolkata'); result jsonb;
begin
 select * into s from public.pf_shops where owner_id=auth.uid();
 if s.id is null then raise exception 'Owner required' using errcode='42501'; end if;
 with orders as (
  select o.id,o.created_at,o.quote,case when o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at<=now() and not exists(select from printflix.counter_files f where f.order_id=o.id and f.phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end as state,c.cash_received_at
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id where o.shop_id=s.id
  and (o.created_at>=start_at or c.cash_received_at>=start_at or o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_READY') or (o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and (c.expires_at>now() or exists(select from printflix.counter_files f where f.order_id=o.id and f.phase in ('submitting','review')))))
 ), daily as (
 select (created_at at time zone 'Asia/Kolkata')::date as day,count(*) requests,
  count(*) filter(where state='COUNTER_COLLECTED') collected,
  count(*) filter(where state in ('COUNTER_CANCELLED','COUNTER_EXPIRED')) lost
 from orders where created_at>=start_at group by 1
 ), receipts as (
 select (cash_received_at at time zone 'Asia/Kolkata')::date as day, sum((quote->>'totalPaise')::bigint) received,count(*) paid
 from orders where cash_received_at>=start_at group by 1
 ), output as (
 select (e.created_at at time zone 'Asia/Kolkata')::date as day,
  sum(coalesce((o.quote->>'monoSides')::int,case when (o.quote->>'color')::boolean then 0 else (o.quote->>'totalPages')::int end)) bw,
  sum(coalesce((o.quote->>'colourSides')::int,case when (o.quote->>'color')::boolean then (o.quote->>'totalPages')::int else 0 end)) colour
 from printflix.counter_events e join printflix.orders o on o.id=e.order_id
 where o.shop_id=s.id and e.event='ready' and e.created_at>=start_at group by 1
 ), walk as (
 select (created_at at time zone 'Asia/Kolkata')::date as day,count(*) walkins,sum(mono) walk_bw,sum(colour) walk_colour,
  sum(case when method='cash' then amount_paise else 0 end) walk_cash,sum(case when method='upi' then amount_paise else 0 end) walk_upi
 from printflix.walkin_book where shop_id=s.id and created_at>=start_at group by 1
 ), report as (
 select (start_at at time zone 'Asia/Kolkata')::date+i as day from generate_series(0,29) i
 ), series as (
 select day,coalesce(requests,0) requests,coalesce(collected,0) collected,coalesce(lost,0) lost,
 coalesce(received,0) received,coalesce(paid,0) paid,coalesce(bw,0) bw,coalesce(colour,0) colour,
 coalesce(walkins,0) walkins,coalesce(walk_bw,0) walk_bw,coalesce(walk_colour,0) walk_colour,
 coalesce(walk_cash,0) walk_cash,coalesce(walk_upi,0) walk_upi
 from report left join daily using(day) left join receipts using(day) left join output using(day) left join walk using(day)
 )
 select jsonb_build_object(
 'daily',(select jsonb_agg(to_jsonb(t) order by day) from series t),
 'active',(select jsonb_build_object('pending',count(*) filter(where state='COUNTER_PENDING'),
 'accepted',count(*) filter(where state='COUNTER_ACCEPTED'),'paid',count(*) filter(where state='COUNTER_CASH_CONFIRMED'),
 'ready',count(*) filter(where state='COUNTER_READY'),'due',coalesce(sum((quote->>'totalPaise')::bigint) filter(where state in ('COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_READY') and cash_received_at is null),0)) from orders),
 'walkins',(select coalesce(jsonb_agg(to_jsonb(t) order by created_at desc),'[]'::jsonb) from
 (select event_id,created_at,mono,colour,amount_paise,method from printflix.walkin_book where shop_id=s.id order by created_at desc limit 100) t),
 'policy',coalesce((select jsonb_build_object('mode',mode,'limit',threshold) from printflix.accept_policy where shop_id=s.id),'{"mode":"manual","limit":5000}'::jsonb),
 'withinHours',printflix.within_counter_hours(s.id),
 'cashAllowed',printflix.op_allowed(s.id,'pay_at_shop') and printflix.op_allowed(s.id,'customer_orders') and not printflix.suspended(s.id),
 'kyc',(select jsonb_build_object('status',status,'payoutEnabled',payout_enabled,'verified',verified_at) from printflix.kyc where shop_id=s.id),
 'created',s.created_at,'billing',printflix.op_allowed(s.id,'billing'),
 'whatsapp',printflix.op_allowed(s.id,'whatsapp_orders'),'dispatch',(printflix.op_allowed(s.id,'dispatch') and not printflix.suspended(s.id) and exists(select from printflix.dispatch_devices a where a.shop_id=s.id and a.enabled))
 ) into result;
 return result;
end $$;

-- A physical count entered by the authenticated shop owner only. A partial count
-- leaves the original ticket held for review, with no route back to the queue.
create function public.pf_confirm_partial(p_order uuid,p_sides integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o printflix.orders; c printflix.counter_requests; f printflix.counter_files;
begin
 select x.* into o from printflix.orders x join public.pf_shops s on x.shop_id=s.id
 where x.id=p_order and s.owner_id=auth.uid() and x.quote->>'automation'='true'
 and x.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') for update of x;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 select * into f from printflix.counter_files where order_id=p_order for update;
 if not found or f.phase<>'review' or p_sides is null or p_sides<1 or p_sides<f.confirmed
   or p_sides>=(o.quote->>'totalPages')::integer then raise exception 'Check physical count'; end if;
 if p_sides>f.confirmed then
  update printflix.counter_files set confirmed=p_sides where order_id=p_order;
  insert into printflix.counter_events(order_id,event,actor) values(p_order,'partial:'||p_sides,auth.uid());
 end if;
 select * into c from printflix.counter_requests where order_id=p_order;
 return printflix.counter_view(o,c);
end $$;
revoke all on function public.pf_confirm_partial(uuid,integer) from public,anon;
grant execute on function public.pf_confirm_partial(uuid,integer) to authenticated;
-- The relay secret remains in production Pages. Provision only its SHA-256
-- digest out of band. Unrecognized devices can request approval but never print.
create table printflix.relay_trust(
 singleton boolean primary key default true check(singleton),
 digest text not null check(digest ~ '^[a-f0-9]{64}$'));
alter table printflix.relay_trust enable row level security;
revoke all on printflix.relay_trust from public,anon,authenticated;

create function public.pf_printer_enrollment(p_device text default null,p_printer text default null,p_enabled boolean default null)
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
 return (select coalesce(jsonb_agg(jsonb_build_object('device',device,'printer',printer,'enabled',enabled) order by device,printer),'[]'::jsonb)
  from printflix.dispatch_devices where shop_id=sid);
end $$;
revoke all on function public.pf_printer_enrollment(text,text,boolean) from public,anon;
grant execute on function public.pf_printer_enrollment(text,text,boolean) to authenticated;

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
  if not printflix.op_allowed(sid,'dispatch') or printflix.suspended(sid) then return null;end if;
  perform pg_advisory_xact_lock(hashtextextended(sid::text||printer,0));
  if exists(select from printflix.counter_files c join printflix.orders x on x.id=c.order_id
    where x.shop_id=sid and c.device like '%:%' and split_part(c.device,':',2)=printer and (c.phase in ('submitting','review') or (c.phase='leased' and c.until_at>now()))) then return null;end if;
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
  if op='review' then return jsonb_build_object('ok',printflix.document_progress(sid,binding,o.id,ticket,'review',0));end if;
  if f.phase<>'leased' or f.until_at<=now() or printflix.suspended(sid) or not printflix.op_allowed(sid,'dispatch') then return null;end if;
  if op='start' then return jsonb_build_object('ok',printflix.document_progress(sid,binding,o.id,ticket,'submitting',0));end if;
  if op is distinct from 'document' then return null;end if;
 end if;
 return jsonb_build_object('job',o.id,'object',f.object_id,'ticket',f.lease,'duplex',o.quote->'duplex','colour',o.quote->'color','sides',o.quote->'totalPages');
end $$;
