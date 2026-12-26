begin;
alter table printflix.plan_revision add column trial_days integer not null default 30 check(trial_days between 1 and 365), add column pass integer not null default 2900 check(pass>0), add column saved timestamptz not null default clock_timestamp();
create unique index pf_offer_start on printflix.plan_revision(starts) where starts is not null;
insert into printflix.plan_revision(version,tiers) values('K1','[{"id":"cyan","monthly":9900,"yearly":99000,"lifetime":198000,"orders":0,"pcs":1,"printers":1,"staff":1,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports"],"rewardMonthly":5000,"rewardYearly":50000},{"id":"magenta","monthly":39900,"yearly":499000,"lifetime":998000,"orders":100,"pcs":2,"printers":4,"staff":5,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering"],"rewardMonthly":20000,"rewardYearly":200000},{"id":"yellow","monthly":99900,"yearly":1199000,"lifetime":2398000,"orders":750,"pcs":null,"printers":null,"staff":null,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering"],"rewardMonthly":40000,"rewardYearly":400000},{"id":"key","monthly":159900,"yearly":1999000,"lifetime":3998000,"orders":1400,"pcs":null,"printers":null,"staff":null,"products":5,"features":["online_queue","walkin_tracking","coupons_tiers","analytics_reports","remote_management","multi_device","smart_multi_printer","push_notifications","automation","team_staff","whatsapp_ordering","whatsapp_analytics","priority_support"],"rewardMonthly":90000,"rewardYearly":900000}]');
alter table printflix.trials add column order_override integer check(order_override between 0 and 1000000),
 add column override_until timestamptz,add constraint pf_trial_override_pair check((order_override is null)=(override_until is null));
create or replace function printflix.trial_terms(t printflix.trials) returns jsonb language sql stable set search_path='' as $$
 select case when t.override_until>now() then jsonb_set(item,'{orders}',to_jsonb(t.order_override)) else item end
 from printflix.plan_revision r cross join lateral jsonb_array_elements(r.tiers) item
 where r.version=t.version and item->>'id'=t.tier
$$;
create function public.pf_offers() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',version,'tiers',tiers,'pass',pass,'trialDays',trial_days)
 from printflix.plan_revision where starts<=now() and version<>'A1' order by starts desc limit 1
