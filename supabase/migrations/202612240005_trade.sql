begin;
-- Paise throughout. The existing public catalog never exposes costs, supplier identity or margin.
create table printflix.vendors(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 2 and 100),
 details jsonb not null, verified boolean not null default false, active boolean not null default false
);
create table printflix.stock_rules(
 id uuid primary key references printflix.catalog_items(id), sku text unique not null check(length(trim(sku)) between 1 and 50),
 vendor uuid not null references printflix.vendors(id), specs jsonb not null,
 moq int not null check(moq between 1 and 9999), purchase int not null check(purchase between 1 and 100000000),
 floor_price int not null check(floor_price between 1 and 100000000), margin int not null check(margin between 0 and 100000000),
 packing int not null check(packing between 0 and 100000000), delivery int not null check(delivery between 0 and 100000000),
 freight int not null check(freight between 0 and 100000000), processing int not null check(processing between 0 and 100000000),
 tax int not null check(tax between 0 and 10000), reward int not null check(reward between 0 and 100000000),
 prices jsonb not null check(jsonb_typeof(prices)='array'), pins text[] not null check(cardinality(pins)>0),
 available boolean not null default false
);
-- Only a verified subscription integration can populate this table. No paid status from UI.
create table printflix.wholesale_memberships(
 shop uuid primary key references public.pf_shops(id),plan text not null check(plan in ('cyan','magenta','yellow','key')),
 valid_until timestamptz not null, receipt text unique not null check(length(receipt)>0)
);
create table printflix.purchases(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.pf_shops(id), request uuid not null,
 assigned uuid references printflix.team(id), created timestamptz not null default now(),updated timestamptz not null default now(),
 shipping jsonb not null, quote jsonb not null, costs jsonb not null, referral text references printflix.partner_codes(code),
 state text not null default 'Requested' check(state in ('Requested','Confirmed','Cancelled','Completed','Returned')),
 procurement text not null default 'Pending' check(procurement in ('Pending','Ordered','Confirmed','Unavailable')),
 delivery text not null default 'Pending' check(delivery in ('Pending','Ready','Dispatched','Partial','Failed','Delivered')),
 tracking jsonb not null default '{}', payment text not null default 'Pending' check(payment in ('Pending','Verified','Refunded')),
 refund text not null default 'None' check(refund in ('None','Requested','Approved','Refunded','Rejected')),
 unique(shop,request)
);
create index pf_purchases_date on printflix.purchases(shop,created desc);
create index pf_purchases_assignment on printflix.purchases(assigned,updated desc);
create table printflix.purchase_orders(
 id uuid primary key default gen_random_uuid(), purchase uuid not null references printflix.purchases(id),
 vendor uuid not null references printflix.vendors(id), items jsonb not null, created timestamptz default now(), unique(purchase,vendor)
);
create table printflix.trade_events(
 id bigint generated always as identity primary key, purchase uuid not null references printflix.purchases(id),
 actor uuid not null references auth.users(id), event text not null, note text, at timestamptz not null default now()
);
create index pf_purchase_timeline on printflix.trade_events(purchase,id);
create table printflix.trade_ledger(
 id uuid primary key default gen_random_uuid(),purchase uuid not null references printflix.purchases(id),
 kind text not null check(kind in ('Receipt','Refund','Freight','Packing','Processing','Other','Stock','Commission','Reversal','Payout')),
 amount bigint not null check(amount>0), reference text not null unique check(length(trim(reference)) between 4 and 120),
 actor uuid not null references auth.users(id), created timestamptz default now()
);
create unique index pf_once_ledger on printflix.trade_ledger(purchase,kind) where kind in ('Receipt','Refund','Commission','Reversal','Payout');
create table printflix.trade_switch(singleton boolean primary key default true check(singleton),manual boolean not null default false);
insert into printflix.trade_switch default values;
do $$declare tab regclass;
begin
 foreach tab in array array['printflix.vendors'::regclass,'printflix.stock_rules','printflix.wholesale_memberships','printflix.purchases','printflix.purchase_orders','printflix.trade_events','printflix.trade_ledger','printflix.trade_switch'] loop
  execute format('alter table %s enable row level security',tab);
  execute format('revoke all on %s from public,anon,authenticated',tab);
  execute format('create trigger pf_log after insert or update on %s for each row execute function printflix.audit()',tab);
 end loop;
