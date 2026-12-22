-- Number only committed counter requests. Preserve ticket_no as the pickup label.
begin;
set local lock_timeout='4s';
alter table printflix.counter_requests add column public_no bigint;
with numbered as (
 select o.id,1000+row_number() over(order by o.created_at,o.id) n
 from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
)
update printflix.counter_requests c set public_no=n from numbered where c.order_id=numbered.id;
alter table printflix.counter_requests alter column public_no set not null,add unique(public_no);
create table printflix.number_cursor(singleton boolean primary key check(singleton),last_no bigint not null);
alter table printflix.number_cursor enable row level security;
revoke all on printflix.number_cursor from public,anon,authenticated;
insert into printflix.number_cursor select true,coalesce(max(public_no),1000) from printflix.counter_requests;

-- A qualifying claim is a driver + IPP idle check. A fresh negative report overrides it.
create function printflix.live_printers(sid uuid)
returns table(identity_key text,colour boolean,duplex boolean,busy boolean)
language sql stable set search_path='' as $$
 select d.printer,coalesce(d.can_colour,false),coalesce(d.can_duplex,false),d.reported_status='Busy'
 from printflix.dispatch_devices d
 where d.shop_id=sid and d.enabled and printflix.op_allowed(sid,'dispatch')
 and d.service_seen>now()-interval '50 seconds'
 and d.summary_seen>now()-interval '35 seconds'
 and d.reported_status in ('Idle','Busy')
 and (d.last_idle_poll>now()-interval '40 seconds' or
      (d.reported_status='Busy' and d.last_idle_poll>now()-interval '10 minutes'))
$$;
create function printflix.admit_request() returns trigger language plpgsql set search_path='' as $$
declare o printflix.orders;
begin
 select * into strict o from printflix.orders where id=new.order_id;
 if not exists(select from printflix.live_printers(o.shop_id) p
   where (p.colour or not coalesce((o.quote->>'color')::boolean,false))
   and (p.duplex or not coalesce((o.quote->>'duplex')::boolean,false)))
 then raise exception 'No compatible printer online. Try again when the printer is connected.';end if;
 update printflix.number_cursor set last_no=last_no+1 where singleton returning last_no into new.public_no;
 return new;
end $$;
create trigger pf_online before insert on printflix.counter_requests for each row execute function printflix.admit_request();

-- Work estimate in minutes. Ignore expired files and jobs already awaiting inspection.
create function printflix.queue_eta(sid uuid,job uuid default null,needs_colour boolean default false,needs_duplex boolean default false)
returns integer language sql stable set search_path='' as $$
 with capable as (
  select count(distinct identity_key) n,bool_or(busy) busy from printflix.live_printers(sid)
  where (not needs_colour or colour) and (not needs_duplex or duplex)
 ), work as (
  select coalesce(sum(35+(o.quote->>'totalPages')::int*case when o.quote->>'color'='true' then 15 else 8 end),0) seconds
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id join printflix.counter_files f on f.order_id=o.id
  where o.shop_id=sid and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED')
  and (c.cash_received_at is not null or c.expires_at>now()) and o.created_at>now()-interval '24 hours'
  and f.phase in ('waiting','queued','leased','submitting')
  and (job is null or o.id=job or f.phase in ('leased','submitting') or o.created_at<=(select created_at from printflix.orders where id=job))
 )
 select case when n>0 then greatest(1,ceil(seconds/(60.0*n))::int)+case when busy then 1 else 0 end end from capable,work
$$;
revoke all on function printflix.live_printers(uuid),printflix.admit_request(),printflix.queue_eta(uuid,uuid,boolean,boolean) from public,anon,authenticated;