$$;
revoke all on function public.pf_offers() from public;
grant execute on function public.pf_offers() to anon,authenticated;
create or replace function public.pf_plan_admin(proof text,b jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare m printflix.team:=printflix.member(proof); sid uuid:=nullif(b->>'shop','')::uuid;
 op text:=b->>'action'; note text:=trim(b->>'reason'); v printflix.plan_revision; days int; tier jsonb; k text; next_id text:=upper(trim(b->>'draft'));
begin
 if m.founder is not true or public.pf_staff_verified() is not true then raise insufficient_privilege; end if;
 select * into strict v from printflix.plan_revision where version=coalesce(nullif(b->>'version',''),(select version from printflix.trials where shop=sid),(select version from printflix.plan_revision where version<>'A1' order by saved desc,version desc limit 1)) for update;
 if op='preview' then
  return jsonb_build_object('version',v.version,'tiers',v.tiers,'pass',v.pass,'trialDays',v.trial_days,'availableFeatures',(select x->'features' from printflix.plan_revision a,jsonb_array_elements(a.tiers) x where a.version='K1' and x->>'id'='key'),'history',(select jsonb_agg(jsonb_build_object('version',version,'starts',starts) order by saved desc,version desc) from printflix.plan_revision where version<>'A1'),'starts',v.starts,'migrations',0,'existingTrials',(select count(*) from printflix.trials),
   'invited',exists(select from printflix.trial_cohort where shop=sid),'trial',(select to_jsonb(t)-'owner_id' from printflix.trials t where shop=sid));
 end if;
 if coalesce(length(note),0) not between 5 and 180 or b->>'confirm' is distinct from v.version then raise insufficient_privilege;end if;
 if op='draft' then
  if next_id is null or next_id !~ '^[A-Z][A-Z0-9]{1,15}$' or v.version='A1'
   or jsonb_typeof(b->'tiers') is distinct from 'array' or jsonb_array_length(b->'tiers')<>4
   or (select count(distinct x->>'id') from jsonb_array_elements(b->'tiers') x where x->>'id' in ('cyan','magenta','yellow','key'))<>4
   or coalesce(b->>'pass','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Check revision, pass and tiers';end if;
  for tier in select * from jsonb_array_elements(b->'tiers') loop
   if (tier?'visible' and jsonb_typeof(tier->'visible')<>'boolean') or (tier->>'id'='key' and tier->'visible'='false'::jsonb)
    or length(coalesce(tier->>'name','')) not between 1 and 36 or length(coalesce(tier->>'description','')) not between 1 and 160
    or ((tier->>'name')||(tier->>'description')) ~ '[<>&"[:cntrl:]]'
    or tier->'products' is distinct from '5'::jsonb
    or jsonb_typeof(tier->'features') is distinct from 'array'
    or not ((select x->'features' from printflix.plan_revision a,jsonb_array_elements(a.tiers) x where a.version='K1' and x->>'id'='key') @> (tier->'features'))
    or (tier->'features' ? 'whatsapp_ordering') is distinct from ((tier->>'orders')::int>0)
    then raise exception 'Check plan details and features';end if;
   foreach k in array array['monthly','yearly','lifetime','orders','rewardMonthly','rewardYearly','pcs','printers','staff'] loop
    if k in ('pcs','printers','staff') and tier->k='null'::jsonb then continue;end if;
    if jsonb_typeof(tier->k) is distinct from 'number' or tier->>k !~ '^[0-9]{1,9}$' or ((tier->>k)::int=0 and k not in ('orders','rewardMonthly','rewardYearly'))
     then raise exception 'Check %',k;end if;
   end loop;
  end loop;
  insert into printflix.plan_revision(version,tiers,pass,trial_days) values(next_id,b->'tiers',(b->>'pass')::int,coalesce((b->>'trialDays')::int,v.trial_days));
  insert into printflix.activity(actor,action,subject,details) values(m.uid,'membership.draft',next_id,jsonb_build_object('from',v.version,'reason',note));
  return jsonb_build_object('version',next_id);
 elsif op='schedule' then
  if v.version='A1' or v.starts is not null or coalesce((b->>'starts')::timestamptz,now())<=now() then raise exception 'Prospective start required';end if;
  update printflix.plan_revision set starts=(b->>'starts')::timestamptz,approved_by=m.id where version=v.version and starts is null;
  if not found then raise exception 'Already scheduled';end if;
 elsif op='invite' then
  insert into printflix.trial_cohort values(sid,m.id);
 elsif op in ('allowance','restore') then
  update printflix.trials set order_override=case when op='allowance' then (b->>'cap')::integer end,
   override_until=case when op='allowance' then (b->>'until')::timestamptz end
   where shop=sid and version=v.version and revoked is null and ends>now() and
   (op='restore' or ((b->>'cap')::integer between 0 and 1000000 and (b->>'until')::timestamptz>now() and (b->>'until')::timestamptz<=ends));
  if not found then raise exception 'Check trial, order quota and expiry';end if;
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
 jsonb_build_object('reason',note,'version',v.version,'days',days,'budgetPaise',b->>'paise','cap',b->>'cap','until',b->>'until','starts',b->>'starts'));
 return '{"saved":true}';
end $$;
create or replace function public.pf_membership(action text default 'view',plan text default null,term text default 'monthly',revision text default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare sid uuid; t printflix.trials; r printflix.plan_revision; eligible boolean; limits jsonb; q int; used int; held int; first_at timestamptz; next_at timestamptz;
begin
 select s.id into sid from public.pf_shops s join auth.users u on s.owner_id=u.id where s.owner_id=auth.uid() and u.email_confirmed_at is not null;
 if not found then raise insufficient_privilege;end if;
 select * into r from printflix.plan_revision where starts<=now() order by starts desc limit 1;
 eligible:=exists(select from printflix.trial_cohort where shop=sid) or
  (r.version<>'A1' and exists(select from public.pf_shops where id=sid and published and created_at>=(select min(starts) from printflix.plan_revision where version<>'A1')));
 if action='activate' then
  perform 1 from public.pf_shops where id=sid and owner_id=auth.uid() for update;
  if not found then raise insufficient_privilege;end if;
  if r.version is null or revision is distinct from r.version or not eligible or (r.version<>'A1' and (plan is distinct from 'key' or term is distinct from 'monthly'))
   or not exists(select from jsonb_array_elements(r.tiers) p where p->>'id'=plan) then raise insufficient_privilege;end if;
  insert into printflix.trials(shop,owner_id,version,tier,cycle,started,ends) values(sid,auth.uid(),r.version,plan,term,now(),now()+make_interval(hours=>r.trial_days*24));
  insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'trial.start',sid::text,jsonb_build_object('plan',plan,'version',r.version));
 elsif action is distinct from 'view' then raise insufficient_privilege; end if;
 select * into t from printflix.trials where shop=sid and owner_id=auth.uid();
 if not found then return jsonb_build_object('state',case when r.version is not null and eligible
 and not exists(select from printflix.trials where owner_id=auth.uid() or shop=sid) then 'eligible' else 'pilot' end,'version',r.version,'trialDays',r.trial_days);end if;
 limits:=printflix.trial_terms(t); q:=(limits->>'orders')::int;
 if t.version='A1' then
 select w.first_at,least(t.ends,w.next_at) into first_at,next_at from printflix.wa_window(t.started,greatest(t.started,least(now(),coalesce(t.revoked,t.ends),t.ends-interval '1 microsecond'))) w;
 else first_at:=t.started; next_at:=t.ends;end if;
 select count(*) filter(where committed is not null),count(*) filter(where committed is null and hold_until>now()) into used,held
 from printflix.wa_orders where shop=sid and bucket=first_at;
 return jsonb_build_object('state',case when t.revoked is not null then 'revoked' when now()>=t.ends then 'expired' else 'trialing' end,
 'version',t.version,'tier',t.tier,'cycle',t.cycle,'limits',limits,'overrideUntil',t.override_until,'started',t.started,'ends',t.ends,'revoked',t.revoked,
 'remaining',case when t.revoked is not null then 0 else greatest(0,ceil(extract(epoch from t.ends-now())/86400)) end,
 'used',used,'reserved',held,'available',case when t.revoked is not null or now()>=t.ends then 0 else greatest(0,q-used-held) end,
 'period',first_at,'reset',next_at,'threshold',(select max(threshold) from printflix.wa_alerts where shop=sid and bucket=first_at),
 'budgetPaise',t.budget_paise,'chargesPaise',(select case when count(*)=count(cost_paise) then sum(cost_paise) end
   from printflix.wa_delivery where shop=sid and delivered_at>=first_at and delivered_at<next_at),
 'duePaise',0,'autoDebit',false);
end $$;
create or replace function printflix.reserve_wa(sid uuid,k uuid) returns text language plpgsql set search_path='' as $$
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
 if t.version='A1' then
 select first_at,next_at into bucket_start,reset_at from printflix.wa_window(t.started,now());
 else bucket_start:=t.started; reset_at:=t.ends;end if;
 if old.hold_until>now() and old.bucket=bucket_start then return 'reserved';end if;
 cap:=(printflix.trial_terms(t)->>'orders')::int;
 if (select count(*) from printflix.wa_orders where shop=sid and bucket=bucket_start and (committed is not null or hold_until>now()))>=cap then return 'limit';end if;
 insert into printflix.wa_orders(origin,shop,bucket,hold_until) values(k,sid,bucket_start,least(t.ends,reset_at,now()+interval '10 minutes'))
 on conflict(origin) do update set bucket=excluded.bucket,hold_until=excluded.hold_until
 where wa_orders.shop=excluded.shop and wa_orders.committed is null;
 if not found then raise insufficient_privilege; end if;
 return 'reserved';
end $$;

-- Extend only the existing authorized referral projection. No owner IDs or contact information.
do $partner$
declare src text:=pg_get_functiondef('public.pf_partner_portal()'::regprocedure);
begin
 if position('''activated'',s.published' in src)=0 then raise exception 'Check referral projection';end if;
 execute replace(src,'''activated'',s.published',$field$'activated',s.published,'trial',coalesce((select case
 when t.revoked is not null or t.ends<=now() then 'Ended' else 'Active' end
 from printflix.trials t where t.shop=s.id),'Not started')$field$);
