-- Disposable migrated local database only. Characterize current queue order before any policy change.
begin;
do $qa$
declare
 uid uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; proof text:=repeat('a',64);
 pc text:=repeat('b',24); hp text:=repeat('c',32); short_id uuid; long_id uuid; picked uuid;
begin
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused)
 values(uid,'Queue fixture','Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 select version into v from public.pf_shops where id=sid;
 update printflix.operation_controls set enabled=true where scope='global' and feature in ('dispatch','pay_at_shop','customer_orders');
 insert into printflix.operation_controls values(sid::text,'dispatch',true);
 insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(proof,'UTF8')),'hex'));
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,pc,hp,encode(sha256(convert_to(proof,'UTF8')),'hex'),true,true,false,now(),now(),now(),'Idle');
 short_id:=(public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),1,0,false,v,gen_random_uuid(),repeat('d',64),1,null,null)->'order'->>'id')::uuid;
 long_id:=(public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),10,0,false,v,gen_random_uuid(),repeat('e',64),1,null,null)->'order'->>'id')::uuid;
 perform public.pf_owner_counter_action(short_id,'accept');
 perform public.pf_owner_counter_action(long_id,'accept');
 picked:=(public.pf_dispatch(sid,pc,hp,proof,'claim',null,true,false)->>'job')::uuid;
 if picked is distinct from long_id then raise exception 'Equal age preference changed, review baseline';end if;
 update printflix.counter_files set until_at=now()-interval '1 second' where order_id=picked;
 update printflix.orders set created_at=now()-interval '60 seconds' where id=short_id;
 picked:=(public.pf_dispatch(sid,pc,hp,proof,'claim',null,true,false)->>'job')::uuid;
 if picked is distinct from short_id then raise exception 'Age did not change preference';end if;
end $qa$;
rollback;
