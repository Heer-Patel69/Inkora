begin;
-- No existing shop is enrolled or repriced. Each approved revision is insert-only.
create table printflix.plan_revision(
 version text primary key, tiers jsonb not null check(jsonb_array_length(tiers)=4),
 starts timestamptz, approved_by uuid references printflix.team, check((starts is null)=(approved_by is null))
);
insert into printflix.plan_revision(version,tiers) values('A1',$tiers$[{"id":"cyan","monthly":9900,"yearly":99000,"lifetime":198000,"orders":0,"pcs":1,"printers":1,"staff":1,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports"]},{"id":"magenta","monthly":39900,"yearly":499000,"lifetime":998000,"orders":100,"pcs":2,"printers":4,"staff":5,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering"]},{"id":"yellow","monthly":99900,"yearly":1199000,"lifetime":2398000,"orders":750,"pcs":null,"printers":null,"staff":null,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering"]},{"id":"key","monthly":159900,"yearly":1999000,"lifetime":3998000,"orders":1400,"pcs":null,"printers":null,"staff":null,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering","whatsapp_analytics","priority_support"]}]$tiers$);
create table printflix.trial_cohort(shop uuid primary key references public.pf_shops, invited_by uuid not null references printflix.team);
create table printflix.trials(
 shop uuid primary key references public.pf_shops, owner_id uuid not null unique references auth.users,
 version text not null references printflix.plan_revision,tier text not null,cycle text not null check(cycle in ('monthly','yearly')),
 budget_paise integer check(budget_paise>=0),
 started timestamptz not null, ends timestamptz not null, revoked timestamptz,check(ends>started)
);
create table printflix.wa_orders(
 origin uuid primary key, shop uuid not null references printflix.trials(shop), bucket timestamptz not null,
 hold_until timestamptz not null, committed uuid unique, used_at timestamptz,
 foreign key(shop,committed) references printflix.orders(shop_id,id),
 check((committed is null)=(used_at is null))
);
create index pf_wa_window on printflix.wa_orders(shop,bucket,hold_until);
create table printflix.wa_alerts(shop uuid references printflix.trials,bucket timestamptz,threshold smallint check(threshold in (70,90,100)),primary key(shop,bucket,threshold));
-- Verified delivery and provider charge records are independent from reservations.
create table printflix.wa_delivery(
 receipt text primary key,shop uuid not null references public.pf_shops, delivered_at timestamptz not null,
 category text not null, cost_paise integer check(cost_paise>=0),bill_reference text,
 check((cost_paise is null)=(bill_reference is null)),check(length(trim(bill_reference))>0)
);
create index pf_wa_delivery_day on printflix.wa_delivery(shop,delivered_at);
create table printflix.print_policy(order_id uuid primary key references printflix.orders, version text not null references printflix.plan_revision,
 commission_paise integer not null check(commission_paise=0), applied_at timestamptz not null default now());
-- Private reconciliation inputs only. Provider verification and settlement stay disabled.
-- Each event is a signed monetary delta, not a cumulative provider snapshot.
create table printflix.print_settlement_event(
 event_key text primary key check(length(trim(event_key)) between 1 and 180),
 order_id uuid not null references printflix.print_policy, occurred_at timestamptz not null,
 kind text not null check(kind in ('capture','refund','processing_fee','fee_gst','other','settlement')),
 amount_paise bigint not null check(amount_paise>=0),
 borne_by text check(borne_by in ('shop','platform')),
 check((kind in ('processing_fee','fee_gst','other'))=(borne_by is not null))
);
create index pf_print_receipts on printflix.print_settlement_event(order_id,kind);
create function printflix.print_reconciliation(oid uuid) returns jsonb language sql stable set search_path='' as $$
 with totals as (
  select sum(amount_paise) filter(where kind='capture') as gross,
   sum(amount_paise) filter(where kind='refund') as refunded,
   sum(amount_paise) filter(where kind='processing_fee') as fees,
   sum(amount_paise) filter(where kind='fee_gst') as tax,
   sum(amount_paise) filter(where borne_by='shop') as costs,
   sum(amount_paise) filter(where kind='settlement') as settled
  from printflix.print_settlement_event where order_id=oid)
 select jsonb_build_object('capturedPaise',gross,'refundPaise',refunded,'gatewayFeePaise',fees,'gatewayGstPaise',tax,
  'platformCommissionPaise',commission_paise,'settledPaise',settled,
  'settlementDifferencePaise',case when fees is not null and tax is not null then
   gross-coalesce(refunded,0)-commission_paise-coalesce(costs,0)-settled end)
 from totals cross join printflix.print_policy where order_id=oid