end $partner$;

-- A walk-in is an owner assertion, never inferred from aggregate hardware meters.
alter table printflix.walkin_book
 add column service text check(service in ('xerox','computer','mixed')),
 add column sheets integer check(sheets>0),
 add column due_paise integer not null default 0 check(due_paise between 0 and 100000000),
 add column sale jsonb, add column voided_at timestamptz, add column settlement text check(settlement in ('cash','upi')), add column settled_at timestamptz,
 drop constraint walkin_book_method_check, drop constraint walkin_book_amount_paise_check,
 add constraint walkin_settlement check (
 (method in ('cash','upi') and amount_paise between 1 and 100000000 and due_paise=0)
 or (method='unpaid' and amount_paise=0 and due_paise>0 and sale is not null));
create function public.pf_walk_sale(evt uuid,b jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare s public.pf_shops; prev printflix.walkin_book; total bigint:=0; mb int:=0; cl int:=0; sh int:=0;
 l jsonb; n int; copies int; rate int; def int; discount int; method text:=b->>'method';
begin
 select * into s from public.pf_shops where owner_id=auth.uid() for update;
 if s.id is null or printflix.suspended(s.id) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(s.id::text,1));
 select * into prev from printflix.walkin_book where shop_id=s.id and event_id=evt;
 if found then
  if prev.sale is distinct from b then raise exception 'Entry conflict';end if;
  return true;
 end if;
 if (select count(*) from printflix.walkin_book where shop_id=s.id and created_at>now()-interval '1 minute')>=60 then raise exception 'Too many entries';end if;
 if b->>'confirm' is distinct from 'yes' or length(b::text)>6000 or jsonb_typeof(b->'lines') is distinct from 'array' or jsonb_array_length(b->'lines') not between 1 and 8 or method not in ('cash','upi','unpaid') then raise exception 'Check receipt';end if;
 for l in select * from jsonb_array_elements(b->'lines') loop
  n:=(l->>'pages')::int; copies:=(l->>'copies')::int; rate:=(l->>'rate')::int;
  if coalesce(n,0) not between 1 and 10000 or coalesce(copies,0) not between 1 and 1000 or coalesce(rate,0) not between 1 and 100000
   or coalesce(l->>'service','') not in ('xerox','computer') or coalesce(l->>'paper','') not in ('A4','A3','A5','Legal')
   or coalesce(l->>'ink','') not in ('mono','colour') or coalesce(l->>'sides','') not in ('single','double') then raise exception 'Check line';end if;
  if nullif(l->>'stock','') is not null then
   perform public.pf_move_stock(l->>'stock',-copies*(case when l->>'sides'='double' then (n+1)/2 else n end),gen_random_uuid());
  end if;
  def:=case when l->>'ink'='mono' then s.bw else s.color end;
  if (rate<>def or l->>'paper'<>'A4') and length(trim(coalesce(b->>'reason','')))<4 then raise exception 'Rate change needs a reason';end if;
  if l->>'ink'='mono' then mb:=mb+n*copies;else cl:=cl+n*copies;end if;
  sh:=sh+copies*(case when l->>'sides'='double' then (n+1)/2 else n end);
  total:=total+n::bigint*copies*rate;
 end loop;
 discount:=(b->>'discount')::int;
 if discount is null or discount<0 or discount>=total or (discount>0 and length(trim(coalesce(b->>'reason','')))<4) then raise exception 'Check discount and reason';end if;
 total:=total-discount;
 insert into printflix.walkin_book(shop_id,event_id,mono,colour,amount_paise,method,service,sheets,due_paise,sale)
 values(s.id,evt,mb,cl,case when method='unpaid' then 0 else total end,method,
 case when jsonb_array_length(b->'lines')=1 then b->'lines'->0->>'service' else 'mixed' end,sh,case when method='unpaid' then total else 0 end,b);
 insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'walkin.record',evt::text,jsonb_build_object('shop',s.id,'sheets',sh,'method',method));
 return true;