create or replace function public.pf_order_availability(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('payAtShop',printflix.counter_available(s.id) and p.n>0,'onlinePayment',false,'dispatch',p.n>0,
  'open',not s.paused and printflix.within_counter_hours(s.id),
  'reason',case when s.paused then 'closed' when not printflix.within_counter_hours(s.id) then 'hours'
   when not coalesce(c.enabled,false) then 'opt_out' when not printflix.counter_available(s.id) then 'paused'
   when p.n=0 then 'printer_offline' else 'available' end,
  'printers',p.n,'colour',coalesce(p.colour,false),'duplex',coalesce(p.duplex,false),'colourDuplex',coalesce(p.both,false),
  'eta',case when printflix.counter_available(s.id) then printflix.queue_eta(s.id) end,
  'maxPages',c.max_pages,'maxPaise',c.max_paise,'expiryMinutes',c.expiry_minutes)
 from public.pf_shops s left join printflix.counter_order_settings c on c.shop_id=s.id
 cross join lateral (select count(distinct identity_key) n,bool_or(colour) colour,bool_or(duplex) duplex,bool_or(colour and duplex) both from printflix.live_printers(s.id)) p
 where s.published and not printflix.suspended(s.id) and (s.handle=p_slug or s.slug=p_slug)
$$;
create or replace function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'number',c.public_no::text,
 'eta',case when o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') and o.quote->>'automation'='true'
 then printflix.queue_eta(o.shop_id,o.id,coalesce((o.quote->>'color')::boolean,false),coalesce((o.quote->>'duplex')::boolean,false)) end,
 'reference',coalesce(lpad(c.ticket_no::text,4,'0'),'PF-'||upper(substr(replace(o.id::text,'-',''),1,10))),'sortGroup',c.sort_group,'marked',c.marked,'presentUntil',case when o.state='COUNTER_READY' then c.present_until end,'legacyReference','PF-'||upper(substr(replace(o.id::text,'-',''),1,10)),
 'phase',(select case when phase='waiting' and o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_ACCEPTED') and o.quote->>'automation'='true' then 'held' else phase end from printflix.counter_files where order_id=o.id),
 'confirmedSides',(select case when phase='printed' then (o.quote->>'totalPages')::int when confirmed>0 then confirmed end from printflix.counter_files where order_id=o.id),
 'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and not exists(select 1 from printflix.counter_files where order_id=o.id and phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode',case when o.quote?'documents' then 'UPLOADED' else 'BRING_TO_COUNTER' end)
$$;

-- Only the trusted Pages relay can resolve a public number. Return no receipt fields.
create function public.pf_number_status(proof text,num bigint) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('state',v->'state','phase',v->'phase','eta',v->'eta','quote',jsonb_build_object('automation',v->'quote'->'automation'))
 from (select printflix.counter_view(o,c) v from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
 where c.public_no=num and length(proof)=64 and exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))) x
$$;
-- Completion comes only from the exact submitting device and one-shot lease.
create function public.pf_complete_print(sid uuid,pc text,printer text,proof text,ticket uuid,job_code text,impressions integer,sheets integer,ipp_id integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o printflix.orders; f printflix.counter_files; n integer;
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.dispatch_devices a
  where a.shop_id=sid and a.device=pc and a.printer=pf_complete_print.printer and a.enabled
  and a.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')) then return null;end if;
 select x.* into o from printflix.orders x join printflix.counter_files y on y.order_id=x.id
 where x.shop_id=sid and y.lease=ticket and y.device=pc||':'||printer and x.quote->>'automation'='true'
 and upper(substr(replace(x.id::text,'-',''),1,10))=job_code for update of x,y;
 if not found then return null;end if;
 select * into f from printflix.counter_files where order_id=o.id;
 if f.phase='printed' and o.state in ('COUNTER_READY','COUNTER_COLLECTED') then return jsonb_build_object('ok',true);end if;
 n:=(o.quote->>'totalPages')::int;
 if o.state not in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') or f.phase not in ('submitting','review') or f.confirmed<>0
  or coalesce(ipp_id,0)<1 or impressions is distinct from n or sheets is distinct from
    (case when o.quote->>'duplex'='true' then (n+1)/2 else n end)
 then return null;end if;
 update printflix.counter_files set phase='printed',confirmed=n where order_id=o.id;
 update printflix.orders set state='COUNTER_READY' where id=o.id;
 insert into printflix.counter_events(order_id,event) values(o.id,'ready');
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.pf_complete_print(uuid,text,text,text,uuid,text,integer,integer,integer),public.pf_number_status(text,bigint) from public,anon,authenticated;
grant execute on function public.pf_complete_print(uuid,text,text,text,uuid,text,integer,integer,integer),public.pf_number_status(text,bigint) to anon;
create or replace function public.pf_service_status(sid uuid,pc text,proof text,readings jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if length(proof) is distinct from 64 or not exists(
  select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')
 ) then raise exception 'Unauthorized' using errcode='42501';end if;
 if readings is not null and (jsonb_typeof(readings)<>'object' or octet_length(readings::text)>4096) then
  raise exception 'Invalid report';
 end if;
 -- A null report is a service heartbeat. Missing IPP identities never
 -- replace or enroll a printer. Only retain bounded, normalized labels.
 update printflix.dispatch_devices d
 set service_seen=case when readings is null then now() else d.service_seen end,
 summary_seen=case when readings is not null then now() else d.summary_seen end,
 reported_status=case when readings is null then d.reported_status
   when readings->>d.printer in ('Idle','Busy','Paper out','Paper jam','Cover open','Toner empty','Low toner','Offline','Error','Unknown','Reading IPP','IPP unavailable','Incomplete IPP','Queue unknown','IPP stale','Check printer','Identity unknown','A4 not reported') then readings->>d.printer
   else 'No matching IPP reading' end
 where d.shop_id=sid and d.device=pc and d.enabled
 and d.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')
 and coalesce(case when readings is null then d.service_seen else d.summary_seen end,'-infinity'::timestamptz)<now()-interval '5 seconds';
end $$;
notify pgrst,'reload schema';
commit;
