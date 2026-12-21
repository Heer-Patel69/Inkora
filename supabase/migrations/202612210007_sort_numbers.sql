-- Shop-scoped labels. UUIDs and private tracking tokens remain authoritative.
alter table printflix.counter_requests add column ticket_no integer check(ticket_no between 1 and 9999),
 add column present_until timestamptz, add column sort_group integer, add column marked boolean default false;
create table printflix.ticket_cursor(shop uuid primary key references public.pf_shops(id),last_no integer not null);
alter table printflix.ticket_cursor enable row level security;
revoke all on printflix.ticket_cursor from public,anon,authenticated;
-- Preserve previous references as searchable aliases. No order state changes.
with numbered as (
 select o.id,row_number() over(partition by o.shop_id order by o.created_at,o.id) n
 from printflix.counter_requests c join printflix.orders o on o.id=c.order_id
)
update printflix.counter_requests c set ticket_no=n from numbered where c.order_id=numbered.id and n<=9999;
insert into printflix.ticket_cursor select o.shop_id,max(c.ticket_no) from printflix.counter_requests c
 join printflix.orders o on o.id=c.order_id group by o.shop_id;
create function printflix.next_ticket(sid uuid) returns integer language sql stable set search_path='' as $$
 with active as materialized (
 select c.ticket_no from printflix.counter_requests c join printflix.orders o on o.id=c.order_id
 left join printflix.counter_files f on f.order_id=o.id
 where o.shop_id=sid and c.ticket_no is not null and o.state not in ('COUNTER_CANCELLED','COUNTER_COLLECTED','COUNTER_EXPIRED')
 and (o.state not in ('COUNTER_PENDING','COUNTER_ACCEPTED') or c.expires_at>now() or f.phase in ('submitting','review','leased') or c.cash_received_at is not null)
 ), start as (select coalesce((select last_no from printflix.ticket_cursor where shop=sid),0) n)
 select (n+i)%9999+1 from start,generate_series(0,9998) i where (n+i)%9999+1 not in (select ticket_no from active) order by i limit 1
$$;
revoke all on function printflix.next_ticket(uuid) from public,anon,authenticated;
create function printflix.assign_ticket() returns trigger language plpgsql set search_path='' as $$
declare sid uuid;
begin
 select shop_id into strict sid from printflix.orders where id=new.order_id;
 perform pg_advisory_xact_lock(hashtextextended(sid::text,0));
 new.ticket_no:=printflix.next_ticket(sid);
 if new.ticket_no is null then raise exception 'Counter busy';end if;
 insert into printflix.ticket_cursor values(sid,new.ticket_no) on conflict(shop) do update set last_no=excluded.last_no;
 return new;
end $$;
create trigger pf_number before insert on printflix.counter_requests for each row execute function printflix.assign_ticket();
-- This hint is used only for opt-in marks. The commit below checks it under the shop lock.
create function public.pf_next_label(p_slug text) returns text language sql stable security definer set search_path='' as $$
 select lpad(printflix.next_ticket(s.id)::text,4,'0') from public.pf_shops s where s.published and (s.slug=p_slug or s.handle=p_slug)
$$;
create or replace function printflix.counter_view(o printflix.orders,c printflix.counter_requests) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('id',o.id,'reference',coalesce(lpad(c.ticket_no::text,4,'0'),'PF-'||upper(substr(replace(o.id::text,'-',''),1,10))),'sortGroup',c.sort_group,'marked',c.marked,'presentUntil',case when o.state='COUNTER_READY' then c.present_until end,'legacyReference','PF-'||upper(substr(replace(o.id::text,'-',''),1,10)),
 'phase',(select case when phase='waiting' and o.state in ('COUNTER_CASH_CONFIRMED','COUNTER_ACCEPTED') and o.quote->>'automation'='true' then 'held' else phase end from printflix.counter_files where order_id=o.id),
 'confirmedSides',(select case when phase='printed' then (o.quote->>'totalPages')::int when confirmed>0 then confirmed end from printflix.counter_files where order_id=o.id),
 'created_at',o.created_at,'expires_at',c.expires_at,'cash_received_at',c.cash_received_at,'quote',o.quote,'payment',case when c.cash_received_at is null then 'AWAITING_CASH' else 'CASH_RECORDED' end,'state',case when c.cash_received_at is null and c.expires_at<=now() and o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and not exists(select 1 from printflix.counter_files where order_id=o.id and phase in ('submitting','review')) then 'COUNTER_EXPIRED' else o.state end,'method','PAY_AT_SHOP','source','QR','documentMode',case when o.quote?'documents' then 'UPLOADED' else 'BRING_TO_COUNTER' end)
$$;
create function public.pf_sorted_document(p_slug text,p_request uuid,p_tracking uuid,p_mono integer,p_colour integer,p_duplex boolean,p_version bigint,p_object uuid,p_digest text,p_documents integer,p_label text,p_group integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; oid uuid;
begin
 if p_group is not null and p_group not between 1 and 9999 then raise exception 'Invalid group'; end if;
 r:=public.pf_create_document_request(p_slug,p_request,p_tracking,p_mono,p_colour,p_duplex,p_version,p_object,p_digest,p_documents);
 if r->>'stored'='true' then
  if p_label is not null and p_label is distinct from r->'order'->>'reference' then raise exception 'Label changed';end if;
  oid:=(r->'order'->>'id')::uuid;
  update printflix.counter_requests set sort_group=p_group,marked=p_label is not null where order_id=oid;
  r:=jsonb_set(r,'{order}',(r->'order')||jsonb_build_object('sortGroup',p_group,'marked',p_label is not null));
 end if;
 return r;
end $$;
-- A displayed number never grants access. The private receipt authorizes
-- a two-minute handoff only after Ready. Existing secret PINs keep working.
create function public.pf_present_ticket(p_tracking uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 r:=public.pf_track_counter(p_tracking,false);
 if r->>'state' is distinct from 'COUNTER_READY' then raise exception 'Not ready';end if;
 update printflix.counter_requests set present_until=now()+interval '2 minutes' where order_id=(r->>'id')::uuid;
 return public.pf_track_counter(p_tracking,false);
end $$;
create function public.pf_collect_ticket(p_order uuid,p_label text) returns jsonb language plpgsql security definer set search_path='' as $$
declare h text;
begin
 select o.tracking_hash into h from printflix.orders o join public.pf_shops s on o.shop_id=s.id
 join printflix.counter_requests c on c.order_id=o.id
 where o.id=p_order and s.owner_id=auth.uid() and o.state='COUNTER_READY' and c.cash_received_at is not null
 and c.present_until>clock_timestamp() and lpad(c.ticket_no::text,4,'0')=p_label for update of o,c;
 if not found then raise exception 'Pickup not authorized'; end if;
 return public.pf_owner_counter_action(p_order,'collect',printflix.pickup_number(h));
end $$;
revoke all on function public.pf_collect_ticket(uuid,text) from public,anon;
grant execute on function public.pf_collect_ticket(uuid,text) to authenticated;
grant execute on function public.pf_present_ticket(uuid),public.pf_next_label(text),public.pf_sorted_document(text,uuid,uuid,integer,integer,boolean,bigint,uuid,text,integer,text,integer) to anon,authenticated;
