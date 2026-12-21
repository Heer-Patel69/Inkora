-- Explicit device rollout. Never upgrade existing manually accessible orders to physical jobs.
create table printflix.dispatch_devices(shop_id uuid references public.pf_shops(id),device text not null,printer text not null,secret_hash text not null,enabled boolean not null default false,primary key(shop_id,device,printer));
alter table printflix.dispatch_devices enable row level security;
revoke all on printflix.dispatch_devices from public,anon,authenticated;
-- Only the tracking bearer can retrieve the pickup challenge. Preserve pre-migration receipts.
create or replace function printflix.pickup_number(h text) returns bigint language sql immutable strict set search_path='' as $$
 select ('x'||substr(encode(sha256(convert_to('pickup-v1:'||h,'UTF8')),'hex'),1,12))::bit(48)::bigint % 100000000
$$;
revoke all on function printflix.pickup_number(text) from public, anon, authenticated;
create or replace function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'reference','PF-'||upper(substr(replace(o.id::text,'-',''),1,10)),
 'phase',(select phase from printflix.counter_files where order_id=o.id),
 'confirmedSides',(select case when phase='printed' then (o.quote->>'totalPages')::int when confirmed>0 then confirmed end from printflix.counter_files where order_id=o.id),
 'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and not exists(select 1 from printflix.counter_files where order_id=o.id and phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode',case when o.quote?'documents' then 'UPLOADED' else 'BRING_TO_COUNTER' end)