end $$;
revoke all on function public.pf_walk_sale(uuid,jsonb) from public,anon;
grant execute on function public.pf_walk_sale(uuid,jsonb) to authenticated;
create index pf_walk_collected on printflix.walkin_book(settled_at,shop_id) where settled_at is not null;
-- Later receipts belong on the collection date. The underlying job is counted once.
create view printflix.walk_facts as
 select shop_id,created_at,mono,colour,amount_paise,method,case when settled_at is null then due_paise else 0 end due_paise,sale,1 jobs
 from printflix.walkin_book where voided_at is null
 union all
 select shop_id,settled_at,0,0,due_paise,settlement,0,null,0 from printflix.walkin_book where settled_at is not null and voided_at is null;
revoke all on printflix.walk_facts from public,anon,authenticated;
do $report$
declare src text;patched text;
begin
 src:=pg_get_functiondef('public.pf_insights(text,jsonb)'::regprocedure);
 patched:=replace(src,'from printflix.walkin_book where','from printflix.walk_facts where');
 if src=patched or position('count(*) jobs,sum(mono+colour)' in src)=0 then raise exception 'Check report definition';end if;
 execute replace(patched,'count(*) jobs,sum(mono+colour)','sum(jobs) jobs,sum(mono+colour)');
 src:=pg_get_functiondef('public.pf_staff_controls()'::regprocedure);
 execute replace(src,'from printflix.walkin_book group','from printflix.walk_facts group');