$$;
revoke all on function printflix.print_reconciliation(uuid) from public,anon,authenticated;
do $$declare tbl regclass;begin
 foreach tbl in array array['printflix.plan_revision'::regclass,'printflix.trial_cohort','printflix.trials','printflix.wa_orders','printflix.wa_alerts','printflix.wa_delivery','printflix.print_policy','printflix.print_settlement_event'] loop
  execute format('alter table %s enable row level security',tbl);
  execute format('revoke all on %s from public,anon,authenticated',tbl);
 end loop;
end $$;
create function printflix.trial_terms(t printflix.trials) returns jsonb language sql stable set search_path='' as $$
 select item from printflix.plan_revision r cross join lateral jsonb_array_elements(r.tiers) item
 where r.version=t.version and item->>'id'=t.tier
$$;
-- Monthly anniversary in India, always derived from the original anchor, including short months.
create function printflix.wa_window(anchor_at timestamptz, moment timestamptz) returns table(first_at timestamptz,next_at timestamptz)
language sql stable set search_path='' set timezone='Asia/Kolkata' as $$
 with delta as (select ((extract(year from moment)-extract(year from anchor_at))*12+
 extract(month from moment)-extract(month from anchor_at))::integer m),
 slot as (select case when anchor_at+make_interval(months=>m)>moment then m-1 else m end n from delta)
 select anchor_at+make_interval(months=>n),anchor_at+make_interval(months=>n+1) from slot
$$;
create function public.pf_membership(action text default 'view',plan text default null,term text default 'monthly',revision text default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare sid uuid; t printflix.trials; r printflix.plan_revision; limits jsonb; q int; used int; held int; first_at timestamptz; next_at timestamptz;
begin
 select s.id into sid from public.pf_shops s join auth.users u on s.owner_id=u.id where s.owner_id=auth.uid() and u.email_confirmed_at is not null;
 if not found then raise insufficient_privilege;end if;
 select * into r from printflix.plan_revision where starts<=now() order by starts desc limit 1;
 if action='activate' then
  perform 1 from public.pf_shops where id=sid and owner_id=auth.uid() for update;
  if not found then raise insufficient_privilege;end if;
  if r.version is null or revision is distinct from r.version or not exists(select from printflix.trial_cohort where shop=sid)
   or not exists(select from jsonb_array_elements(r.tiers) p where p->>'id'=plan) then raise insufficient_privilege;end if;
  insert into printflix.trials(shop,owner_id,version,tier,cycle,started,ends) values(sid,auth.uid(),r.version,plan,term,now(),now()+interval '720 hours');
  insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'trial.start',sid::text,jsonb_build_object('plan',plan,'version',r.version));
 elsif action is distinct from 'view' then raise insufficient_privilege; end if;
 select * into t from printflix.trials where shop=sid and owner_id=auth.uid();
 if not found then return jsonb_build_object('state',case when r.version is not null and exists(select from printflix.trial_cohort where shop=sid)
 and not exists(select from printflix.trials where owner_id=auth.uid() or shop=sid) then 'eligible' else 'pilot' end,'version',r.version);end if;
 limits:=printflix.trial_terms(t); q:=(limits->>'orders')::int;
 select w.first_at,least(t.ends,w.next_at) into first_at,next_at from printflix.wa_window(t.started,greatest(t.started,least(now(),coalesce(t.revoked,t.ends),t.ends-interval '1 microsecond'))) w;
 select count(*) filter(where committed is not null),count(*) filter(where committed is null and hold_until>now()) into used,held
 from printflix.wa_orders where shop=sid and bucket=first_at;
 return jsonb_build_object('state',case when t.revoked is not null then 'revoked' when now()>=t.ends then 'expired' else 'trialing' end,
 'version',t.version,'tier',t.tier,'cycle',t.cycle,'limits',limits,'started',t.started,'ends',t.ends,'revoked',t.revoked,
 'remaining',case when t.revoked is not null then 0 else greatest(0,ceil(extract(epoch from t.ends-now())/86400)) end,
 'used',used,'reserved',held,'available',case when t.revoked is not null or now()>=t.ends then 0 else greatest(0,q-used-held) end,
 'period',first_at,'reset',next_at,'threshold',(select max(threshold) from printflix.wa_alerts where shop=sid and bucket=first_at),
 'budgetPaise',t.budget_paise,'chargesPaise',(select case when count(*)=count(cost_paise) then sum(cost_paise) end
   from printflix.wa_delivery where shop=sid and delivered_at>=first_at and delivered_at<next_at),
 'duePaise',0,'autoDebit',false);
