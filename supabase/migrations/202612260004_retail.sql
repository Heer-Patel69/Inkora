begin;
-- Inventory stays in inventory_movements. All writers serialize on the same shop row as pf_move_stock.
create table printflix.retail_products(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.pf_shops,
 sku text not null check(length(sku) between 1 and 60), name text not null check(length(name) between 1 and 80),
 category text not null default '' check(length(category)<=48), unit text not null default 'piece' check(length(unit) between 1 and 20),
 description text not null default '' check(length(description)<=500), pickup text not null default '' check(length(pickup)<=200),
 price int not null check(price between 1 and 10000000), image uuid, available boolean not null default true,
 state text not null check(state in ('draft','published','archived')), blocked boolean not null default false,
 revision int not null default 1, updated timestamptz not null default now(),unique(shop,sku));
create index pf_retail_visible on printflix.retail_products(shop,state,updated desc);
create table printflix.retail_orders(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.pf_shops,
 request uuid not null, items jsonb not null, selection jsonb not null, total int not null check(total>0),
 created timestamptz not null default now(), expires timestamptz not null,
 status text not null default 'reserved' check(status in ('reserved','collected','cancelled','expired')),
 closed timestamptz,unique(shop,request));
create index pf_retail_inbox on printflix.retail_orders(shop,created desc,id);
create index pf_retail_due on printflix.retail_orders(shop,expires) where status='reserved';
alter table printflix.retail_products enable row level security;
alter table printflix.retail_orders enable row level security;
revoke all on printflix.retail_products,printflix.retail_orders from public,anon,authenticated;

-- Preserve the old array unchanged for rollback. Existing price-only entries need a stock count.
insert into printflix.retail_products(shop,sku,name,price,state,available)
select c.shop_id,'PF-'||gen_random_uuid(),trim(x->>'name'),(x->>'price')::int,'published',false
from public.pf_counter_info c cross join lateral jsonb_array_elements(c.products) x;
do $$begin
 if (select count(*) from printflix.retail_products)<>(select coalesce(sum(jsonb_array_length(products)),0) from public.pf_counter_info)
 then raise exception 'Review legacy listings';end if;
end $$;

-- Prevent a previous client from publishing an unmoderated second catalog.
-- Keep the original list readable for rollback and allow hours/notice changes.
create function printflix.freeze_price_list() returns trigger language plpgsql set search_path='' as $$
begin
 if (tg_op='INSERT' and new.products<>'[]'::jsonb) or
    (tg_op='UPDATE' and new.products is distinct from old.products) then raise exception 'Refresh the Products page';end if;
 return new;
end $$;
revoke all on function printflix.freeze_price_list() from public,anon,authenticated;
create trigger pf_retail_only before insert or update of products on public.pf_counter_info
 for each row execute function printflix.freeze_price_list();

create or replace function public.pf_counter(p_slug text) returns table(hours jsonb,notice text,products jsonb)
language sql stable security definer set search_path='' as $$
 select c.hours,c.notice,coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'price',x.price) order by x.name)
 from printflix.retail_products x where x.shop=s.id and x.state='published' and not x.blocked),'[]')
 from public.pf_counter_info c join public.pf_shops s on s.id=c.shop_id
 where s.published and not printflix.suspended(s.id) and (s.slug=p_slug or s.handle=p_slug)
$$;

create function printflix.retail_close(s uuid, target uuid, result text) returns void
language plpgsql set search_path='' as $$
declare sale printflix.retail_orders;
begin
 update printflix.retail_orders set status=result,closed=now()
 where shop=s and id=target and status='reserved' returning * into sale;
 if not found then return; end if;
 if result in ('cancelled','expired') then
  insert into printflix.inventory_movements(shop_id,sku,units,kind,event_id)
  select s,x->>'sku',(x->>'qty')::int,'retail release',gen_random_uuid() from jsonb_array_elements(sale.items) x;
 end if;
 insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'retail.'||result,target::text,
  jsonb_build_object('shop',s,'cash_paise',case when result='collected' then sale.total else 0 end));