end $report$;
create function public.pf_walk_adjust(evt uuid,op text,reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid; w printflix.walkin_book; l jsonb;
begin
 select id into strict sid from public.pf_shops where owner_id=auth.uid() for update;
 if printflix.suspended(sid) or coalesce(length(trim(reason)),0) not between 4 and 150 then raise insufficient_privilege;end if;
 select * into strict w from printflix.walkin_book where shop_id=sid and event_id=evt and sale is not null for update;
 if op='void' then
  if w.voided_at is not null then return true;end if;
  update printflix.walkin_book set voided_at=now() where shop_id=sid and event_id=evt;
  for l in select * from jsonb_array_elements(w.sale->'lines') loop
   if nullif(l->>'stock','') is not null then
    perform public.pf_move_stock(l->>'stock',(l->>'copies')::int*(case when l->>'sides'='double' then ((l->>'pages')::int+1)/2 else (l->>'pages')::int end),gen_random_uuid());
   end if;
  end loop;
 elsif op in ('cash','upi') and w.voided_at is null and w.method='unpaid' then
  if w.settlement=op then return true;end if;
  if w.settled_at is not null then raise exception 'Already paid';end if;
  update printflix.walkin_book set settlement=op,settled_at=now() where shop_id=sid and event_id=evt;
 else raise exception 'Check sale status';end if;
 insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'walkin.'||op,evt::text,jsonb_build_object('shop',sid,'reason',reason));
 return true;
end $$;
revoke all on function public.pf_walk_adjust(uuid,text,text) from public,anon;
grant execute on function public.pf_walk_adjust(uuid,text,text) to authenticated;
-- One observation window per physical printer and IST day. No automatic financial entry.
create table printflix.meter_days(
 shop_id uuid not null references public.pf_shops, day date not null, printer text not null,
 first_copy int not null,last_copy int not null,first_print int,last_print int,
 observed timestamptz not null, samples int not null default 1, unreliable boolean not null default false,
 primary key(shop_id,day,printer)
);
alter table printflix.meter_days enable row level security;
revoke all on printflix.meter_days from public,anon,authenticated;
create function printflix.note_meter() returns trigger language plpgsql security definer set search_path='' as $$
declare copies integer:=(new.meter->>'total')::int; prints integer:=(new.meter->>'printTotal')::int;
begin
 if copies is null or new.meter_seen is null or not new.enabled then return new;end if;
 insert into printflix.meter_days as d(shop_id,day,printer,first_copy,last_copy,first_print,last_print,observed)
 values(new.shop_id,(new.meter_seen at time zone 'Asia/Kolkata')::date,new.printer,copies,copies,prints,prints,new.meter_seen)
 on conflict(shop_id,day,printer) do update set
  last_copy=copies,last_print=prints,observed=new.meter_seen,samples=d.samples+1,
  unreliable=d.unreliable or copies<d.last_copy or coalesce(prints<d.last_print,false)
 where d.observed<new.meter_seen and (d.samples=1 or d.last_copy<>copies or d.last_print is distinct from prints);
 return new;
end $$;
revoke all on function printflix.note_meter() from public,anon,authenticated;
create trigger pf_observe_meter after update of meter_seen on printflix.dispatch_devices
 for each row when(new.meter_seen is distinct from old.meter_seen) execute function printflix.note_meter();
