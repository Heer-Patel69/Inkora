begin;
do $test$
declare uid uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; proof text:=repeat('a',64); pc text:=repeat('b',24); hp text:=repeat('c',32);
 o jsonb; d jsonb; token uuid:=gen_random_uuid(); claim jsonb; job uuid; lease uuid; code text; num bigint;
begin
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused) values(uid,'Shop test '||uid::text,'Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 select version into v from public.pf_shops where id=sid;
 update printflix.operation_controls set enabled=true where scope='global' and feature in ('dispatch','pay_at_shop','customer_orders');
 insert into printflix.operation_controls values(sid::text,'dispatch',true);
 insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(proof,'UTF8')),'hex'));
 if public.pf_order_availability(slug)->>'payAtShop' is distinct from 'false' then raise exception 'No printers';end if;
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,pc,hp,encode(sha256(convert_to(proof,'UTF8')),'hex'),true,true,false,now(),now(),now(),'Offline');
 begin
  perform public.pf_create_counter_request(slug,gen_random_uuid(),gen_random_uuid(),1,1,false,v);
  raise exception 'Offline accepted';
 exception when others then if sqlerrm not like 'No compatible%' then raise;end if;end;
 update printflix.dispatch_devices set reported_status='Idle',summary_seen=now()-interval '2 minutes' where shop_id=sid;
 if public.pf_order_availability(slug)->>'payAtShop' is distinct from 'false' then raise exception 'Stale accepted';end if;
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,pc,repeat('d',32),encode(sha256(convert_to(proof,'UTF8')),'hex'),true,true,false,now(),now(),now(),'Idle');
 update public.pf_shops set listed=false where id=sid;
 if exists(select from public.pf_shop_cards() z where z->>'id'=slug) or not exists(select from public.pf_shop_cards(slug)) then raise exception 'Link only';end if;
 update public.pf_shops set listed=true where id=sid returning version into v;
 perform public.pf_routing(pc,repeat('d',32),false,true,false);
 if public.pf_order_availability(slug)->>'mono'<>'false' then raise exception 'Mono not disabled';end if;
 begin
  perform public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),1,0,false,v,gen_random_uuid(),repeat('a',64),1,null,null);
  raise exception 'Mono accepted';
 exception when others then if sqlerrm not like 'No compatible%' then raise;end if;end;
 perform public.pf_routing(pc,repeat('d',32),true,true,false);
 if public.pf_order_availability(slug)->>'printers' is distinct from '1' then raise exception 'Spare printer';end if;
 begin
  perform public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),1,0,true,v,gen_random_uuid(),repeat('a',64),1,null,null);
  raise exception 'Duplex accepted';
 exception when others then if sqlerrm not like 'No compatible%' then raise;end if;end;
 o:=public.pf_sorted_document(slug,gen_random_uuid(),token,1,0,false,v,gen_random_uuid(),repeat('a',64),1,null,null)->'order';
 job:=(o->>'id')::uuid; num:=(o->>'number')::bigint;
 if num is null or o->>'reference'<>'0001' or o->>'eta' is null then raise exception 'Number or ETA missing';end if;
 if public.pf_number_status(proof,num) ?| array['reference','id','pickup','payment'] or public.pf_number_status('bad',num) is not null then raise exception 'Private data';end if;
 perform public.pf_owner_counter_action(job,'accept');
 hp:=repeat('d',32);
 perform public.pf_agent_panel(sid,pc,proof,jsonb_build_array(jsonb_build_object('identity',hp,'name','HP test','copies','{"mono":14,"colour":1,"total":15,"printTotal":144}'::jsonb)));
 if not exists(select from jsonb_array_elements(public.pf_printer_enrollment()) z where z->>'printer'=hp and z->'meter'->>'total'='15' and z->'meter'->>'printTotal'='144') then raise exception 'Meter missing';end if;
 if not public.pf_order_alerts(sid,pc,proof) @> jsonb_build_array(num) then raise exception 'Missing order alert';end if;
 if public.pf_agent_notices(sid,pc,proof,'[]')->'orderStages'->>num::text is distinct from 'Accepted' then raise exception 'Missing accepted stage';end if;
 if public.pf_agent_notices(sid,'different-device',proof,'[]') is not null then raise exception 'Unpaired notice';end if;
 perform public.pf_routing(pc,hp,false,true,false);
 if public.pf_dispatch(sid,pc,hp,proof,'claim',null,true,false) is not null then raise exception 'Wrong route';end if;
 perform public.pf_routing(pc,hp,true,true,false);
 claim:=public.pf_dispatch(sid,pc,hp,proof,'claim',null,true,false);
 lease:=(claim->>'ticket')::uuid;code:=upper(substr(replace(job::text,'-',''),1,10));
 if public.pf_dispatch(sid,pc,hp,proof,'start',lease)->>'ok' is distinct from 'true' then raise exception 'Start';end if;
 if public.pf_agent_notices(sid,pc,proof,'[]')->'orderStages'->>num::text is distinct from 'Printing' then raise exception 'Submission is not ready';end if;
 if public.pf_complete_print(sid,pc,hp,proof,lease,code,2,1,7) is not null
 or public.pf_complete_print(sid,pc,hp,proof,lease,'wrong',1,1,7) is not null
 or public.pf_complete_print(sid,pc,hp,proof,gen_random_uuid(),code,1,1,7) is not null then raise exception 'Wrong completion';end if;
 if public.pf_complete_print(sid,pc,hp,proof,lease,code,1,1,7)->>'ok' is distinct from 'true' then raise exception 'Printer proof';end if;
 perform public.pf_complete_print(sid,pc,hp,proof,lease,code,1,1,7);
 if public.pf_agent_notices(sid,pc,proof,'[]')->'orderStages' is distinct from jsonb_build_object(num::text,'Ready') then raise exception 'Ready notice';end if;
 d:=public.pf_track_counter(token,false);
 if d->>'state' is distinct from 'COUNTER_READY' or d->>'payment' is distinct from 'AWAITING_CASH' or (select count(*) from printflix.counter_events where order_id=job and event='ready')<>1 then raise exception 'Ready idempotency';end if;
 if cardinality(public.pf_dispatch_cleanup(sid,pc,hp,proof)) is distinct from 1 then raise exception 'Missing automatic cleanup';end if;
 if (public.pf_create_counter_request(slug,gen_random_uuid(),gen_random_uuid(),1,1,false,v)->>'number')::bigint is distinct from num+1 then raise exception 'Sequence';end if;
 -- Leave an unresolved print on the original PC, then pair the same HP again.
 o:=public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),1,0,false,v,gen_random_uuid(),repeat('a',64),1,null,null)->'order';
 job:=(o->>'id')::uuid;
 perform public.pf_owner_counter_action(job,'accept');
 claim:=public.pf_dispatch(sid,pc,hp,proof,'claim',null,true,false);
 lease:=(claim->>'ticket')::uuid;
 perform public.pf_dispatch(sid,pc,hp,proof,'start',lease);
 perform public.pf_dispatch(sid,pc,hp,proof,'review',lease);
 o:=public.pf_sorted_document(slug,gen_random_uuid(),gen_random_uuid(),1,0,false,v,gen_random_uuid(),repeat('a',64),1,null,null)->'order';
 perform public.pf_owner_counter_action((o->>'id')::uuid,'accept');
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled)
 values(sid,repeat('e',24),hp,encode(sha256(convert_to(proof,'UTF8')),'hex'),true);
 perform public.pf_printer_enrollment(pc,hp,false);
 if public.pf_dispatch(sid,repeat('e',24),hp,proof,'claim',null,true,false) is not null then raise exception 'Fresh review bypassed';end if;
 update printflix.counter_files set review_at=now()-interval '11 minutes' where order_id=job;
 perform public.pf_printer_enrollment(pc,hp,true);
 if public.pf_dispatch(sid,repeat('e',24),hp,proof,'claim',null,true,false) is not null then raise exception 'Active pairing bypassed';end if;
 perform public.pf_printer_enrollment(pc,hp,false);
 claim:=public.pf_dispatch(sid,repeat('e',24),hp,proof,'claim',null,true,false);
 if claim->>'job' is distinct from o->>'id' or not exists(select from printflix.counter_files where order_id=job and phase='review' and confirmed=0)
 then raise exception 'Retired pairing blocked new work or changed old work';end if;
end $test$;
rollback;
