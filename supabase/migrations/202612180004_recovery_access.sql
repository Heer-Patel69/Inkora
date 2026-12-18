-- Legacy directory RPCs must obey the same fraud restriction as the current route.
create or replace function public.pf_directory(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.slug,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s where s.published and not printflix.suspended(s.id) and (p_slug is null or s.slug=p_slug) order by s.name,s.slug limit 100
$$;
create or replace function public.pf_directory_named(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s where s.published and not printflix.suspended(s.id) and (p_slug is null or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;
create or replace function public.pf_counter(p_slug text) returns table(hours jsonb,notice text,products jsonb)
language sql stable security definer set search_path='' as $$
 select c.hours,c.notice,c.products from public.pf_counter_info c join public.pf_shops s on s.id=c.shop_id where s.published and not printflix.suspended(s.id) and (s.slug=p_slug or s.handle=p_slug)
$$;
-- Explicit open switch and configured hours are independent requirements. No hours means manual open status.
create function printflix.within_counter_hours(shop uuid) returns boolean language plpgsql stable set search_path='' as $$
declare hours jsonb; h jsonb; previous jsonb; local_now timestamp:=now() at time zone 'Asia/Kolkata'; day_idx integer:=extract(dow from local_now); t text:=to_char(local_now,'HH24:MI');
begin
 select c.hours into hours from public.pf_counter_info c where c.shop_id=shop;
 if hours is null or hours='[]'::jsonb then return true; end if;
 if jsonb_array_length(hours)<>7 then return false; end if;
 h:=hours->day_idx; previous:=hours->((day_idx+6)%7);
 -- A schedule with missing or malformed slots fails closed. Overnight hours continue into the following day.
 if h->>'closed'='false' and h->>'from' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and h->>'to' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
  if (h->>'from'<h->>'to' and t>=h->>'from' and t<h->>'to') or (h->>'from'>h->>'to' and t>=h->>'from') then return true; end if;
 end if;
 if previous->>'closed'='false' and previous->>'from' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and previous->>'to' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and previous->>'from'>previous->>'to' and t<previous->>'to' then return true;end if;
 return false;
end $$;
create or replace function printflix.counter_available(shop uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.pf_shops s join printflix.counter_order_settings c on c.shop_id=s.id where s.id=shop and s.published and not s.paused and c.enabled and printflix.within_counter_hours(s.id) and printflix.op_allowed(shop,'pay_at_shop') and printflix.op_allowed(shop,'customer_orders') and not printflix.suspended(shop))
$$;
revoke all on function printflix.within_counter_hours(uuid),printflix.counter_available(uuid),printflix.op_allowed(uuid,text),printflix.suspended(uuid),printflix.shop_guard(),printflix.counter_view(printflix.orders,printflix.counter_requests) from public,anon,authenticated;
