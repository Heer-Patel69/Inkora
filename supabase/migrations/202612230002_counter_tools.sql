begin;
set local lock_timeout='4s';
alter table public.pf_shops add column if not exists listed boolean not null default true;
grant update(listed) on public.pf_shops to authenticated;
alter table printflix.dispatch_devices
 add column if not exists meter jsonb,
 add column if not exists meter_seen timestamptz,
 add column if not exists queue_name text,
 add column if not exists allow_mono boolean not null default true,
 add column if not exists allow_colour boolean not null default true,
 add column if not exists allow_duplex boolean not null default true;
create or replace function public.pf_directory(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.slug,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s where s.published and not printflix.suspended(s.id) and ((p_slug is null and s.listed) or s.slug=p_slug) order by s.name,s.slug limit 100
$$;
create or replace function public.pf_directory_named(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s where s.published and not printflix.suspended(s.id) and ((p_slug is null and s.listed) or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;
create or replace function public.pf_directory_map(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint,lat double precision,lon double precision)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version,m.lat,m.lon from public.pf_shops s left join printflix.owner_map m on m.shop_id=s.id where s.published and not printflix.suspended(s.id) and ((p_slug is null and s.listed) or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;

create or replace function public.pf_routing(p_device text,p_printer text,p_mono boolean,p_colour boolean,p_duplex boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 update printflix.dispatch_devices d set allow_mono=p_mono,allow_colour=p_colour,allow_duplex=p_duplex
 from public.pf_shops s where s.owner_id=auth.uid() and d.shop_id=s.id and d.device=p_device and d.printer=p_printer
 and (p_mono or p_colour) and (not p_colour or d.can_colour is true) and (not p_duplex or d.can_duplex is true);
 if not found then raise exception 'Check printer settings';end if;
end $$;
revoke all on function public.pf_routing(text,text,boolean,boolean,boolean) from public,anon;
grant execute on function public.pf_routing(text,text,boolean,boolean,boolean) to authenticated;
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
 return (select coalesce(jsonb_agg(jsonb_build_object('device',device,'printer',printer,'enabled',enabled,'lastPoll',last_idle_poll,'serviceSeen',service_seen,'summarySeen',summary_seen,'reportedStatus',reported_status,'name',queue_name,'meter',meter,'meterSeen',meter_seen,'allowMono',allow_mono,'allowColour',allow_colour,'allowDuplex',allow_duplex,'duplex',can_duplex,'colour',can_colour) order by device,printer),'[]'::jsonb)
  from printflix.dispatch_devices where shop_id=sid);
end $$;
create or replace function printflix.routes(sid uuid)
returns table(identity_key text,colour boolean,duplex boolean,busy boolean,mono boolean)
language sql stable set search_path='' as $$
 select d.printer,(coalesce(d.can_colour,false) and d.allow_colour),(coalesce(d.can_duplex,false) and d.allow_duplex),d.reported_status='Busy',d.allow_mono
 from printflix.dispatch_devices d
 where (d.allow_mono or (d.can_colour and d.allow_colour)) and d.shop_id=sid and d.enabled and printflix.op_allowed(sid,'dispatch')
 and d.service_seen>now()-interval '50 seconds'
 and d.summary_seen>now()-interval '35 seconds'
 and d.reported_status in ('Idle','Busy')
 and (d.last_idle_poll>now()-interval '40 seconds' or
      (d.reported_status='Busy' and d.last_idle_poll>now()-interval '10 minutes'))
$$;
revoke all on function printflix.routes(uuid) from public,anon,authenticated;
create or replace function printflix.live_printers(sid uuid)
returns table(identity_key text,colour boolean,duplex boolean,busy boolean)
language sql stable set search_path='' as $$
 select identity_key,colour,duplex,busy from printflix.routes(sid)
$$;
create or replace function printflix.admit_request() returns trigger language plpgsql set search_path='' as $$
declare o printflix.orders;
begin
 select * into strict o from printflix.orders where id=new.order_id;
 if not exists(select from printflix.routes(o.shop_id) p
   where (p.mono or (o.quote->>'color'='true' and coalesce((o.quote->>'monoSides')::int,0)=0))
   and (p.colour or not coalesce((o.quote->>'color')::boolean,false))
   and (p.duplex or not coalesce((o.quote->>'duplex')::boolean,false)))
 then raise exception 'No compatible printer online. Try again when the printer is connected.';end if;
 update printflix.number_cursor set last_no=last_no+1 where singleton returning last_no into new.public_no;
 return new;
end $$;
create or replace function public.pf_order_availability(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('payAtShop',printflix.counter_available(s.id) and p.n>0,'onlinePayment',false,'dispatch',p.n>0,
  'open',not s.paused and printflix.within_counter_hours(s.id),
  'reason',case when s.paused then 'closed' when not printflix.within_counter_hours(s.id) then 'hours'
   when not coalesce(c.enabled,false) then 'opt_out' when not printflix.counter_available(s.id) then 'paused'
   when p.n=0 then 'printer_offline' else 'available' end,
  'printers',p.n,'mono',coalesce(p.mono,false),'monoDuplex',coalesce(p.md,false),'colour',coalesce(p.colour,false),'duplex',coalesce(p.duplex,false),'colourDuplex',coalesce(p.both,false),
  'eta',case when printflix.counter_available(s.id) then printflix.queue_eta(s.id) end,
  'maxPages',c.max_pages,'maxPaise',c.max_paise,'expiryMinutes',c.expiry_minutes)
 from public.pf_shops s left join printflix.counter_order_settings c on c.shop_id=s.id
 cross join lateral (select count(distinct identity_key) n,bool_or(mono) mono,bool_or(mono and duplex) md,bool_or(colour) colour,bool_or(duplex) duplex,bool_or(colour and duplex) both from printflix.routes(s.id)) p
 where s.published and not printflix.suspended(s.id) and (s.handle=p_slug or s.slug=p_slug)
$$;

-- Preserve existing lease / review rules, including retired pairings.
do $patch$
declare src text:=pg_get_functiondef('public.pf_dispatch(uuid,text,text,text,text,uuid,boolean,boolean)'::regprocedure);
 cur text:=$old$and (colour or x.quote->>'color'='false') and (duplex or x.quote->>'duplex'='false')$old$;
begin
 if strpos(src,'route.allow_mono')>0 then return;end if;
 if strpos(src,cur)=0 then raise exception 'Unexpected dispatcher';end if;
 execute replace(src,cur,cur||$filter$
   and exists(select 1 from printflix.dispatch_devices route
      where route.shop_id=sid and route.device=pc and route.printer=pf_dispatch.printer and route.enabled
      and (route.allow_mono or (x.quote->>'color'='true' and coalesce((x.quote->>'monoSides')::int,0)=0))
      and (route.allow_colour or x.quote->>'color'='false')
      and (route.allow_duplex or x.quote->>'duplex'='false'))$filter$);
end $patch$;

-- Only the authenticated device relay can read these short numbers.
create or replace function public.pf_order_alerts(sid uuid,pc text,proof text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))
 or not exists(select from printflix.dispatch_devices d where d.shop_id=sid and d.device=pc and d.enabled)
 then raise exception 'Unauthorized' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(c.public_no order by c.public_no),'[]'::jsonb)
 from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
 where o.shop_id=sid and o.created_at>now()-interval '10 minutes' and o.state not in ('COUNTER_CANCELLED','COUNTER_EXPIRED','COUNTER_COLLECTED'));
end $$;
revoke all on function public.pf_order_alerts(uuid,text,text) from public;
revoke all on function public.pf_order_alerts(uuid,text,text) from anon,authenticated;
create or replace function public.pf_agent_panel(sid uuid,pc text,proof text,devices jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; m jsonb; alerts jsonb;
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))
 then raise exception 'Unauthorized' using errcode='42501';end if;
 if jsonb_typeof(devices)<>'array' or octet_length(devices::text)>24000 then raise exception 'Bad readings'; end if;
 for item in select value from jsonb_array_elements(devices) loop
  m:=item->'copies';
  if m is not null and (jsonb_typeof(m)<>'object' or not coalesce((m->>'mono' ~ '^[0-9]{1,9}$' and m->>'colour' ~ '^[0-9]{1,9}$' and m->>'total' ~ '^[0-9]{1,9}$'),false))
  then m:=null;end if;
  if m is not null and (m->>'mono')::int+(m->>'colour')::int<>(m->>'total')::int then m:=null;end if;
  update printflix.dispatch_devices d set queue_name=left(item->>'name',110),
   meter=case when m is null then d.meter else jsonb_build_object('total',(m->>'total')::int,'mono',(m->>'mono')::int,'colour',(m->>'colour')::int) end,
   meter_seen=case when m is null then d.meter_seen else now() end
   where d.shop_id=sid and d.device=pc and d.printer=item->>'identity'
    and d.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')
    and (d.queue_name is distinct from left(item->>'name',110) or (m is not null and (d.meter is distinct from m or d.meter_seen<now()-interval '1 minute')));
 end loop;
 if exists(select from printflix.dispatch_devices where shop_id=sid and device=pc and enabled)
 then alerts:=public.pf_order_alerts(sid,pc,proof);end if;
 return alerts;
end $$;
revoke all on function public.pf_agent_panel(uuid,text,text,jsonb) from public;
grant execute on function public.pf_agent_panel(uuid,text,text,jsonb) to anon,authenticated;
commit;
