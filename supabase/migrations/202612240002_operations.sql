begin;
create table printflix.catalog_items(
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 2 and 80),
 unit text not null check(length(unit) between 1 and 36),
 price integer not null check(price between 1 and 100000000), visible boolean not null,
 updated_at timestamptz not null default now(), changed_by uuid not null references auth.users(id)
);
alter table printflix.catalog_items enable row level security;
revoke all on printflix.catalog_items from public,anon,authenticated;
create function public.pf_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('title',title,'unit',unit,'price',price) order by title),'[]')
 from printflix.catalog_items where visible
$$;
create function public.pf_staff_product(item uuid,title_text text,pack text,paise integer,show_item boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.pf_staff_verified() is distinct from true then raise exception 'Forbidden' using errcode='42501'; end if;
 if item is null then
  insert into printflix.catalog_items(title,unit,price,visible,changed_by) values(trim(title_text),trim(pack),paise,show_item,auth.uid());
 else
  update printflix.catalog_items set title=trim(title_text),unit=trim(pack),price=paise,visible=show_item,updated_at=now(),changed_by=auth.uid() where id=item;
  if not found then raise exception 'Missing product';end if;
 end if;
 return true;
end $$;
revoke all on function public.pf_catalog(),public.pf_staff_product(uuid,text,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.pf_catalog() to anon,authenticated;
grant execute on function public.pf_staff_product(uuid,text,text,integer,boolean) to authenticated;

create or replace function public.pf_staff_controls() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.pf_staff_verified() is distinct from true then raise exception 'Forbidden' using errcode='42501'; end if;
 return (
 with jobs as (
  select o.shop_id,count(*) orders,count(*) filter(where o.state='COUNTER_COLLECTED') collected,
  coalesce(sum(f.confirmed),0) sides,
  coalesce(sum((o.quote->>'totalPaise')::bigint) filter(where c.cash_received_at is not null),0) cash
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
  left join printflix.counter_files f on f.order_id=o.id group by o.shop_id
 ), walk as (
  select shop_id,sum(mono+colour) sides,sum(amount_paise) cash from printflix.walkin_book group by shop_id
 ), devices as (
  select shop_id,count(distinct printer) filter(where enabled and service_seen>now()-interval '90 seconds' and summary_seen>now()-interval '90 seconds' and reported_status in ('Idle','Busy')) online
  from printflix.dispatch_devices group by shop_id
 )
 select jsonb_build_object('flags',(select jsonb_agg(to_jsonb(c) order by scope,feature) from printflix.operation_controls c),
 'shops',coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'published',s.published,'listed',s.listed,
 'slug',coalesce(s.handle,s.slug),'orders',coalesce(j.orders,0),'collected',coalesce(j.collected,0),
 'sides',coalesce(j.sides,0),'cash',coalesce(j.cash,0),'walkPages',coalesce(w.sides,0),'walkCash',coalesce(w.cash,0),
 'online',coalesce(d.online,0),'partner',replace(r.code,'-',''),'access',printflix.op_allowed(s.id,'customer_orders'),
 'suspended',printflix.suspended(s.id),'available',printflix.counter_available(s.id) and coalesce(d.online,0)>0) order by s.name),'[]'),
 'partners',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'city',a.city,'status',a.status,
 'code',replace(c.code,'-','')) order by a.created_at desc),'[]') from public.pf_partner_applications a left join printflix.partner_codes c on c.application=a.id),
 'products',(select coalesce(jsonb_agg(to_jsonb(i)-'changed_by' order by title),'[]') from printflix.catalog_items i))
 from public.pf_shops s left join jobs j on j.shop_id=s.id left join walk w on w.shop_id=s.id
 left join devices d on d.shop_id=s.id left join printflix.shop_referrals r on r.shop=s.id);
end $$;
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
  if m is not null then
   m:=jsonb_build_object('total',(m->>'total')::int,'mono',(m->>'mono')::int,'colour',(m->>'colour')::int);
   if item->'copies'->>'printTotal' ~ '^[0-9]{1,9}$' then
    m:=m||jsonb_build_object('printTotal',(item->'copies'->>'printTotal')::int);
   end if;
  end if;
  update printflix.dispatch_devices d set queue_name=left(item->>'name',110),
   meter=case when m is null then d.meter else m end,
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
