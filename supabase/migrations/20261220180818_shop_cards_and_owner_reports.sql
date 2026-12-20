-- Preserve all existing orders, merchant settings and restrictions. No payment or dispatch calls.
create or replace function public.pf_order_availability(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('payAtShop',printflix.counter_available(s.id),'onlinePayment',false,'dispatch',false,
  'open',not s.paused and printflix.within_counter_hours(s.id),
  'reason',case when s.paused then 'closed' when not printflix.within_counter_hours(s.id) then 'hours'
   when not coalesce(c.enabled,false) then 'opt_out' when not printflix.counter_available(s.id) then 'paused' else 'available' end,
  'maxPages',c.max_pages,'maxPaise',c.max_paise,'expiryMinutes',c.expiry_minutes)
 from public.pf_shops s left join printflix.counter_order_settings c on c.shop_id=s.id
 where s.published and not printflix.suspended(s.id) and (s.handle=p_slug or s.slug=p_slug)
$$;
create function public.pf_shop_cards(p_slug text default null) returns setof jsonb
language sql stable security invoker set search_path='' as $$
 select to_jsonb(d)||jsonb_build_object('ordering',public.pf_order_availability(d.id))
 from public.pf_directory_map(p_slug) d
$$;
revoke all on function public.pf_shop_cards(text) from public,anon,authenticated;
grant execute on function public.pf_shop_cards(text) to anon,authenticated;

-- Owner-recorded walk-ins are separate from QR orders, gateway payments and printer meters.
create table printflix.walkin_book(
 shop_id uuid not null references public.pf_shops(id),event_id uuid not null,
 created_at timestamptz not null default now(),mono integer not null check(mono between 0 and 100000),
 colour integer not null check(colour between 0 and 100000),amount_paise integer not null check(amount_paise between 1 and 100000000),
 method text not null check(method in ('cash','upi')),primary key(shop_id,event_id),check(mono+colour>0)
);
create index pf_walkin_time on printflix.walkin_book(shop_id,created_at desc);
alter table printflix.walkin_book enable row level security;
revoke all on table printflix.walkin_book from public,anon,authenticated;
create function public.pf_log_walkin(p_event uuid,p_mono integer,p_colour integer,p_amount integer,p_method text)
returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid();
 if sid is null or printflix.suspended(sid) then raise exception 'Shop unavailable' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(sid::text,1));
 if (select count(*) from printflix.walkin_book where shop_id=sid and created_at>now()-interval '1 minute')>=60 then raise exception 'Too many entries';end if;
 insert into printflix.walkin_book(shop_id,event_id,mono,colour,amount_paise,method)
 values(sid,p_event,p_mono,p_colour,p_amount,p_method) on conflict(shop_id,event_id) do nothing;
 if not found and not exists(select from printflix.walkin_book where shop_id=sid and event_id=p_event
  and mono=p_mono and colour=p_colour and amount_paise=p_amount and method=p_method) then raise exception 'Entry conflict';end if;
 return true;
end $$;

create function public.pf_owner_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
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
  sum(case when (o.quote->>'color')::boolean then 0 else (o.quote->>'totalPages')::int end) bw,
  sum(case when (o.quote->>'color')::boolean then (o.quote->>'totalPages')::int else 0 end) colour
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
 'withinHours',printflix.within_counter_hours(s.id),
 'cashAllowed',printflix.op_allowed(s.id,'pay_at_shop') and printflix.op_allowed(s.id,'customer_orders') and not printflix.suspended(s.id),
 'kyc',(select jsonb_build_object('status',status,'payoutEnabled',payout_enabled,'verified',verified_at) from printflix.kyc where shop_id=s.id),
 'created',s.created_at,'billing',printflix.op_allowed(s.id,'billing'),
 'whatsapp',printflix.op_allowed(s.id,'whatsapp_orders'),'dispatch',printflix.op_allowed(s.id,'dispatch')
 ) into result;
 return result;
end $$;
revoke all on function public.pf_log_walkin(uuid,integer,integer,integer,text), public.pf_owner_report() from public,anon,authenticated;
grant execute on function public.pf_log_walkin(uuid,integer,integer,integer,text),public.pf_owner_report() to authenticated;
