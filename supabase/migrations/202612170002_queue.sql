-- V7. Merchant stock, approval gates and cleanup use the one hosted PostgreSQL schema.
create function public.pf_stock() returns table(sku text,units bigint)
 language sql stable security definer set search_path='' as $$
 select m.sku,sum(m.units) from printflix.inventory_movements m
 join public.pf_shops s on s.id=m.shop_id
 where s.owner_id=auth.uid() group by m.sku order by m.sku
$$;
create function public.pf_move_stock(item text,delta integer,event uuid)
 returns boolean language plpgsql security definer set search_path='' as $$
declare tenant uuid; prior printflix.inventory_movements; begin
 select id into strict tenant from public.pf_shops where owner_id=auth.uid() for update;
 if length(trim(item)) not between 1 and 60 or delta=0 or delta not between -1000000 and 1000000 then raise exception 'Invalid movement';end if;
 select * into prior from printflix.inventory_movements where shop_id=tenant and event_id=event;
 if found then
  if prior.sku<>trim(item) or prior.units<>delta then raise exception 'Different movement already saved';end if;
  return false;
 end if;
 if (select coalesce(sum(units),0) from printflix.inventory_movements where shop_id=tenant and sku=trim(item))+delta<0 then raise sqlstate 'PT409' using message='Insufficient stock'; end if;
 insert into printflix.inventory_movements(shop_id,sku,units,kind,event_id) values(tenant,trim(item),delta,'manual',event);
 return true;
end $$;
revoke all on function public.pf_stock(),public.pf_move_stock(text,integer,uuid) from public,anon;
grant execute on function public.pf_stock(),public.pf_move_stock(text,integer,uuid) to authenticated;
create index pf_inventory_total on printflix.inventory_movements(shop_id,sku);
create table printflix.shop_clock(shop_id uuid primary key references public.pf_shops,seq bigint not null default 0);
alter table printflix.shop_clock enable row level security;
create function printflix.approve_pilot(tenant uuid,gid uuid,evidence text,expected_hash text)
 returns bigint language plpgsql security invoker set search_path='' as $$
declare g printflix.groups; v bigint; begin
 perform 1 from public.pf_shops where id=tenant and published and not paused for update;
 if not found then raise exception 'Shop paused';end if;
 select * into strict g from printflix.groups where id=gid and shop_id=tenant for update;
 if g.approval_hash=evidence and g.manifest_hash=expected_hash and g.ready_seq is not null then return g.ready_seq;end if;
 if evidence is null or evidence !~ '^[a-f0-9]{64}$' or g.manifest_hash is distinct from expected_hash or g.state<>'VALIDATED' or g.hold or g.expires_at<=now() then raise exception 'Approval denied';end if;
 perform 1 from printflix.orders where shop_id=tenant and id=g.order_id and payment='NOT_REQUIRED' and state in ('AUTHORIZED','IN_PROGRESS') for update;
 if not found then raise exception 'Unauthorized';end if;
 if not (select coalesce(bool_and(state='VERIFIED' and sha256 is not null),false) from printflix.objects where shop_id=tenant and group_id=gid) then raise exception 'Files unavailable';end if;
 insert into printflix.shop_clock values(tenant,1) on conflict(shop_id) do update set seq=printflix.shop_clock.seq+1 returning seq into v;
 update printflix.groups set ready_seq=v,state='READY',approval_hash=evidence where id=gid;
 insert into printflix.outbox(shop_id,event_type,aggregate_id,revision) values(tenant,'group.ready',gid,v);
 return v;
end $$;
create function printflix.claim(tenant uuid,device uuid,agent uuid,gid uuid,evidence text)
 returns uuid language plpgsql security invoker set search_path='' as $$
declare g printflix.groups;p printflix.printers;a uuid;begin
 perform 1 from public.pf_shops where id=tenant and published and not paused for update;
 if not found then return null;end if;
 select * into p from printflix.printers where shop_id=tenant and id=device and enabled for update;
 if not found or exists(select from printflix.attempts where printer_id=device and released_at is null) then return null;end if;
 select x.* into g from printflix.groups x join printflix.orders o on x.order_id=o.id and x.shop_id=o.shop_id
 where x.shop_id=tenant and o.payment='NOT_REQUIRED' and o.state in ('AUTHORIZED','IN_PROGRESS')
 and x.state='READY' and not x.hold and x.ready_seq is not null and x.approval_hash is not null
 and x.settings->>'media'=p.media and (p.color or x.settings->>'color'='false') and (p.duplex or x.settings->>'duplex'='false')
 order by x.ready_seq,x.ordinal,x.id limit 1 for update of x,o;
 if not found or g.id is distinct from gid or g.approval_hash is distinct from evidence then return null;end if;
 insert into printflix.attempts(shop_id,group_id,printer_id,agent_id,epoch,lease_until) values(tenant,g.id,p.id,agent,g.epoch+1,now()+interval '120 seconds') returning id into a;
 update printflix.groups set state='CLAIMED',epoch=epoch+1 where id=g.id;
 insert into printflix.outbox(shop_id,event_type,aggregate_id,revision) values(tenant,'group.claimed',g.id,g.epoch+1);
 return a;
end $$;
create function printflix.confirm_group(tenant uuid,attempt uuid,fence bigint)
 returns boolean language plpgsql security invoker set search_path='' as $$
declare a printflix.attempts;g printflix.groups;begin
 select * into strict a from printflix.attempts where shop_id=tenant and id=attempt and epoch=fence for update;
 if a.stage='CONFIRMED' then return false;end if;
 if a.stage<>'OUTPUT_VERIFIED' or a.released_at is not null then raise exception 'Evidence missing'; end if;
 select * into strict g from printflix.groups where id=a.group_id and shop_id=tenant and epoch=fence and not hold for update;
 perform 1 from printflix.orders where shop_id=tenant and id=g.order_id and payment='NOT_REQUIRED' and state in ('AUTHORIZED','IN_PROGRESS') for update;
 if not found then raise exception 'Order blocked';end if;
 update printflix.attempts set stage='CONFIRMED',released_at=now() where id=a.id;
 update printflix.groups set state='PRINT_CONFIRMED' where id=g.id;
 update printflix.objects set state='REVOKED' where group_id=g.id and shop_id=tenant;
 insert into printflix.cleanup(object_id,location,reason) select f.id,loc,'confirmed' from printflix.objects f cross join unnest(array['R2','AGENT','PREVIEW']) loc where f.group_id=g.id and f.shop_id=tenant on conflict do nothing;
 insert into printflix.outbox(shop_id,event_type,aggregate_id,revision) values(tenant,'group.confirmed',g.id,fence);
 return true;
end $$;
revoke all on all functions in schema printflix from public,anon,authenticated;
revoke all on printflix.shop_clock from public,anon,authenticated;
