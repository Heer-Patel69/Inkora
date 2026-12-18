-- Human-assisted counter requests, deliberately separate from document-backed dispatch groups.
create table printflix.counter_requests(
 order_id uuid primary key references printflix.orders(id), expires_at timestamptz not null,
 cash_received_at timestamptz, updated_at timestamptz not null default now()
);
alter table printflix.counter_requests enable row level security;
revoke all on printflix.counter_requests from public,anon,authenticated;
create table printflix.counter_events(order_id uuid not null references printflix.counter_requests(order_id),event text not null,actor uuid,created_at timestamptz not null default now());
alter table printflix.counter_events enable row level security;
revoke all on printflix.counter_events from public,anon,authenticated;
create index pf_counter_order_shop_time on printflix.orders(shop_id,created_at desc,id);
create index pf_counter_events_order on printflix.counter_events(order_id,created_at);
create function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode','BRING_TO_COUNTER')
$$;
create function public.pf_create_counter_request(p_slug text,p_request uuid,p_tracking uuid,p_pages integer,p_copies integer,p_color boolean,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.pf_shops; cfg printflix.counter_order_settings; o printflix.orders; c printflix.counter_requests; token_hash text; request_hash text; total bigint; pages bigint; q jsonb;
begin
 if p_request is null or p_tracking is null or p_pages is null or p_copies is null or p_color is null or p_pages not between 1 and 500 or p_copies not between 1 and 20 then raise exception 'Invalid print preferences'; end if;
 select * into s from public.pf_shops where handle=p_slug or slug=p_slug for share;
 if s.id is null then raise exception 'Shop unavailable'; end if;
 token_hash:=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex');
 request_hash:=encode(sha256(convert_to(jsonb_build_array(p_slug,p_pages,p_copies,p_color,p_version)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(s.id::text,0));
 select * into o from printflix.orders where shop_id=s.id and actor_hash=token_hash and request_key=p_request;
 if found then
  if o.request_hash<>request_hash then raise exception 'Request conflict'; end if;
  select * into c from printflix.counter_requests where order_id=o.id;
  return printflix.counter_view(o,c);
 end if;
 if s.version is distinct from p_version or not printflix.counter_available(s.id) then raise exception 'Ordering unavailable or rates changed'; end if;
 select * into cfg from printflix.counter_order_settings where shop_id=s.id;
 pages:=p_pages::bigint*p_copies; total:=pages*case when p_color then s.color else s.bw end;
 if pages>cfg.max_pages or total>cfg.max_paise then raise exception 'Counter request exceeds limit'; end if;
 if (select count(*) from printflix.orders where shop_id=s.id and created_at>now()-interval '10 minutes')>=30 or (select count(*) from printflix.orders x join printflix.counter_requests r on r.order_id=x.id where x.shop_id=s.id and x.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and r.expires_at>now())>=50 then raise exception 'Counter busy'; end if;
 q:=jsonb_build_object('pages',p_pages,'copies',p_copies,'color',p_color,'totalPages',pages,'unitPaise',case when p_color then s.color else s.bw end,'totalPaise',total,'currency','INR','rateVersion',s.version,'estimate',true);
 insert into printflix.orders(shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,payment,state) values(s.id,'QR',token_hash,p_request,request_hash,token_hash,q,'PENDING','COUNTER_PENDING') returning * into o;
 insert into printflix.counter_requests(order_id,expires_at) values(o.id,now()+make_interval(mins=>cfg.expiry_minutes)) returning * into c;
 insert into printflix.counter_events(order_id,event) values(o.id,'CREATED');
 return printflix.counter_view(o,c);
end $$;
create function public.pf_track_counter(p_tracking uuid,p_cancel boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare o printflix.orders; c printflix.counter_requests;
begin
 select x.* into o from printflix.orders x join printflix.counter_requests r on r.order_id=x.id where x.tracking_hash=encode(sha256(convert_to(p_tracking::text,'UTF8')),'hex') for update of x;
 if not found then return null; end if;
 select * into c from printflix.counter_requests where order_id=o.id;
 if p_cancel and c.cash_received_at is null and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.expires_at>now() then
  update printflix.orders set state='COUNTER_CANCELLED' where id=o.id returning * into o;
  insert into printflix.counter_events(order_id,event) values(o.id,'CUSTOMER_CANCELLED');
 end if;
 return printflix.counter_view(o,c);
end $$;
create function public.pf_owner_counter_requests() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(view order by created_at desc),'[]'::jsonb) from (select printflix.counter_view(o,c) view,o.created_at from public.pf_shops s join printflix.orders o on o.shop_id=s.id join printflix.counter_requests c on c.order_id=o.id where s.owner_id=auth.uid() order by o.created_at desc,o.id limit 100) r
$$;
create function public.pf_owner_counter_action(p_order uuid,p_action text,p_verified_paise bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare o printflix.orders; c printflix.counter_requests; next_state text;
begin
 select x.* into o from printflix.orders x join public.pf_shops s on s.id=x.shop_id join printflix.counter_requests r on r.order_id=x.id where x.id=p_order and s.owner_id=auth.uid() for update of x;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 select * into c from printflix.counter_requests where order_id=o.id;
 if c.cash_received_at is null and c.expires_at<=now() then raise exception 'Request expired'; end if;
 if p_action='accept' and o.state='COUNTER_PENDING' then next_state:='COUNTER_ACCEPTED';
 elsif p_action='reject' and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') then next_state:='COUNTER_CANCELLED';
 elsif p_action='cash' and o.state='COUNTER_ACCEPTED' and p_verified_paise=(o.quote->>'totalPaise')::bigint and not printflix.suspended(o.shop_id) then
  next_state:='COUNTER_CASH_CONFIRMED';
  update printflix.counter_requests set cash_received_at=now(),updated_at=now() where order_id=o.id returning * into c;
 elsif p_action='ready' and o.state='COUNTER_CASH_CONFIRMED' then next_state:='COUNTER_READY';
 elsif p_action='collect' and o.state='COUNTER_READY' then next_state:='COUNTER_COLLECTED';
 else raise exception 'Action not allowed'; end if;
 -- Never use CAPTURED / NOT_REQUIRED or create a group: this is a manual cash record, not dispatch authorization.
 update printflix.orders set state=next_state where id=o.id returning * into o;
 insert into printflix.counter_events(order_id,event,actor) values(o.id,p_action,auth.uid());
 return printflix.counter_view(o,c);
end $$;
revoke all on function public.pf_create_counter_request(text,uuid,uuid,integer,integer,boolean,bigint),public.pf_track_counter(uuid,boolean),public.pf_owner_counter_requests(),public.pf_owner_counter_action(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.pf_create_counter_request(text,uuid,uuid,integer,integer,boolean,bigint),public.pf_track_counter(uuid,boolean) to anon,authenticated;
grant execute on function public.pf_owner_counter_requests(),public.pf_owner_counter_action(uuid,text,bigint) to authenticated;