create or replace function public.pf_owner_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.pf_shops; start_at timestamptz:=(((now() at time zone 'Asia/Kolkata')::date-29)::timestamp at time zone 'Asia/Kolkata'); result jsonb;
begin
 select * into s from public.pf_shops where owner_id=auth.uid();
 if s.id is null then raise exception 'Owner required' using errcode='42501'; end if;
 with orders as (
  select o.id,o.created_at,o.quote,case when o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at<=now() and not exists(select from printflix.counter_files f where f.order_id=o.id and f.phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end as state,c.cash_received_at
  from printflix.orders o join printflix.counter_requests c on c.order_id=o.id where o.shop_id=s.id
  and (o.created_at>=start_at or c.cash_received_at>=start_at or o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_READY') or (o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and (c.expires_at>now() or exists(select from printflix.counter_files f where f.order_id=o.id and f.phase in ('submitting','review')))))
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
  sum(coalesce((o.quote->>'monoSides')::int,case when (o.quote->>'color')::boolean then 0 else (o.quote->>'totalPages')::int end)) bw,
  sum(coalesce((o.quote->>'colourSides')::int,case when (o.quote->>'color')::boolean then (o.quote->>'totalPages')::int else 0 end)) colour
 from printflix.counter_events e join printflix.orders o on o.id=e.order_id
 where o.shop_id=s.id and e.event='ready' and e.created_at>=start_at group by 1
 ), walk as (
 select (created_at at time zone 'Asia/Kolkata')::date as day,sum(jobs) walkins,sum(mono) walk_bw,sum(colour) walk_colour,
  sum(parts.xerox_sides) xerox_sides,
sum(parts.xerox_sheets) xerox_sheets,
sum(parts.pc_sides) pc_sides,
sum(parts.pc_sheets) pc_sheets,
  sum(due_paise) unpaid_paise,
  sum(case when method='cash' then amount_paise else 0 end) walk_cash,sum(case when method='upi' then amount_paise else 0 end) walk_upi
 from printflix.walk_facts w cross join lateral (
 select sum(p*c) filter(where svc='xerox') xerox_sides,sum(h*c) filter(where svc='xerox') xerox_sheets,
 sum(p*c) filter(where svc='computer') pc_sides,sum(h*c) filter(where svc='computer') pc_sheets
 from (select l->>'service' svc,(l->>'pages')::int p,(l->>'copies')::int c,
 case when l->>'sides'='double' then ((l->>'pages')::int+1)/2 else (l->>'pages')::int end h from jsonb_array_elements(w.sale->'lines') l) lines
 ) parts where shop_id=s.id and created_at>=start_at group by 1
 ), meters as (
 select day,
 case when bool_and(samples>1 and not unreliable) then sum(last_copy-first_copy) end copy_delta,
 case when bool_and(samples>1 and not unreliable and first_print is not null and last_print is not null)
 then sum(last_print-first_print) end print_delta
 from printflix.meter_days where shop_id=s.id and day>=(start_at at time zone 'Asia/Kolkata')::date group by day
 ), report as (
 select (start_at at time zone 'Asia/Kolkata')::date+i as day from generate_series(0,29) i
 ), series as (
 select day,copy_delta,print_delta,coalesce(requests,0) requests,coalesce(collected,0) collected,coalesce(lost,0) lost,
 coalesce(received,0) received,coalesce(paid,0) paid,coalesce(bw,0) bw,coalesce(colour,0) colour,
 coalesce(walkins,0) walkins,coalesce(walk_bw,0) walk_bw,coalesce(walk_colour,0) walk_colour,
 coalesce(xerox_sides,0) xerox_sides,coalesce(xerox_sheets,0) xerox_sheets,coalesce(pc_sides,0) pc_sides,coalesce(pc_sheets,0) pc_sheets,coalesce(unpaid_paise,0) unpaid_paise,coalesce(walk_cash,0) walk_cash,coalesce(walk_upi,0) walk_upi
 from report left join meters using(day) left join daily using(day) left join receipts using(day) left join output using(day) left join walk using(day)
 )
 select jsonb_build_object(
 'daily',(select jsonb_agg(to_jsonb(t) order by day) from series t),
 'active',(select jsonb_build_object('pending',count(*) filter(where state='COUNTER_PENDING'),
 'accepted',count(*) filter(where state='COUNTER_ACCEPTED'),'paid',count(*) filter(where state='COUNTER_CASH_CONFIRMED'),
 'ready',count(*) filter(where state='COUNTER_READY'),'due',coalesce(sum((quote->>'totalPaise')::bigint) filter(where state in ('COUNTER_PENDING','COUNTER_ACCEPTED','COUNTER_READY') and cash_received_at is null),0)) from orders),
 'walkins',(select coalesce(jsonb_agg(to_jsonb(t) order by created_at desc),'[]'::jsonb) from
 (select event_id,created_at,mono,colour,amount_paise,coalesce(settlement,method) method,service,sheets,due_paise,settled_at,voided_at,sale from printflix.walkin_book where shop_id=s.id order by created_at desc limit 100) t),
 'policy',coalesce((select jsonb_build_object('mode',mode,'limit',threshold) from printflix.accept_policy where shop_id=s.id),'{"mode":"manual","limit":5000}'::jsonb),
 'withinHours',printflix.within_counter_hours(s.id),
 'cashAllowed',printflix.op_allowed(s.id,'pay_at_shop') and printflix.op_allowed(s.id,'customer_orders') and not printflix.suspended(s.id),
 'kyc',(select jsonb_build_object('status',status,'payoutEnabled',payout_enabled,'verified',verified_at) from printflix.kyc where shop_id=s.id),
 'created',s.created_at,'billing',printflix.op_allowed(s.id,'billing'),
 'whatsapp',printflix.op_allowed(s.id,'whatsapp_orders'),'dispatch',(printflix.op_allowed(s.id,'dispatch') and not printflix.suspended(s.id) and exists(select from printflix.dispatch_devices a where a.shop_id=s.id and a.enabled))
 ) into result;
 return result;
end $$;

-- Upload tickets last 120 seconds. Deduct that interval rather than extend access during upload commit.
alter table printflix.counter_files add column expires_at timestamptz,add column erase_requested timestamptz,
 add column retry_after timestamptz,add column erase_attempts integer not null default 0;
update printflix.counter_files f set expires_at=o.created_at+interval '23 hours 58 minutes' from printflix.orders o where o.id=f.order_id;
alter table printflix.counter_files alter column expires_at set not null,alter column expires_at set default now()+interval '23 hours 58 minutes';
create index pf_expiry_pending on printflix.counter_files(expires_at) where cloud_removed_at is null;
create index pf_delete_pending on printflix.counter_files(retry_after) where erase_requested is not null and cloud_removed_at is null;
create function printflix.guard_source() returns trigger language plpgsql set search_path='' as $$
begin
 if new.phase in ('leased','submitting') and old.phase is distinct from new.phase and
 (new.expires_at<=clock_timestamp() or new.cloud_removed_at is not null or new.erase_requested is not null) then
  raise exception 'Print source expired';
 end if;
 return new;
end $$;
create trigger pf_expired_source before update of phase on printflix.counter_files for each row execute function printflix.guard_source();
revoke all on function printflix.guard_source() from public,anon,authenticated;
create or replace function public.pf_counter_file(p_order uuid,p_cleanup boolean,p_tracking uuid default null)
returns uuid language sql stable security definer set search_path='' as $$
 select f.object_id from printflix.counter_files f
 join printflix.orders o on o.id=f.order_id
 join public.pf_shops s on s.id=o.shop_id
 join printflix.counter_requests c on c.order_id=o.id
 where o.id=p_order and case when p_cleanup then
  (s.owner_id=auth.uid() or o.tracking_hash=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex'))
  and f.phase not in ('submitting','review') and (o.state in ('COUNTER_READY','COUNTER_COLLECTED','COUNTER_CANCELLED') or (c.cash_received_at is null and c.expires_at<=now()) or o.created_at+interval '24 hours'<=now())
 else f.cloud_removed_at is null and f.erase_requested is null and f.expires_at>now() and o.quote->>'automation' is distinct from 'true' and p_cleanup is false and s.owner_id=auth.uid() and not printflix.suspended(s.id)
  and o.state in ('COUNTER_ACCEPTED','COUNTER_CASH_CONFIRMED')
  and (c.cash_received_at is not null or c.expires_at>now()) and o.created_at+interval '24 hours'>now()
 end
$$;
-- Keep the existing route, device and queue priority predicates intact.
do $patch$
declare src text:=pg_get_functiondef('public.pf_dispatch(uuid,text,text,text,text,uuid,boolean,boolean)'::regprocedure);
begin
 if position('and (c.phase=''queued''' in src)=0 or position('if f.phase<>''leased''' in src)=0 then raise exception 'Unexpected dispatch revision';end if;
 src:=replace(src,'and (c.phase=''queued''','and c.expires_at>now()+interval ''90 seconds'' and c.erase_requested is null and c.cloud_removed_at is null and (c.phase=''queued''');
 execute replace(src,'if f.phase<>''leased''','if f.expires_at<=now() or f.cloud_removed_at is not null or f.erase_requested is not null or f.phase<>''leased''');
end $patch$;

-- A signed upload ticket lives two minutes. Track abandoned puts even when the commit response is lost.
create table printflix.pending_uploads(
 object_id uuid primary key, started timestamptz not null default clock_timestamp(),
 retry_after timestamptz not null default clock_timestamp()+interval '10 minutes'
);
alter table printflix.pending_uploads enable row level security;
revoke all on printflix.pending_uploads from public,anon,authenticated;
create index pf_pending_put on printflix.pending_uploads(retry_after);
create function printflix.attach_upload() returns trigger language plpgsql security definer set search_path='' as $$
declare staged timestamptz;
begin
 delete from printflix.pending_uploads where object_id=new.object_id returning started into staged;
 if found then
  if staged+interval '5 minutes'<=clock_timestamp() then raise exception 'Upload expired';end if;
  new.expires_at:=least(new.expires_at,staged+interval '23 hours 58 minutes');
 end if;
 return new;
end $$;
revoke all on function printflix.attach_upload() from public,anon,authenticated;
create trigger pf_attach_upload before insert on printflix.counter_files for each row execute function printflix.attach_upload();
create function public.pf_file_retention(proof text,op text,receipt uuid default null,removed uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare f printflix.counter_files; can_delete boolean; pending jsonb;
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise insufficient_privilege;end if;
 if op='stage' then
  if cardinality(removed) is distinct from 1 or exists(select from printflix.counter_files where object_id=removed[1]) then raise insufficient_privilege;end if;
  insert into printflix.pending_uploads(object_id) values(removed[1]);
  return '{}'::jsonb;
 elsif op='ack' then
  delete from printflix.pending_uploads where object_id=any(removed) and started<=now()-interval '10 minutes';
  update printflix.counter_files set cloud_removed_at=coalesce(cloud_removed_at,now()),retry_after=null
   where object_id=any(removed) and erase_requested is not null;
  return '{}'::jsonb;
 elsif op='due' then
  with jobs as (
   select order_id from printflix.counter_files where cloud_removed_at is null and
   (expires_at<=now() or erase_requested is not null) and (retry_after is null or retry_after<=now())
   order by expires_at limit 50 for update skip locked
  ), claimed as (
   update printflix.counter_files u set erase_requested=coalesce(erase_requested,now()),
    erase_attempts=erase_attempts+1,retry_after=now()+make_interval(mins=>least(60,1<<least(erase_attempts,6)))
    from jobs where u.order_id=jobs.order_id returning u.object_id
  ) select coalesce(jsonb_agg(object_id),'[]') into pending from claimed;
  with abandoned as (
   select object_id from printflix.pending_uploads p where retry_after<=now()
    and not exists(select from printflix.counter_files c where c.object_id=p.object_id)
    order by retry_after limit 50-jsonb_array_length(pending) for update skip locked
  ), claimed as (
   update printflix.pending_uploads p set retry_after=now()+interval '5 minutes'
    from abandoned a where a.object_id=p.object_id returning p.object_id
  ) select pending||coalesce(jsonb_agg(object_id),'[]') into pending from claimed;
  return pending;
 end if;
 if receipt is null or op not in ('status','erase','terminal') then raise insufficient_privilege;end if;
 select c.* into f from printflix.orders o join printflix.counter_files c on c.order_id=o.id
  where o.tracking_hash=encode(sha256(convert_to(receipt::text,'UTF8')),'hex') for update of c;
 if not found then return null;end if;
 can_delete:=f.phase='printed' and exists(select from printflix.orders where id=f.order_id and state in ('COUNTER_READY','COUNTER_COLLECTED'));
 if op='terminal' then can_delete:=public.pf_counter_file(f.order_id,true,receipt) is not distinct from f.object_id;end if;
 if op in ('erase','terminal') and f.cloud_removed_at is null then
  if not can_delete then raise insufficient_privilege;end if;
  update printflix.counter_files set erase_requested=coalesce(erase_requested,now()) where order_id=f.order_id returning * into f;
  return jsonb_build_object('object',f.object_id);
 end if;
 return jsonb_build_object('expires',f.expires_at,'removed',f.cloud_removed_at,'pending',f.erase_requested is not null and f.cloud_removed_at is null,'canDelete',can_delete,'uncertain',f.phase in ('submitting','review'));
end $$;
revoke all on function public.pf_file_retention(text,text,uuid,uuid[]) from public,authenticated;
grant execute on function public.pf_file_retention(text,text,uuid,uuid[]) to anon;

create or replace function public.pf_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('title',c.title,'unit',c.unit,'price',c.price,'photo',x.specs->>'photo',
 'brand',x.specs->>'brand','category',x.specs->>'category','description',x.specs->>'description','moq',x.moq,
 'available',coalesce(x.available and v.verified and v.active,false)) order by c.title),'[]')
 from printflix.catalog_items c left join printflix.stock_rules x on x.id=c.id left join printflix.vendors v on v.id=x.vendor where c.visible
$$;
create function public.pf_catalog_photo(asset uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from printflix.catalog_items c join printflix.stock_rules x on x.id=c.id where c.visible and x.specs->>'photo'=asset::text)
$$;
revoke all on function public.pf_catalog_photo(uuid) from public;
grant execute on function public.pf_catalog_photo(uuid) to anon,authenticated;
create index pf_photo_lookup on printflix.stock_rules((specs->>'photo')) where specs ? 'photo';
create function printflix.record_listing() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'catalog.price',new.id::text,
 jsonb_build_object('previous',old.price,'price',new.price,'published',new.visible));
 return new;
end $$;
revoke all on function printflix.record_listing() from public,anon,authenticated;
create trigger pf_listing_change after insert or update of price,visible on printflix.catalog_items for each row execute function printflix.record_listing();
create index pf_catalog_audit on printflix.activity(subject,id desc) where action='catalog.price';
-- Extend the founder-only projection, without adding access to the audit log.
do $history$
declare src text:=pg_get_functiondef('public.pf_trade(text,text,jsonb)'::regprocedure);
begin
 if position('''rule'',to_jsonb(x)' in src)=0 then raise exception 'Check trade projection';end if;
 execute replace(src,'''rule'',to_jsonb(x)',$field$'rule',to_jsonb(x),'priceHistory',(
  select coalesce(jsonb_agg(h.details||jsonb_build_object('at',h.at) order by h.id desc),'[]')
  from (select a.id,a.details,a.at from printflix.activity a where a.action='catalog.price'
        and a.subject=i.id::text order by a.id desc limit 12) h
 )$field$);
end $history$;
commit;