end $$;

create function public.pf_retail(proof text,op text,b jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 s public.pf_shops; p printflix.retail_products; sale printflix.retail_orders; k uuid;
 item jsonb; lines jsonb:='[]'; qty int; price_total bigint:=0; cfg printflix.counter_order_settings;
 staff printflix.team; owner_call boolean:=op in ('manage','save','cancel','collect','image_owner','asset');
 page_no int:=greatest(0,least(10000,coalesce((b->>'page')::int,0)));
begin
 perform printflix.check_relay(proof);
 if op in ('review','moderate') then
  staff:=printflix.member(proof);
  if staff.founder is not true or public.pf_session_ok(proof,'hq',op='moderate') is not true then raise insufficient_privilege;end if;
  if op='moderate' then
   if length(trim(coalesce(b->>'reason',''))) not between 5 and 150 or jsonb_typeof(b->'blocked') is distinct from 'boolean' then raise insufficient_privilege;end if;
   perform 1 from public.pf_shops where id=(select shop from printflix.retail_products where id=(b->>'id')::uuid) for update;
   update printflix.retail_products set blocked=(b->>'blocked')::boolean,updated=now(),revision=revision+1
    where id=(b->>'id')::uuid and revision=(b->>'revision')::int returning * into strict p;
   insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'retail.moderate',p.id::text,
    jsonb_build_object('reason',b->>'reason','blocked',p.blocked));
  end if;
  return jsonb_build_object('rows',coalesce((select jsonb_agg(rowdata) from
   (select x.id,x.name,x.sku,x.price,x.state,x.revision,x.blocked,t.name merchant from printflix.retail_products x
    join public.pf_shops t on t.id=x.shop order by x.updated desc,x.id limit 26 offset page_no*25) rowdata),'[]'));
 end if;
 if owner_call then
  select * into strict s from public.pf_shops where owner_id=auth.uid() for update;
 elsif op in ('catalog','checkout','image') then
  select * into strict s from public.pf_shops where published and (slug=b->>'slug' or handle=b->>'slug') for update;
  if printflix.suspended(s.id) then raise insufficient_privilege;end if;
 else raise insufficient_privilege; end if;
 if op='asset' then return jsonb_build_object('shop',s.id);end if;
 if op in ('image','image_owner') then
  select * into strict p from printflix.retail_products where shop=s.id and id=(b->>'id')::uuid
   and image is not null and (owner_call or state='published' and not blocked);
  return jsonb_build_object('shop',s.id,'asset',p.image);
 end if;
 for k in select id from printflix.retail_orders where shop=s.id and status='reserved' and expires<=now() loop
  perform printflix.retail_close(s.id,k,'expired');
 end loop;
 select * into cfg from printflix.counter_order_settings where shop_id=s.id;
 if op='save' then
  if b->>'id' is not null then
   select * into strict p from printflix.retail_products where id=(b->>'id')::uuid and shop=s.id;
   if p.revision is distinct from (b->>'revision')::int then raise exception 'Refresh product';end if;
  end if;
  if b->>'state'='published' and p.state is distinct from 'published' and
    (select count(*) from printflix.retail_products where shop=s.id and state='published')>=5 then raise exception 'Five listings already published';end if;
  if p.id is null then
   insert into printflix.retail_products(shop,sku,name,price,state)
   values(s.id,trim(b->>'sku'),trim(b->>'name'),(b->>'price')::int,'draft') returning * into p;
  end if;
  update printflix.retail_products set name=trim(b->>'name'),price=(b->>'price')::int,unit=trim(b->>'unit'),
   category=trim(coalesce(b->>'category','')),description=trim(coalesce(b->>'description','')),pickup=trim(coalesce(b->>'pickup','')),
   state=b->>'state',available=(b->>'available')::boolean,updated=now(),revision=revision+1,
   image=case when b?'asset' then (b->>'asset')::uuid else image end
   where id=p.id returning * into p;
  if b->>'id' is null and (b->>'add')::int>0 then
   perform public.pf_move_stock(p.sku,(b->>'add')::int,gen_random_uuid());
  end if;
  insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'retail.save',p.id::text,jsonb_build_object('state',p.state,'price_paise',p.price,'revision',p.revision));
 elsif op in ('collect','cancel') then
  select * into strict sale from printflix.retail_orders where shop=s.id and id=(b->>'id')::uuid;
  if op='collect' and (b->>'cash')::int is distinct from sale.total then raise exception 'Confirm cash';end if;
  perform printflix.retail_close(s.id,sale.id,case when op='collect' then 'collected' else 'cancelled' end);
 elsif op='checkout' then
  select * into sale from printflix.retail_orders where shop=s.id and request=(b->>'request')::uuid;
  if found then
   if sale.selection is distinct from b->'items' or sale.total is distinct from (b->>'total')::int then raise exception 'Request changed';end if;
  else
   if printflix.counter_available(s.id) is not true or coalesce(jsonb_array_length(b->'items'),0) not between 1 and 5
    or (select count(distinct x->>'id') from jsonb_array_elements(b->'items') x)<>jsonb_array_length(b->'items')
    then raise exception 'Check availability';end if;
   for item in select value from jsonb_array_elements(b->'items') loop
    select * into strict p from printflix.retail_products where id=(item->>'id')::uuid and shop=s.id and available and state='published' and not blocked;
    if p.price is distinct from (item->>'price')::int or p.revision is distinct from (item->>'revision')::int then raise exception 'Refresh price';end if;
    qty:=(item->>'qty')::int;
    if qty is null or qty not between 1 and 100 or qty>(select coalesce(sum(units),0) from printflix.inventory_movements where shop_id=s.id and sku=p.sku) then raise exception 'Check stock';end if;
    price_total:=price_total+p.price::bigint*qty;
    lines:=lines||jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'qty',qty,'unit',p.unit,'price',p.price,'pickup',p.pickup);
    insert into printflix.inventory_movements(shop_id,sku,units,kind,event_id) values(s.id,p.sku,-qty,'retail reserve',gen_random_uuid());
   end loop;
   if price_total>cfg.max_paise or price_total is distinct from (b->>'total')::bigint then raise exception 'Check total or order limit';end if;
   insert into printflix.retail_orders(shop,request,items,selection,total,expires)
    values(s.id,(b->>'request')::uuid,lines,b->'items',price_total,now()+make_interval(mins=>cfg.expiry_minutes)) returning * into sale;
   insert into printflix.activity(actor,action,subject) values(null,'retail.reserve',sale.id::text);
  end if;
  return jsonb_build_object('code',left(sale.id::text,8),'total',sale.total,'items',sale.items,'expires',sale.expires,'status',sale.status);
 end if;
 return jsonb_build_object('name',s.name,'slug',coalesce(s.handle,s.slug),'address',s.address,
  'open',printflix.counter_available(s.id),'limit',cfg.max_paise,'minutes',cfg.expiry_minutes,
  'products',coalesce((select jsonb_agg((to_jsonb(x)-'shop'-'image')||jsonb_build_object('photo',x.image is not null,'stock',
   (select coalesce(sum(units),0) from printflix.inventory_movements where shop_id=s.id and sku=x.sku)) order by x.updated desc,x.id)
   from printflix.retail_products x where x.shop=s.id and (owner_call or x.state='published' and not x.blocked)),'[]'),
  'orders',case when owner_call then coalesce((select jsonb_agg(r) from (select id,items,total,created,expires,status,closed from printflix.retail_orders
    where shop=s.id order by (status='reserved') desc,created desc,id limit 21 offset page_no*20) r),'[]') end);
end $$;
revoke all on function printflix.retail_close(uuid,uuid,text),public.pf_retail(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_retail(text,text,jsonb) to anon,authenticated;
commit;