end $$;
create function public.pf_plan_admin(proof text,b jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare m printflix.team:=printflix.member(proof); sid uuid:=nullif(b->>'shop','')::uuid;
 op text:=b->>'action'; note text:=trim(b->>'reason'); v printflix.plan_revision; days int;
begin
 if m.founder is not true or public.pf_staff_verified() is not true then raise insufficient_privilege; end if;
 select * into strict v from printflix.plan_revision where version=b->>'version' for update;
 if op='preview' then
  return jsonb_build_object('version',v.version,'tiers',v.tiers,'starts',v.starts,'migrations',0,'existingTrials',(select count(*) from printflix.trials),
   'invited',exists(select from printflix.trial_cohort where shop=sid),'trial',(select to_jsonb(t)-'owner_id' from printflix.trials t where shop=sid));
 end if;
 if coalesce(length(note),0) not between 5 and 180 or b->>'confirm' is distinct from v.version then raise insufficient_privilege;end if;
 if op='schedule' then
  if v.starts is not null or coalesce((b->>'starts')::timestamptz,now())<=now() then raise exception 'Prospective start required';end if;
  update printflix.plan_revision set starts=(b->>'starts')::timestamptz,approved_by=m.id where version=v.version;
 elsif op='invite' then
  insert into printflix.trial_cohort values(sid,m.id);
 elsif op='budget' then
  update printflix.trials set budget_paise=(b->>'paise')::integer
   where shop=sid and revoked is null and ends>now() and version=v.version and (b->>'paise')::integer>=0;
  if not found then raise exception 'Check trial and budget';end if;
 elsif op='extend' then
  days:=(b->>'days')::int;
  if days is null or days<1 or days>30 then raise exception 'Check days';end if;
  update printflix.trials set ends=ends+make_interval(days=>days) where shop=sid and revoked is null and ends>now() and version=v.version;
  if not found then raise exception 'No active trial';end if;
 elsif op='revoke' then
  update printflix.trials set revoked=now() where shop=sid and revoked is null and ends>now() and version=v.version;
  if not found then raise exception 'No active trial';end if;
 else raise insufficient_privilege; end if;
 insert into printflix.activity(actor,action,subject,details) values(m.uid,'membership.'||op,case when op='schedule' then v.version else sid::text end,
 jsonb_build_object('reason',note,'version',v.version,'days',days,'budgetPaise',b->>'paise','starts',b->>'starts'));
 return '{"saved":true}';
end $$;
-- Apply caps only to new approvals during opted-in trials. Never disable an existing route or interrupt work.
create function printflix.trial_device_limit() returns trigger language plpgsql security definer set search_path='' as $$
declare t printflix.trials; limits jsonb; pcs int; printers int;
begin
 if not new.enabled or (tg_op='UPDATE' and old.enabled) then return new;end if;
 select * into t from printflix.trials where shop=new.shop_id and revoked is null and ends>now() for update;
 if not found then return new; end if;
 limits:=printflix.trial_terms(t);
 select count(distinct device),count(distinct printer) into pcs,printers from printflix.dispatch_devices where shop_id=t.shop and enabled;
 if pcs>(limits->>'pcs')::int or printers>(limits->>'printers')::int then raise exception 'Trial device limit reached';end if;
 return new;
end $$;
revoke all on function printflix.trial_device_limit() from public,anon,authenticated;
create trigger pf_trial_devices after insert or update of enabled on printflix.dispatch_devices for each row execute function printflix.trial_device_limit();
-- Private integration boundary. A trusted webhook must supply a stable, verified origin key.
create function printflix.reserve_wa(sid uuid,k uuid) returns text language plpgsql set search_path='' as $$
declare t printflix.trials; old printflix.wa_orders; bucket_start timestamptz; reset_at timestamptz; cap int;
begin
 select * into t from printflix.trials where shop=sid for update;
 if not found then raise insufficient_privilege;end if;
 select * into old from printflix.wa_orders where origin=k;
 if found then
  if old.shop<>sid then raise insufficient_privilege;end if;
  if old.committed is not null then return 'committed';end if;
 end if;
 if t.revoked is not null or t.ends<=now() then return 'expired';end if;
 select first_at,next_at into bucket_start,reset_at from printflix.wa_window(t.started,now());
 if old.hold_until>now() and old.bucket=bucket_start then return 'reserved';end if;
 cap:=(printflix.trial_terms(t)->>'orders')::int;
 if (select count(*) from printflix.wa_orders where shop=sid and bucket=bucket_start and (committed is not null or hold_until>now()))>=cap then return 'limit';end if;
 insert into printflix.wa_orders(origin,shop,bucket,hold_until) values(k,sid,bucket_start,least(t.ends,reset_at,now()+interval '10 minutes'))
 on conflict(origin) do update set bucket=excluded.bucket,hold_until=excluded.hold_until
 where wa_orders.shop=excluded.shop and wa_orders.committed is null;
 if not found then raise insufficient_privilege; end if;
 return 'reserved';
end $$;
create function printflix.attribute_order() returns trigger language plpgsql security definer set search_path='' as $$
declare t printflix.trials; w printflix.wa_orders; n int; cap int;
begin
 if tg_op='UPDATE' then
  if (old.channel,old.request_key,old.shop_id) is distinct from (new.channel,new.request_key,new.shop_id) then raise exception 'Immutable order origin';end if;
  return new;
 end if;
 insert into printflix.print_policy(order_id,version,commission_paise)
 select new.id,version,0 from printflix.plan_revision where starts<=now() order by starts desc limit 1;
 if new.channel<>'WHATSAPP' then
  if exists(select from printflix.wa_orders where origin=new.request_key) then raise exception 'Preserve verified origin';end if;
  return new;
 end if;
 select * into t from printflix.trials where shop=new.shop_id for update;
 select * into w from printflix.wa_orders where origin=new.request_key and shop=new.shop_id;
 if w.origin is null or w.committed is not null or w.hold_until<=now() or t.ends<=now() or t.revoked is not null
 or new.state not in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED') then raise insufficient_privilege; end if;
 update printflix.wa_orders set committed=new.id,used_at=now() where origin=w.origin;
 select count(*) into n from printflix.wa_orders where shop=t.shop and bucket=w.bucket and committed is not null;
 cap:=(printflix.trial_terms(t)->>'orders')::int;
 insert into printflix.wa_alerts select t.shop,w.bucket,p from unnest(array[70,90,100]) p where n*100>=cap*p on conflict do nothing;
 return new;
end $$;
create trigger pf_order_origin after insert or update of channel,request_key,shop_id on printflix.orders for each row execute function printflix.attribute_order();
revoke all on function printflix.wa_window(timestamptz,timestamptz),printflix.trial_terms(printflix.trials),printflix.reserve_wa(uuid,uuid),printflix.attribute_order(),public.pf_plan_admin(text,jsonb),public.pf_membership(text,text,text,text) from public,anon,authenticated;
grant execute on function public.pf_plan_admin(text,jsonb),public.pf_membership(text,text,text,text) to authenticated;
commit;
