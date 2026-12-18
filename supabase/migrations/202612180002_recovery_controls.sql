-- Operational switches are independent of KYC and billing. Unsupported workflows remain closed.
create table printflix.operation_controls(
 scope text not null, feature text not null, enabled boolean not null,
 primary key(scope,feature),
 check(scope='global' or scope ~ '^[0-9a-f-]{36}$'),
 check(feature in ('online_payment','pay_at_shop','customer_orders','dispatch','registration','publishing','billing','auto_refunds','manual_refunds','settlements','partner_payouts','whatsapp_orders','marketplace','fraud_suspended'))
);
alter table printflix.operation_controls enable row level security;
revoke all on printflix.operation_controls from public,anon,authenticated;
create table printflix.operation_audit(actor uuid not null,scope text not null,feature text not null,enabled boolean not null,created_at timestamptz not null default now());
alter table printflix.operation_audit enable row level security;
revoke all on printflix.operation_audit from public,anon,authenticated;
insert into printflix.operation_controls select 'global',feature,enabled from (values
 ('online_payment',false),('pay_at_shop',true),('customer_orders',true),('dispatch',false),('registration',true),('publishing',true),('billing',false),('auto_refunds',false),('manual_refunds',false),('settlements',false),('partner_payouts',false),('whatsapp_orders',false),('marketplace',false),('fraud_suspended',false)) v(feature,enabled);
create table printflix.counter_order_settings(
 shop_id uuid primary key references public.pf_shops(id), enabled boolean not null default false,
 max_pages integer not null default 100 check(max_pages between 1 and 500),
 max_paise integer not null default 50000 check(max_paise between 100 and 200000),
 expiry_minutes integer not null default 60 check(expiry_minutes between 15 and 1440)
);
alter table printflix.counter_order_settings enable row level security;
revoke all on printflix.counter_order_settings from public,anon,authenticated;
alter table printflix.shop_links enable row level security;
create function printflix.op_allowed(shop uuid, name text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select enabled from printflix.operation_controls where scope='global' and feature=name),false)
 and coalesce((select enabled from printflix.operation_controls where scope=shop::text and feature=name),true)
$$;
create function printflix.suspended(shop uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from printflix.operation_controls where scope in ('global',shop::text) and feature='fraud_suspended' and enabled)
$$;
create function printflix.shop_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and not printflix.op_allowed(new.id,'registration') then raise exception 'Registration disabled'; end if;
 if new.published and (tg_op='INSERT' or not old.published) and (not printflix.op_allowed(new.id,'publishing') or printflix.suspended(new.id)) then raise exception 'Publishing disabled'; end if;
 return new;
end $$;
create trigger pf_operation_guard before insert or update on public.pf_shops for each row execute function printflix.shop_guard();
create function printflix.counter_available(shop uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.pf_shops s join printflix.counter_order_settings c on c.shop_id=s.id where s.id=shop and s.published and not s.paused and c.enabled and printflix.op_allowed(shop,'pay_at_shop') and printflix.op_allowed(shop,'customer_orders') and not printflix.suspended(shop))
$$;
create or replace function public.pf_directory_map(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint,lat double precision,lon double precision)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version,m.lat,m.lon from public.pf_shops s left join printflix.owner_map m on m.shop_id=s.id where s.published and not printflix.suspended(s.id) and (p_slug is null or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;
create function public.pf_order_availability(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('payAtShop',printflix.counter_available(s.id),'onlinePayment',false,'dispatch',false,'open',not s.paused,'maxPages',c.max_pages,'maxPaise',c.max_paise,'expiryMinutes',c.expiry_minutes) from public.pf_shops s left join printflix.counter_order_settings c on c.shop_id=s.id where s.published and (s.handle=p_slug or s.slug=p_slug)
$$;
create function public.pf_my_order_settings() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',coalesce(c.enabled,false),'open',not s.paused,'maxPages',coalesce(c.max_pages,100),'maxPaise',coalesce(c.max_paise,50000),'expiryMinutes',coalesce(c.expiry_minutes,60),'available',printflix.counter_available(s.id)) from public.pf_shops s left join printflix.counter_order_settings c on s.id=c.shop_id where s.owner_id=auth.uid()
$$;
create function public.pf_save_order_settings(p_enabled boolean,p_open boolean,p_pages integer,p_paise integer,p_minutes integer) returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid() for update;
 if sid is null then raise exception 'Owner required' using errcode='42501'; end if;
 insert into printflix.counter_order_settings values(sid,p_enabled,p_pages,p_paise,p_minutes) on conflict(shop_id) do update set enabled=excluded.enabled,max_pages=excluded.max_pages,max_paise=excluded.max_paise,expiry_minutes=excluded.expiry_minutes;
 update public.pf_shops set paused=not p_open where id=sid;
 return true;
end $$;
create function public.pf_staff_controls() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.pf_staff_verified() is distinct from true then raise exception 'Forbidden' using errcode='42501'; end if;
 return jsonb_build_object('flags',(select jsonb_agg(to_jsonb(c) order by scope,feature) from printflix.operation_controls c),'shops',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]'::jsonb) from public.pf_shops));
end $$;
create function public.pf_staff_set_control(p_scope text,p_feature text,p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.pf_staff_verified() is distinct from true then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_scope<>'global' and not exists(select 1 from public.pf_shops where id::text=p_scope) then raise exception 'Unknown shop'; end if;
 -- Enabling unimplemented real-money/physical workflows is deliberately disallowed.
 if p_enabled and p_feature not in ('pay_at_shop','customer_orders','registration','publishing','fraud_suspended') then raise exception 'Feature not production approved'; end if;
 insert into printflix.operation_controls values(p_scope,p_feature,p_enabled) on conflict(scope,feature) do update set enabled=excluded.enabled;
 insert into printflix.operation_audit(actor,scope,feature,enabled) values(auth.uid(),p_scope,p_feature,p_enabled);
 return true;
end $$;
revoke all on function public.pf_order_availability(text),public.pf_my_order_settings(),public.pf_save_order_settings(boolean,boolean,integer,integer,integer),public.pf_staff_controls(),public.pf_staff_set_control(text,text,boolean) from public,anon,authenticated;
grant execute on function public.pf_order_availability(text) to anon,authenticated;
grant execute on function public.pf_my_order_settings(),public.pf_save_order_settings(boolean,boolean,integer,integer,integer),public.pf_staff_controls(),public.pf_staff_set_control(text,text,boolean) to authenticated;
