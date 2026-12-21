-- With k occupied tickets one of the first k+1 must be free unless the ring is full.
create or replace function printflix.next_ticket(sid uuid) returns integer language sql stable set search_path='' as $$
 with active as materialized (
 select c.ticket_no from printflix.counter_requests c join printflix.orders o on o.id=c.order_id
 left join printflix.counter_files f on f.order_id=o.id
 where o.shop_id=sid and c.ticket_no is not null and o.state not in ('COUNTER_CANCELLED','COUNTER_COLLECTED','COUNTER_EXPIRED')
 and (o.state not in ('COUNTER_PENDING','COUNTER_ACCEPTED') or c.expires_at>now() or f.phase in ('submitting','review','leased') or c.cash_received_at is not null)
 ), start as (select coalesce((select last_no from printflix.ticket_cursor where shop=sid),0) n)
 select (n+i)%9999+1 from start,generate_series(0,least(9998,(select count(*)::int from active))) i where (n+i)%9999+1 not in (select ticket_no from active) order by i limit 1
$$;
revoke all on function printflix.next_ticket(uuid) from public,anon,authenticated;
