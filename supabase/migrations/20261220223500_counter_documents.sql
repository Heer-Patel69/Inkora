-- Temporary files are private. Neither public tracking nor shop listings receive object IDs.
create table printflix.counter_files(
 order_id uuid primary key references printflix.orders(id) on delete cascade,
 object_id uuid unique not null,
 phase text not null default 'waiting' check(phase in ('waiting','queued','leased','submitting','review','printed','cancelled')),
 lease uuid, device text, until_at timestamptz, confirmed integer not null default 0);
create table printflix.accept_policy(shop_id uuid primary key references public.pf_shops(id),mode text not null check(mode in ('manual','auto','risk')),threshold integer not null check(threshold between 100 and 200000));
alter table printflix.accept_policy enable row level security;
revoke all on printflix.accept_policy from public,anon,authenticated;
create function public.pf_accept_policy(p_mode text,p_limit integer) returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid();
 if sid is null then raise exception 'Owner required' using errcode='42501';end if;
 insert into printflix.accept_policy values(sid,p_mode,p_limit) on conflict(shop_id) do update set mode=excluded.mode,threshold=excluded.threshold;
 return true;
end $$;
revoke all on function public.pf_accept_policy(text,integer) from public,anon;
grant execute on function public.pf_accept_policy(text,integer) to authenticated;
alter table printflix.counter_files enable row level security;
revoke all on printflix.counter_files from public,anon,authenticated;
create or replace function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode',case when o.quote?'documents' then 'UPLOADED' else 'BRING_TO_COUNTER' end)
$$;
CREATE OR REPLACE FUNCTION public.pf_create_document_request(p_slug text, p_request uuid, p_tracking uuid, p_mono integer, p_colour integer, p_duplex boolean, p_version bigint, p_object uuid, p_digest text, p_documents integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.pf_shops; cfg printflix.counter_order_settings; o printflix.orders; c printflix.counter_requests; token_hash text; request_hash text; total bigint; pages bigint; q jsonb;
begin
 if p_request is null or p_tracking is null or p_object is null or p_duplex is null or p_mono is null or p_colour is null or p_mono not between 0 and 500 or p_colour not between 0 and 500 or p_mono+p_colour<1 or p_documents is null or p_documents not between 1 and 10 or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'Invalid document'; end if;
 select * into s from public.pf_shops where handle=p_slug or slug=p_slug for share;
 if s.id is null then raise exception 'Shop unavailable'; end if;
 token_hash:=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex');
 request_hash:=encode(sha256(convert_to(jsonb_build_array(p_slug,p_mono,p_colour,p_duplex,p_version,p_digest,p_documents)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(s.id::text,0));
 select * into o from printflix.orders where shop_id=s.id and actor_hash=token_hash and request_key=p_request;
 if found then
  if o.request_hash<>request_hash then raise exception 'Request conflict'; end if;
  select * into c from printflix.counter_requests where order_id=o.id;
  return jsonb_build_object('order',printflix.counter_view(o,c),'stored',exists(select 1 from printflix.counter_files f where f.order_id=o.id and f.object_id=p_object));
 end if;
 if s.version is distinct from p_version or not printflix.counter_available(s.id) then raise exception 'Ordering unavailable or rates changed'; end if;
 select * into cfg from printflix.counter_order_settings where shop_id=s.id;
 pages:=p_mono+p_colour; total:=p_mono::bigint*s.bw+p_colour::bigint*s.color;
 if pages>cfg.max_pages or total>cfg.max_paise then raise exception 'Counter request exceeds limit'; end if;
 if (select count(*) from printflix.orders where shop_id=s.id and created_at>now()-interval '10 minutes')>=30 or (select count(*) from printflix.orders x join printflix.counter_requests r on r.order_id=x.id where x.shop_id=s.id and x.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and r.expires_at>now())>=50 then raise exception 'Counter busy'; end if;
 q:=jsonb_build_object('pages',pages,'copies',1,'color',p_colour>0,'monoSides',p_mono,'colourSides',p_colour,'duplex',p_duplex,'documents',p_documents,'totalPages',pages,'totalPaise',total,'currency','INR','rateVersion',s.version,'estimate',true,'fileUntil',now()+interval '24 hours');
 insert into printflix.orders(shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,payment,state) values(s.id,'QR',token_hash,p_request,request_hash,token_hash,q,'PENDING','COUNTER_PENDING') returning * into o;
 insert into printflix.counter_requests(order_id,expires_at) values(o.id,now()+make_interval(mins=>cfg.expiry_minutes)) returning * into c;
 insert into printflix.counter_events(order_id,event) values(o.id,'CREATED');
 if exists(select 1 from printflix.accept_policy p where p.shop_id=s.id and (p.mode='auto' or (p.mode='risk' and total<=p.threshold))) then
  update printflix.orders set state='COUNTER_ACCEPTED' where id=o.id returning * into o;
  insert into printflix.counter_events(order_id,event) values(o.id,'accept');
 end if;
 insert into printflix.counter_files(order_id,object_id,phase) values(o.id,p_object,case when o.state='COUNTER_ACCEPTED' then 'queued' else 'waiting' end);
 return jsonb_build_object('order',printflix.counter_view(o,c),'stored',true);
end $function$;
revoke all on function public.pf_create_document_request(text,uuid,uuid,integer,integer,boolean,bigint,uuid,text,integer) from public;
grant execute on function public.pf_create_document_request(text,uuid,uuid,integer,integer,boolean,bigint,uuid,text,integer) to anon,authenticated;

-- Release only to the authenticated shop after acceptance. Terminal states allow cleanup only.
create function public.pf_counter_file(p_order uuid,p_cleanup boolean,p_tracking uuid default null)
returns uuid language sql stable security definer set search_path='' as $$
 select f.object_id from printflix.counter_files f
 join printflix.orders o on o.id=f.order_id
 join public.pf_shops s on s.id=o.shop_id
 join printflix.counter_requests c on c.order_id=o.id
 where o.id=p_order and case when p_cleanup then
  (s.owner_id=auth.uid() or o.tracking_hash=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex'))
  and (o.state in ('COUNTER_READY','COUNTER_COLLECTED','COUNTER_CANCELLED') or (c.cash_received_at is null and c.expires_at<=now()) or o.created_at+interval '24 hours'<=now())
 else p_cleanup is false and s.owner_id=auth.uid() and not printflix.suspended(s.id)
  and o.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED')
  and (c.cash_received_at is not null or c.expires_at>now()) and o.created_at+interval '24 hours'>now()
 end
$$;
revoke all on function public.pf_counter_file(uuid,boolean,uuid) from public;
grant execute on function public.pf_counter_file(uuid,boolean,uuid) to anon,authenticated;
CREATE OR REPLACE FUNCTION public.pf_owner_counter_action(p_order uuid, p_action text, p_verified_paise bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o printflix.orders; c printflix.counter_requests; next_state text;
begin
 select x.* into o from printflix.orders x join public.pf_shops s on s.id=x.shop_id join printflix.counter_requests r on r.order_id=x.id where x.id=p_order and s.owner_id=auth.uid() for update of x;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 select * into c from printflix.counter_requests where order_id=o.id;
 if c.cash_received_at is null and c.expires_at<=now() then raise exception 'Request expired'; end if;
 if p_action in ('accept','cash') and (o.quote->>'fileUntil')::timestamptz<=now() then raise exception 'Request expired'; end if;
 if p_action='accept' and o.state='COUNTER_PENDING' then next_state:='COUNTER_ACCEPTED';
 elsif p_action='reject' and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') then next_state:='COUNTER_CANCELLED';
 elsif p_action='cash' and o.state='COUNTER_ACCEPTED' and p_verified_paise=(o.quote->>'totalPaise')::bigint and not printflix.suspended(o.shop_id) then
  next_state:='COUNTER_CASH_CONFIRMED';
  update printflix.counter_requests set cash_received_at=now(),updated_at=now() where order_id=o.id returning * into c;
 elsif p_action='ready' and o.state='COUNTER_CASH_CONFIRMED' then next_state:='COUNTER_READY';
 elsif p_action='collect' and o.state='COUNTER_READY' then next_state:='COUNTER_COLLECTED';
 else raise exception 'Action not allowed'; end if;
 -- Never use CAPTURED / NOT_REQUIRED or create a group: this is a manual cash record, not dispatch authorization.
 if p_action in ('ready','reject') and exists(select from printflix.counter_files where order_id=p_order and phase in ('leased','submitting','review')) then raise exception 'Review active job';end if;
 update printflix.counter_files set phase=case p_action when 'accept' then 'queued' when 'ready' then 'printed' when 'reject' then 'cancelled' else phase end where order_id=p_order;
 update printflix.orders set state=next_state where id=o.id returning * into o;
 insert into printflix.counter_events(order_id,event,actor) values(o.id,p_action,auth.uid());
 return printflix.counter_view(o,c);
end $function$
;
create or replace function public.pf_owner_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.pf_shops; start_at timestamptz:=(((now() at time zone 'Asia/Kolkata')::date-29)::timestamp at time zone 'Asia/Kolkata'); result jsonb;
begin
 select * into s from public.pf_shops where owner_id=auth.uid();
 if s.id is null then raise exception 'Owner required' using errcode='42501'; end if;
 with orders as (
  select o.id,o.created_at,o.quote,case when o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at<=now() then 'COUNTER_EXPIRED' else o.state end as state,c.cash_received_at
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id where o.shop_id=s.id
  and (o.created_at>=start_at or c.cash_received_at>=start_at or o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_READY') or (o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at>now()))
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
 'ready',count(*) filter(where state='COUNTER_READY'),'due',coalesce(sum((quote->>'totalPaise')::bigint) filter(where state in ('COUNTER_PENDING','COUNTER_ACCEPTED')),0)) from orders),
 'walkins',(select coalesce(jsonb_agg(to_jsonb(t) order by created_at desc),'[]'::jsonb) from
 (select event_id,created_at,mono,colour,amount_paise,method from printflix.walkin_book where shop_id=s.id order by created_at desc limit 100) t),
 'policy',coalesce((select jsonb_build_object('mode',mode,'limit',threshold) from printflix.accept_policy where shop_id=s.id),'{"mode":"manual","limit":5000}'::jsonb),
 'withinHours',printflix.within_counter_hours(s.id),
 'cashAllowed',printflix.op_allowed(s.id,'pay_at_shop') and printflix.op_allowed(s.id,'customer_orders') and not printflix.suspended(s.id),
 'kyc',(select jsonb_build_object('status',status,'payoutEnabled',payout_enabled,'verified',verified_at) from printflix.kyc where shop_id=s.id),
 'created',s.created_at,'billing',printflix.op_allowed(s.id,'billing'),
 'whatsapp',printflix.op_allowed(s.id,'whatsapp_orders'),'dispatch',printflix.op_allowed(s.id,'dispatch')
 ) into result;
 return result;
end $$;


-- Internal only. Dispatch stays gated until the signed agent implements this protocol.
create function printflix.claim_document(sid uuid,pc text,colour boolean,duplex boolean) returns printflix.counter_files
language plpgsql set search_path='' as $$
declare job printflix.counter_files;
begin
 if not printflix.op_allowed(sid,'dispatch') or printflix.suspended(sid) or pc is null then return null; end if;
 with candidate as (
  select o.id from printflix.orders o join printflix.counter_files f on f.order_id=o.id
  where o.shop_id=sid and o.state='COUNTER_CASH_CONFIRMED'
   and o.created_at+interval '24 hours'>now()+interval '2 minutes'
   and (f.phase='queued' or (f.phase='leased' and f.until_at<now()))
   and (colour or not (o.quote->>'color')::boolean) and (duplex or not (o.quote->>'duplex')::boolean)
  order by least((o.quote->>'totalPages')::int,100)+extract(epoch from now()-o.created_at)/6 desc,o.created_at,o.id
  limit 1 for update of o,f skip locked
 ) update printflix.counter_files f set phase='leased',lease=gen_random_uuid(),device=pc,until_at=now()+interval '90 seconds'
 from candidate where f.order_id=candidate.id returning f.* into job;
 return job;
end $$;
create function printflix.document_progress(sid uuid,pc text,job uuid,ticket uuid,stage text,sides integer) returns boolean
language plpgsql set search_path='' as $$
declare f printflix.counter_files; n integer;
begin
 select * into f from printflix.counter_files where order_id=job and device=pc and lease=ticket for update;
 if not found then return false;end if;
 select (quote->>'totalPages')::integer into n from printflix.orders where id=job and shop_id=sid and state='COUNTER_CASH_CONFIRMED';
 if n is null or sides is null or sides<f.confirmed or sides>n then return false;end if;
 if f.phase=stage and f.confirmed=sides then return true;end if;
 if stage='submitting' and f.phase='leased' and f.until_at>now() and sides=0 and printflix.op_allowed(sid,'dispatch') then
  update printflix.counter_files set phase='submitting',until_at=null where order_id=job;
 elsif stage='review' and f.phase='submitting' then
  update printflix.counter_files set phase='review',confirmed=sides where order_id=job;
 else return false;end if;
 return true;
end $$;
revoke all on function printflix.claim_document(uuid,text,boolean,boolean),printflix.document_progress(uuid,text,uuid,uuid,text,integer) from public,anon,authenticated;

