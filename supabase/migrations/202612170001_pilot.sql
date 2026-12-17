-- PrintFlix v7. Only public directory columns may be read without an owner session.
create schema printflix;
revoke all on schema printflix from public, anon, authenticated;
create table public.pf_shops(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique default auth.uid() references auth.users(id),
 slug text not null unique default ('shop-'||replace(gen_random_uuid()::text,'-','')),
 name text not null check(length(trim(name)) between 2 and 60),
 address text not null check(length(trim(address)) between 3 and 260),
 pin text not null check(pin ~ '^[0-9]{6}$'),
 bw integer not null default 200 check(bw between 1 and 100000),
 color integer not null default 1000 check(color between 1 and 100000),
 published boolean not null default false, paused boolean not null default true,
 version bigint not null default 1, created_at timestamptz not null default now(),
 consent_at timestamptz not null default now(), policy_version text not null default 'v7-pilot'
);
alter table public.pf_shops enable row level security;
revoke all on public.pf_shops from public,anon,authenticated;
grant select on public.pf_shops to authenticated;
grant insert(name,address,pin), update(name,address,pin,bw,color,published,paused) on public.pf_shops to authenticated;
create policy pf_owner on public.pf_shops to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create function printflix.shop_version() returns trigger language plpgsql set search_path='' as $$
begin new.version:=old.version+1; return new; end $$;
create trigger pf_version before update on public.pf_shops for each row execute function printflix.shop_version();
create function public.pf_directory(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint)
language sql stable security definer set search_path='' as $$
 select s.slug,s.name,s.address,s.pin,s.bw,s.color,s.version from public.pf_shops s
 where s.published and (p_slug is null or s.slug=p_slug) order by s.name,s.slug limit 100
$$;
revoke all on function public.pf_directory(text) from public;
grant execute on function public.pf_directory(text) to anon,authenticated;
create table printflix.printers(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.pf_shops,
 identity_hash text not null unique, enabled boolean not null default false,
 color boolean not null,duplex boolean not null,media text not null,unique(shop_id,id)
);
create table printflix.orders(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.pf_shops,
 channel text not null check(channel in ('QR','WALK_IN','WHATSAPP')),
 actor_hash text not null,request_key uuid not null,request_hash text not null,
 tracking_hash text not null unique,pickup_hash text, quote jsonb not null,
 payment text not null default 'PENDING' check(payment in ('PENDING','NOT_REQUIRED','UNKNOWN','CAPTURED','REFUNDED')),
 state text not null default 'DRAFT',created_at timestamptz not null default now(),
 unique(shop_id,actor_hash,request_key),unique(shop_id,id)
);
create table printflix.groups(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null,order_id uuid not null,
 ordinal integer not null check(ordinal>=0),manifest_hash text not null, settings jsonb not null,
 state text not null default 'DRAFT', ready_seq bigint, epoch bigint not null default 0,
 approval_hash text, expires_at timestamptz,hold boolean not null default false,
 foreign key(shop_id,order_id) references printflix.orders(shop_id,id),
 unique(shop_id,id),unique(shop_id,order_id,ordinal)
);
create index pf_fifo on printflix.groups(shop_id,ready_seq,ordinal,id) where state='READY';
create table printflix.objects(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null,group_id uuid not null,
 bytes bigint not null check(bytes between 1 and 100000000),sha256 text,
 state text not null default 'RESERVED',expires_at timestamptz not null default now()+interval '60 minutes',
 foreign key(shop_id,group_id) references printflix.groups(shop_id,id)
);
create index pf_object_budget on printflix.objects(shop_id,group_id) where state<>'DELETED';
create table printflix.attempts(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null,group_id uuid not null,printer_id uuid not null,
 agent_id uuid not null,epoch bigint not null,stage text not null default 'CLAIMED',
 lease_until timestamptz not null, released_at timestamptz,
 foreign key(shop_id,group_id) references printflix.groups(shop_id,id),
 foreign key(shop_id,printer_id) references printflix.printers(shop_id,id),unique(shop_id,group_id,epoch)
);
create unique index pf_one_group on printflix.attempts(shop_id,group_id) where released_at is null;
create unique index pf_one_device on printflix.attempts(printer_id) where released_at is null;
create table printflix.outbox(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.pf_shops,
 event_type text not null,aggregate_id uuid not null,revision bigint not null,created_at timestamptz not null default now(),
 delivered_at timestamptz,unique(shop_id,event_type,aggregate_id,revision)
);
create index pf_pending on printflix.outbox(created_at,id) where delivered_at is null;
create table printflix.cleanup(
 object_id uuid not null references printflix.objects,location text not null check(location in ('R2','AGENT','PREVIEW')),
 reason text not null,created_at timestamptz not null default now(),verified_at timestamptz,tries integer not null default 0,
 next_try timestamptz not null default now(),primary key(object_id,location)
);
create table printflix.kyc(
 shop_id uuid primary key references public.pf_shops,provider_ref text unique,status text not null default 'PENDING',
 consent_at timestamptz,verified_at timestamptz,payout_enabled boolean not null default false check(payout_enabled=false)
);
create table printflix.inventory_movements(
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.pf_shops,
 sku text not null,units integer not null check(units<>0),kind text not null,
 event_id uuid not null,created_at timestamptz not null default now(),unique(shop_id,event_id)
);
revoke all on all tables in schema printflix from public,anon,authenticated;
do $$declare r record; begin
 for r in select tablename from pg_tables where schemaname='printflix' loop
 execute format('alter table printflix.%I enable row level security',r.tablename);
 end loop;
end $$;