end $$;
create function printflix.store_item(o printflix.purchases) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'created',o.created,'state',o.state,'procurement',o.procurement,'delivery',o.delivery,'tracking',o.tracking,'payment',o.payment,'refund',o.refund,'shipping',o.shipping,'quote',o.quote,
 'history',coalesce((select jsonb_agg(jsonb_build_object('event',event,'at',at) order by id) from printflix.trade_events where purchase=o.id),'[]'))
$$;
create function public.pf_store(proof text,op text,b jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.pf_shops; o printflix.purchases; r record; l jsonb; q int; unit int; tier jsonb; pin text; plan text;
 lines jsonb:='[]';costs jsonb:='[]';total bigint:=0;tax bigint:=0;shipping bigint:=0;saved bigint:=0; contribution bigint:=0; gain bigint;fee bigint;
 offer jsonb; destination jsonb;ref text; req uuid; k uuid; ids uuid[]:='{}';evt text;
begin
 perform printflix.check_relay(proof);
 select * into s from public.pf_shops where owner_id=auth.uid();
 if not found then raise insufficient_privilege;end if;
 select w.plan into plan from printflix.wholesale_memberships w where w.shop=s.id and w.valid_until>now();
 if op='view' then
  return jsonb_build_object('address',s.address,'pin',s.pin,'plan',plan,'manual',(select manual from printflix.trade_switch),
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'unit',c.unit,'price',c.price,'sku',x.sku,'specs',x.specs,'moq',x.moq,'tax',x.tax,'pins',x.pins,'delivery',x.delivery,'prices',x.prices) order by c.title)
   from printflix.catalog_items c join printflix.stock_rules x on x.id=c.id join printflix.vendors v on v.id=x.vendor where c.visible and x.available and v.active and v.verified),'[]'),
   'orders',coalesce((select jsonb_agg(printflix.store_item(p) order by p.created desc) from printflix.purchases p where shop=s.id),'[]'));
 end if;
 if op in ('cancel','return','support') then
  select * into o from printflix.purchases where id=(b->>'id')::uuid and shop=s.id for update;
  if not found then raise insufficient_privilege;end if;
  if op='cancel' and o.state='Requested' then update printflix.purchases set state='Cancelled',updated=now() where id=o.id;evt:='Cancelled';
  elsif op='return' and o.state='Completed' and o.refund='None' then update printflix.purchases set refund='Requested',updated=now() where id=o.id;evt:='Return requested';
  elsif op='support' and length(trim(b->>'note')) between 3 and 600 then evt:='Support request';
  else raise exception 'Invalid action';end if;
  insert into printflix.trade_events(purchase,actor,event,note) values(o.id,auth.uid(),evt,left(b->>'note',600));
  return '{"saved":true}';
 end if;
 if op not in ('quote','request') or op is null or jsonb_array_length(b->'lines') not between 1 and 30 or b->'lines' is null then raise exception 'Invalid cart';end if;
 req:=(b->>'request')::uuid;
 if op='request' then
  if req is null then raise exception 'Request ID required';end if;
  perform pg_advisory_xact_lock(hashtextextended(s.id::text||req::text,0));
  select * into o from printflix.purchases where shop=s.id and request=req;
  if found then return printflix.store_item(o);end if;
 end if;
 pin:=trim(b->>'pin');
 if pin is null or pin!~'^[1-9][0-9]{5}$' or coalesce(length(trim(b->>'address')),0) not between 5 and 300 then raise exception 'Check delivery address';end if;
 destination:=jsonb_build_object('address',trim(b->>'address'),'pin',pin,'billing',left(b->>'billing',200),'gstin',left(b->>'gstin',15),'instructions',left(b->>'instructions',300));
 select a.code into ref from printflix.shop_referrals a where a.shop=s.id and printflix.refusal(a.code) is null;
 for l in select value from jsonb_array_elements(b->'lines') loop
  k:=(l->>'id')::uuid;q:=(l->>'qty')::int;
  if k=any(ids) then raise exception 'Duplicate item';end if;
  ids:=array_append(ids,k);
  select c.title,c.price,c.unit,x.* into r from printflix.catalog_items c join printflix.stock_rules x on x.id=c.id join printflix.vendors v on v.id=x.vendor
   where c.id=k and c.visible and x.available and v.active and v.verified for share of c,x,v;
  if not found or q is null or q not between r.moq and 9999 or not (pin=any(r.pins)) then raise exception 'Check quantity and delivery PIN';end if;
  unit:=r.price;
  for tier in select value from jsonb_array_elements(r.prices) loop
   if (not tier?'plan' or tier->>'plan'=plan) and (not tier?'pin' or tier->>'pin'=pin)
    and coalesce((tier->>'min')::int,1)<=q and coalesce((tier->>'until')::date,current_date)>=current_date
    and coalesce((tier->>'start')::date,current_date)<=current_date then unit:=least(unit,(tier->>'price')::int);end if;
  end loop;
  fee:=case when ref is null then 0 else r.reward::bigint*q end;
  gain:=(unit-r.purchase-r.packing-r.processing)::bigint*q+r.delivery-r.freight-fee;
  if unit<r.floor_price or gain<r.margin::bigint*q then raise exception 'Needs price review';end if;
  lines:=lines||jsonb_build_array(jsonb_build_object('id',k,'sku',r.sku,'title',r.title,'unit',r.unit,'qty',q,'price',unit,'base',r.price,'tax',r.tax,'delivery',r.delivery));
  costs:=costs||jsonb_build_array(jsonb_build_object('sku',r.sku,'vendor',r.vendor,'qty',q,'purchase',r.purchase,'freight',r.freight,'packing',r.packing,'processing',r.processing,'commission',fee));
  total:=total+unit::bigint*q;shipping:=shipping+r.delivery;saved:=saved+(r.price-unit)::bigint*q;
  tax:=tax+round(unit::numeric*q*r.tax/10000);contribution:=contribution+gain;
 end loop;
 offer:=jsonb_build_object('items',lines,'subtotal',total,'tax',tax,'delivery',shipping,'saving',saved,'total',total+tax+shipping,'shipping',destination);
 if op='quote' then return offer;end if;
 if b->'quote' is distinct from offer then raise exception 'Quote changed';end if;
 insert into printflix.purchases(shop,request,shipping,quote,costs,referral)
 values(s.id,req,destination,offer,jsonb_build_object('lines',costs,'estimate',contribution),ref) returning * into o;
 insert into printflix.trade_events(purchase,actor,event) values(o.id,auth.uid(),'Requested');
 return printflix.store_item(o);
