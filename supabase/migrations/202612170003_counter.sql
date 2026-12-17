-- Public counter information is separate from private stock and logins.
create table public.pf_counter_info (
 shop_id uuid primary key references public.pf_shops(id), hours jsonb not null default '[]',
 notice text not null default '' check(length(notice)<=150),
 products jsonb not null default '[]', version int not null default 1,
 check(jsonb_typeof(hours)='array' and jsonb_array_length(hours) in (0,7) and octet_length(hours::text)<=2048),
 check(jsonb_typeof(products)='array' and jsonb_array_length(products)<=100 and octet_length(products::text)<=32000)
);
alter table public.pf_counter_info enable row level security;
revoke all on public.pf_counter_info from public,anon,authenticated;
grant select,insert(shop_id,hours,notice,products),update(hours,notice,products) on public.pf_counter_info to authenticated;
create policy owner_counter on public.pf_counter_info to authenticated
using (exists(select from public.pf_shops s where s.id=shop_id and s.owner_id=(select auth.uid())))
with check (exists(select from public.pf_shops s where s.id=shop_id and s.owner_id=(select auth.uid())));
create trigger pf_counter_updated before update on public.pf_counter_info for each row execute function printflix.shop_version();
create function public.pf_counter(p_slug text) returns table(hours jsonb,notice text,products jsonb)
 language sql stable security definer set search_path='' as $$
 select c.hours,c.notice,c.products from public.pf_counter_info c join public.pf_shops s on s.id=c.shop_id where s.published and s.slug=p_slug
$$;
revoke all on function public.pf_counter(text) from public;
grant execute on function public.pf_counter(text) to anon,authenticated;
create function public.pf_recent_stock() returns table (sku text,units int,created_at timestamptz)
 language sql stable security definer set search_path='' as $$
 select m.sku,m.units,m.created_at from printflix.inventory_movements m join public.pf_shops s on s.id=m.shop_id where s.owner_id=auth.uid() order by m.created_at desc,m.id limit 50
$$;
revoke all on function public.pf_recent_stock() from public,anon;
grant execute on function public.pf_recent_stock() to authenticated;