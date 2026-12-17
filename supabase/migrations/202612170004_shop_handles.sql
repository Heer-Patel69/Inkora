create table printflix.shop_links (
 handle text primary key, shop_id uuid unique not null
);
revoke all on printflix.shop_links from public,anon,authenticated;
create function printflix.reserve_handle(shop_id_in uuid,shop_name text) returns text
language plpgsql security definer set search_path='' as $$
declare
 base text := trim(both '-' from regexp_replace(lower(shop_name), '[^a-z0-9]+','-','g'));
 candidate text;
 n integer:=1;
begin
 if base='' then base:='store'; end if;
 if base ~ '^shop-[a-f0-9]{32}$' then base:='store-'||base; end if;
 loop
  candidate:=base||case when n=1 then '' else '-'||n end;
  insert into printflix.shop_links values(candidate,shop_id_in) on conflict(handle) do nothing;
  if found then return candidate; end if;
  n:=n+1;
 end loop;
end $$;
revoke all on function printflix.reserve_handle(uuid,text) from public,anon,authenticated;
alter table public.pf_shops add column handle text;
do $$ declare r record; begin
 for r in select id,name from public.pf_shops order by created_at,id loop
  update public.pf_shops set handle=printflix.reserve_handle(r.id,r.name) where id=r.id;
 end loop;
end $$;
alter table public.pf_shops alter column handle set not null;
alter table public.pf_shops add constraint pf_unique_handle unique(handle);
create function printflix.assign_shop_handle() returns trigger language plpgsql security definer set search_path='' as $$
begin new.handle:=printflix.reserve_handle(new.id,new.name);return new;end $$;
revoke all on function printflix.assign_shop_handle() from public,anon,authenticated;
create trigger pf_assign_handle before insert on public.pf_shops for each row execute function printflix.assign_shop_handle();
create function public.pf_directory_named(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s
 where s.published and (p_slug is null or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;
revoke all on function public.pf_directory_named(text) from public;
grant execute on function public.pf_directory_named(text) to anon,authenticated;
create or replace function public.pf_counter(p_slug text) returns table(hours jsonb,notice text,products jsonb)
 language sql stable security definer set search_path='' as $$
 select c.hours,c.notice,c.products from public.pf_counter_info c join public.pf_shops s on s.id=c.shop_id where s.published and (s.slug=p_slug or s.handle=p_slug)
$$;