end $$;
create function public.pf_trade(proof text,op text,b jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare m printflix.team:=printflix.member(proof);t uuid:=nullif(b->>'id','')::uuid; o printflix.purchases;
 sensitive boolean:=printflix.allowed(m,'finance.sensitive') and printflix.allowed(m,'finance.view');
 policy jsonb; supplier uuid; val bigint; evt text; rules jsonb; term jsonb; charge bigint;
begin
 if op='view' then
  return jsonb_build_object('manual',(select manual from printflix.trade_switch),
  'products',case when m.founder then (select coalesce(jsonb_agg(jsonb_build_object('title',i.title,'id',i.id,'price',i.price,'rule',to_jsonb(x)) order by i.title),'[]') from printflix.catalog_items i left join printflix.stock_rules x on x.id=i.id) end,
  'vendors',case when m.founder then (select coalesce(jsonb_agg(to_jsonb(v) order by v.name),'[]') from printflix.vendors v) end,
  'orders',(select coalesce(jsonb_agg(printflix.store_item(p)||jsonb_build_object('shop',s.name,'assigned',p.assigned,
    'costs',case when sensitive then p.costs end,
    'pos',case when sensitive then (select jsonb_agg(to_jsonb(po)) from printflix.purchase_orders po where po.purchase=p.id) end,
    'ledger',case when sensitive then (select jsonb_agg(to_jsonb(e) order by created) from printflix.trade_ledger e where e.purchase=p.id) end,
    'notes',case when printflix.allowed(m,'support.view') then (select jsonb_agg(jsonb_build_object('at',at,'note',note)) from printflix.trade_events e where e.purchase=p.id and note is not null) end) order by p.updated desc),'[]')
    from printflix.purchases p join public.pf_shops s on s.id=p.shop where m.founder or (p.assigned=m.id and printflix.allowed(m,'orders.view'))));
 end if;
 if op='vendor' and m.founder then
  if t is null then
   insert into printflix.vendors(name,details,verified,active) values(b->>'name',b->'details',(b->>'verified')::boolean,(b->>'active')::boolean);
  else
   update printflix.vendors set name=b->>'name',details=b->'details',verified=(b->>'verified')::boolean,active=(b->>'active')::boolean where id=t;
   if not found then raise exception 'Missing supplier';end if;
  end if;
 elsif op='rule' and m.founder then
  rules:=b->'prices';
  if jsonb_array_length(rules)>50 or exists(select from jsonb_array_elements_text(b->'pins') x where x is null or x!~'^[1-9][0-9]{5}$') then raise exception 'Invalid pricing';end if;
  for term in select value from jsonb_array_elements(rules) loop
   if coalesce((term->>'price')::int,0) not between (b->>'floor_price')::int and 100000000 or
    coalesce((term->>'min')::int,1) not between 1 and 9999 or (term->>'start')::date>(term->>'until')::date or
    term->>'plan' not in ('cyan','magenta','yellow','key') or term->>'pin'!~'^[1-9][0-9]{5}$' or
    term-array['price','plan','min','pin','start','until']::text[]<>'{}' then raise exception 'Invalid tier';end if;
  end loop;
  insert into printflix.stock_rules values(t,trim(b->>'sku'),(b->>'vendor')::uuid,b->'specs',(b->>'moq')::int,(b->>'purchase')::int,(b->>'floor_price')::int,
   (b->>'margin')::int,(b->>'packing')::int,(b->>'delivery')::int,(b->>'freight')::int,(b->>'processing')::int,(b->>'tax')::int,(b->>'reward')::int,
   rules,array(select jsonb_array_elements_text(b->'pins')),(b->>'available')::boolean)
  on conflict(id) do update set sku=excluded.sku,vendor=excluded.vendor,specs=excluded.specs,moq=excluded.moq,purchase=excluded.purchase,
    floor_price=excluded.floor_price,margin=excluded.margin,packing=excluded.packing,delivery=excluded.delivery,freight=excluded.freight,
    processing=excluded.processing,tax=excluded.tax,reward=excluded.reward,prices=excluded.prices,pins=excluded.pins,available=excluded.available;
 else
  select * into o from printflix.purchases where id=t and (m.founder or (assigned=m.id and printflix.allowed(m,'orders.view'))) for update;
  if not found then raise insufficient_privilege;end if;
  if op='assign' and m.founder and exists(select from printflix.team where id=(b->>'assigned')::uuid and state='active') then
   update printflix.purchases set assigned=(b->>'assigned')::uuid where id=t;evt:='Assigned';
  elsif op='cancel' and printflix.allowed(m,'orders.reject') and o.state in ('Requested','Confirmed') and o.payment='Pending' and o.procurement in ('Pending','Unavailable') then
   update printflix.purchases set state='Cancelled' where id=t;evt:='Cancelled';
  elsif op='confirm' and printflix.allowed(m,'orders.approve') and o.state='Requested' and (select manual from printflix.trade_switch) then
   update printflix.purchases set state='Confirmed' where id=t;evt:='Confirmed';
  elsif op='receipt' and printflix.allowed(m,'finance.payments') and o.state='Confirmed' and o.payment='Pending' and (select manual from printflix.trade_switch) then
   if (b->>'amount')::bigint is distinct from (o.quote->>'total')::bigint then raise exception 'Receipt mismatch';end if;
   insert into printflix.trade_ledger(purchase,kind,amount,reference,actor) values(t,'Receipt',(b->>'amount')::bigint,trim(b->>'reference'),auth.uid());
   update printflix.purchases set payment='Verified' where id=t;evt:='Payment verified';
  elsif op='po' and printflix.allowed(m,'procurement.create') and o.state='Confirmed' and o.payment='Verified' and o.procurement='Pending' then
   if exists(select from jsonb_array_elements(o.costs->'lines') x where not exists(select from printflix.vendors v where v.id=(x->>'vendor')::uuid and active and verified)) then raise exception 'Verify suppliers';end if;
   insert into printflix.purchase_orders(purchase,vendor,items)
    select t,(x->>'vendor')::uuid,jsonb_agg(jsonb_build_object('sku',x->>'sku','qty',x->'qty','purchase',x->'purchase')) from jsonb_array_elements(o.costs->'lines') x group by (x->>'vendor')::uuid;
   update printflix.purchases set procurement='Ordered' where id=t;evt:='Ordered from supplier';
  elsif op in ('procured','unavailable') and printflix.allowed(m,'procurement.approve') and o.state='Confirmed' and o.procurement='Ordered' then
   update printflix.purchases set procurement=case when op='procured' then 'Confirmed' else 'Unavailable' end,
    refund=case when op='unavailable' then 'Requested' else refund end where id=t;evt:=case when op='procured' then 'Procurement confirmed' else 'Supplier unavailable' end;
  elsif op='deliver' and printflix.allowed(m,'delivery.edit') and o.state='Confirmed' and o.procurement='Confirmed' and o.payment='Verified' and
    (o.delivery||'>'||(b->>'stage')) in ('Pending>Ready','Ready>Dispatched','Dispatched>Partial','Dispatched>Delivered','Partial>Delivered','Dispatched>Failed','Failed>Dispatched') then
   if b->>'stage'='Dispatched' and coalesce(length(trim(b->>'courier')),0)<2 then raise exception 'Carrier required';end if;
   evt:=b->>'stage';
   update printflix.purchases set delivery=evt,tracking=case when evt='Dispatched' then jsonb_build_object('courier',b->>'courier','tracking',b->>'tracking','eta',b->>'eta') else tracking end where id=t;
  elsif op='complete' and printflix.allowed(m,'orders.approve') and o.state='Confirmed' and o.delivery='Delivered' and o.payment='Verified' then
   update printflix.purchases set state='Completed' where id=t;evt:='Completed';
   select sum((x->>'commission')::bigint) into charge from jsonb_array_elements(o.costs->'lines') x;
   if charge>0 and o.referral is not null then
    insert into printflix.trade_ledger(purchase,kind,amount,reference,actor) values(t,'Commission',charge,'earned:'||t,auth.uid());
   end if;
  elsif op='expense' and sensitive and printflix.allowed(m,'finance.create') and o.payment<>'Pending' and b->>'kind' in ('Freight','Packing','Processing','Other','Stock') then
   insert into printflix.trade_ledger(purchase,kind,amount,reference,actor) values(t,b->>'kind',(b->>'amount')::bigint,trim(b->>'reference'),auth.uid());evt:='Costs updated';
  elsif op='approve_return' and m.founder and o.refund='Requested' then
   update printflix.purchases set refund='Approved' where id=t;evt:='Return approved';
  elsif op='refund' and printflix.allowed(m,'finance.refunds') and o.refund='Approved' and o.payment='Verified' and (select manual from printflix.trade_switch) then
   insert into printflix.trade_ledger(purchase,kind,amount,reference,actor) values(t,'Refund',(o.quote->>'total')::bigint,trim(b->>'reference'),auth.uid());
   insert into printflix.trade_ledger(purchase,kind,amount,reference,actor) select t,'Reversal',amount,'reversed:'||t,auth.uid() from printflix.trade_ledger where purchase=t and kind='Commission';
   update printflix.purchases set state='Returned',refund='Refunded',payment='Refunded' where id=t;evt:='Refund recorded';
  elsif op='reply' and printflix.allowed(m,'support.edit') and length(trim(b->>'reply')) between 3 and 400 then
   evt:='Support · '||trim(b->>'reply');
  else raise insufficient_privilege;end if;
  update printflix.purchases set updated=now() where id=t;
  insert into printflix.trade_events(purchase,actor,event) values(t,auth.uid(),evt);
 end if;
 return '{"saved":true}';
end $$;
create function public.pf_partner_sales(proof text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 perform printflix.check_relay(proof);
 a:=public.pf_partner_portal();
 return coalesce((select jsonb_agg(jsonb_build_object('shop',s.name,'date',p.created,'state',p.state,'commission',coalesce((select sum(case kind when 'Commission' then amount when 'Reversal' then -amount else 0 end) from printflix.trade_ledger where purchase=p.id),0)) order by p.created desc)
 from printflix.purchases p join public.pf_shops s on p.shop=s.id where p.referral=a->>'code'),'[]');
end $$;
revoke all on function printflix.store_item(printflix.purchases),public.pf_store(text,text,jsonb),public.pf_trade(text,text,jsonb),public.pf_partner_sales(text) from public,anon,authenticated;
grant execute on function public.pf_store(text,text,jsonb),public.pf_trade(text,text,jsonb),public.pf_partner_sales(text) to authenticated;
commit;