$$;
CREATE OR REPLACE FUNCTION public.pf_create_document_request(p_slug text, p_request uuid, p_tracking uuid, p_mono integer, p_colour integer, p_duplex boolean, p_version bigint, p_object uuid, p_digest text, p_documents integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.pf_shops; cfg printflix.counter_order_settings; o printflix.orders; c printflix.counter_requests; token_hash text; request_hash text; total bigint; pages bigint; q jsonb;
begin
 if p_request is null or p_tracking is null or p_object is null or p_duplex is null or p_mono is null or p_colour is null or p_mono not between 0 and 500 or p_colour not between 0 and 500 or p_mono+p_colour<1 or p_documents is null or p_documents not between 1 and (p_mono+p_colour) or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'Invalid document'; end if;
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
 q:=jsonb_build_object('automation',printflix.op_allowed(s.id,'dispatch') and exists(select 1 from printflix.dispatch_devices where shop_id=s.id and enabled),'pages',pages,'copies',1,'color',p_colour>0,'monoSides',p_mono,'colourSides',p_colour,'duplex',p_duplex,'pickupRequired',true,'documents',p_documents,'totalPages',pages,'totalPaise',total,'currency','INR','rateVersion',s.version,'estimate',true,'fileUntil',now()+interval '24 hours');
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
 if c.cash_received_at is null and c.expires_at<=now() and o.state<>'COUNTER_READY' and not exists(select from printflix.counter_files where order_id=o.id and phase in ('review','submitting')) then raise exception 'Request expired'; end if;
 if (p_action='accept' or (p_action='cash' and o.quote->>'automation' is distinct from 'true')) and (o.quote->>'fileUntil')::timestamptz<=now() then raise exception 'Request expired'; end if;
 if p_action='accept' and o.state='COUNTER_PENDING' then next_state:='COUNTER_ACCEPTED';
 elsif p_action='reject' and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') then next_state:='COUNTER_CANCELLED';
 elsif p_action='cash' and c.cash_received_at is null and (o.state='COUNTER_ACCEPTED' or o.state='COUNTER_READY') and p_verified_paise=(o.quote->>'totalPaise')::bigint and not printflix.suspended(o.shop_id) then
  next_state:=case when o.state='COUNTER_READY' then o.state else 'COUNTER_CASH_CONFIRMED' end;
  update printflix.counter_requests set cash_received_at=now(),updated_at=now() where order_id=o.id returning * into c;
 elsif p_action='ready' and (o.state='COUNTER_CASH_CONFIRMED' or (o.state='COUNTER_ACCEPTED' and o.quote->>'automation'='true')) then next_state:='COUNTER_READY';
 elsif p_action='collect' and c.cash_received_at is not null and o.state='COUNTER_READY' then
  if o.quote->>'pickupRequired'='true' and p_verified_paise is distinct from printflix.pickup_number(o.tracking_hash) then raise exception 'Check pickup code'; end if;
  next_state:='COUNTER_COLLECTED';
 else raise exception 'Action not allowed'; end if;
 -- Never use CAPTURED / NOT_REQUIRED or create a group: this is a manual cash record, not dispatch authorization.
 if p_action='ready' and o.quote->>'automation'='true' and not exists(select 1 from printflix.counter_files where order_id=p_order and phase='review') then raise exception 'Await print review';end if;
 if p_action in ('ready','reject') and exists(select from printflix.counter_files where order_id=p_order and (phase in ('leased','submitting') or (phase='review' and (p_action<>'ready' or o.quote->>'automation' is distinct from 'true')))) then raise exception 'Review active job';end if;
 update printflix.counter_files set phase=case p_action when 'accept' then 'queued' when 'ready' then 'printed' when 'reject' then 'cancelled' else phase end where order_id=p_order;
 update printflix.orders set state=next_state where id=o.id returning * into o;
 insert into printflix.counter_events(order_id,event,actor) values(o.id,p_action,auth.uid());
 return printflix.counter_view(o,c);
end $function$
;
create or replace function public.pf_track_counter(p_tracking uuid,p_cancel boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare o printflix.orders; c printflix.counter_requests;
begin
 select x.* into o from printflix.orders x join printflix.counter_requests r on r.order_id=x.id where x.tracking_hash=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex') for update of x;
 if not found then return null; end if;
 select * into c from printflix.counter_requests where order_id=o.id;
 if p_cancel and not exists(select 1 from printflix.counter_files where order_id=o.id and phase in ('submitting','review')) and c.cash_received_at is null and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at>now() then
  update printflix.orders set state='COUNTER_CANCELLED' where id=o.id returning * into o;
  insert into printflix.counter_events(order_id,event) values(o.id,'CUSTOMER_CANCELLED');
 end if;
 return printflix.counter_view(o,c) || case when o.state='COUNTER_READY' and o.quote->>'pickupRequired'='true' then jsonb_build_object('pickup',lpad(printflix.pickup_number(o.tracking_hash)::text,8,'0')) else '{}'::jsonb end;
end $$;
create or replace function public.pf_counter_file(p_order uuid,p_cleanup boolean,p_tracking uuid default null)
returns uuid language sql stable security definer set search_path='' as $$
 select f.object_id from printflix.counter_files f
 join printflix.orders o on o.id=f.order_id
 join public.pf_shops s on s.id=o.shop_id
 join printflix.counter_requests c on c.order_id=o.id
 where o.id=p_order and case when p_cleanup then
  (s.owner_id=auth.uid() or o.tracking_hash=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex'))
  and f.phase not in ('submitting','review') and (o.state in ('COUNTER_READY','COUNTER_COLLECTED','COUNTER_CANCELLED') or (c.cash_received_at is null and c.expires_at<=now()) or o.created_at+interval '24 hours'<=now())
 else o.quote->>'automation' is distinct from 'true' and p_cleanup is false and s.owner_id=auth.uid() and not printflix.suspended(s.id)
  and o.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED')
  and (c.cash_received_at is not null or c.expires_at>now()) and o.created_at+interval '24 hours'>now()
 end
$$;
-- Authorization is independent of owner sessions. Only hashed relay capabilities are stored.
create function public.pf_dispatch(sid uuid,pc text,printer text,proof text,op text,ticket uuid default null,colour boolean default false,duplex boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f printflix.counter_files; o printflix.orders; binding text;
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.dispatch_devices a
   where a.shop_id=sid and a.device=pc and a.printer=pf_dispatch.printer and a.enabled
   and a.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise exception 'Unauthorized' using errcode='42501';end if;
 binding:=pc||':'||printer;
 if op='claim' then
  if not printflix.op_allowed(sid,'dispatch') or printflix.suspended(sid) then return null;end if;
  perform pg_advisory_xact_lock(hashtextextended(sid::text||printer,0));
  if exists(select from printflix.counter_files c join printflix.orders x on x.id=c.order_id
    where x.shop_id=sid and substr(c.device,length(pc)+2)=printer and (c.phase in ('submitting','review') or (c.phase='leased' and c.until_at>now()))) then return null;end if;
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
    where x.shop_id=sid and x.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') and x.quote->>'automation'='true'
    and c.lease=ticket and c.device=binding for update of x,c;
  if not found then return null;end if;
  select * into f from printflix.counter_files where order_id=o.id;
  if op='review' then return jsonb_build_object('ok',printflix.document_progress(sid,binding,o.id,ticket,'review',0));end if;
  if f.phase<>'leased' or f.until_at<=now() or printflix.suspended(sid) or not printflix.op_allowed(sid,'dispatch') then return null;end if;
  if op='start' then return jsonb_build_object('ok',printflix.document_progress(sid,binding,o.id,ticket,'submitting',0));end if;
  if op is distinct from 'document' then return null;end if;
 end if;
 return jsonb_build_object('job',o.id,'object',f.object_id,'ticket',f.lease,'duplex',o.quote->'duplex','colour',o.quote->'color','sides',o.quote->'totalPages');
end $$;
revoke all on function public.pf_dispatch(uuid,text,text,text,text,uuid,boolean,boolean) from public;
grant execute on function public.pf_dispatch(uuid,text,text,text,text,uuid,boolean,boolean) to anon;
create or replace function printflix.document_progress(sid uuid,pc text,job uuid,ticket uuid,stage text,sides integer) returns boolean
language plpgsql set search_path='' as $$
declare f printflix.counter_files; n integer;
begin
 select * into f from printflix.counter_files where order_id=job and device=pc and lease=ticket for update;
 if not found then return false;end if;
 select (quote->>'totalPages')::integer into n from printflix.orders where id=job and shop_id=sid and (state='COUNTER_CASH_CONFIRMED' or (state='COUNTER_ACCEPTED' and quote->>'automation'='true'));
 if n is null or sides is null or sides<f.confirmed or sides>n then return false;end if;
 if f.phase=stage and f.confirmed=sides then return true;end if;
 if stage='submitting' and f.phase='leased' and f.until_at>now() and sides=0 and printflix.op_allowed(sid,'dispatch') then
  update printflix.counter_files set phase='submitting',until_at=null where order_id=job;
 elsif stage='review' and f.phase='submitting' then
  update printflix.counter_files set phase='review',confirmed=sides where order_id=job;
 else return false;end if;
 return true;
end $$;
