begin;
do $test$
declare next_job jsonb; held_job jsonb; j printflix.counter_files; old_ticket uuid; obj uuid:=gen_random_uuid(); uid uuid:=gen_random_uuid(); other_uid uuid:=gen_random_uuid(); evt uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; o jsonb; d jsonb; denied boolean:=false; tok uuid:=gen_random_uuid();req uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid'),(other_uid,other_uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused) values(uid,'Shop test '||uid::text,'Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 select version into v from public.pf_shops where id=sid;
 update printflix.operation_controls set enabled=true where scope='global' and feature='dispatch';
 insert into printflix.operation_controls values(sid::text,'dispatch',true);
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,'fixture','online',repeat('0',64),true,true,true,now(),now(),now(),'Idle');
 if not exists(select 1 from public.pf_shop_cards(slug) x where x->'ordering'->>'payAtShop'='true') then raise exception 'Card not taking requests';end if;
 if public.pf_next_label(slug) is distinct from '0001' then raise exception 'First ticket';end if;
 begin
  perform public.pf_sorted_document(slug,req,tok,3,1,true,v,obj,repeat('a',64),2,'0002',2);
  raise exception 'Mismatch accepted';
 exception when others then if sqlerrm<>'Label changed' then raise; end if;end;
 o:=public.pf_sorted_document(slug,req,tok,3,1,true,v,obj,repeat('a',64),2,'0001',2)->'order';
 -- Model a grandfathered owner-print upload for the manual file access and pickup checks.
 if o->'quote'->>'automation' is distinct from 'true' then raise exception 'New job is not automated';end if;
 update printflix.orders set quote=jsonb_set(quote,'{automation}','false') where id=(o->>'id')::uuid;
 if o->>'reference' is distinct from '0001' or o->>'sortGroup' is distinct from '2' or o->>'marked' is distinct from 'true' then raise exception 'Wrong ticket';end if;
 if o->>'documentMode'<>'UPLOADED' or (o->'quote'->>'totalPaise')::int<>1600 or o::text like '%'||obj::text||'%' then raise exception 'Document quote or privacy failed';end if;
 if public.pf_create_document_request(slug,req,tok,3,1,true,v,gen_random_uuid(),repeat('a',64),2)->>'stored'<>'false' then raise exception 'Replay failed';end if;
 if public.pf_counter_file((o->>'id')::uuid,false) is not null then raise exception 'Pending access';end if;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'accept');
 if public.pf_counter_file((o->>'id')::uuid,false) is distinct from obj then raise exception 'Accepted access';end if;
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 if public.pf_counter_file((o->>'id')::uuid,false,tok) is not null then raise exception 'Cross tenant';end if;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 perform public.pf_owner_counter_action((o->>'id')::uuid,'cash',1600);
 perform public.pf_owner_counter_action((o->>'id')::uuid,'ready');
 if public.pf_counter_file((o->>'id')::uuid,false) is not null or public.pf_counter_file((o->>'id')::uuid,true) is distinct from obj then raise exception 'ready cleanup';end if;
 d:=public.pf_track_counter(tok,false);
 if length(d->>'pickup') is distinct from 8 or (d->>'confirmedSides')::integer is distinct from 4 then raise exception 'Missing pickup';end if;
 begin
  perform public.pf_owner_counter_action((o->>'id')::uuid,'collect',-1);
  raise exception 'Incorrect code accepted';
 exception when others then if sqlerrm<>'Check pickup code' then raise;end if;end;
 begin
  perform public.pf_collect_ticket((o->>'id')::uuid,'0001');
  raise exception 'Number alone accepted';
 exception when others then if sqlerrm<>'Pickup not authorized' then raise;end if;end;
 perform public.pf_present_ticket(tok);
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 begin
  perform public.pf_collect_ticket((o->>'id')::uuid,'0001');
  raise exception 'Cross shop collection';
 exception when others then if sqlerrm<>'Pickup not authorized' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 perform public.pf_collect_ticket((o->>'id')::uuid,'0001');
 if public.pf_track_counter(tok,false)->>'state' is distinct from 'COUNTER_COLLECTED' or public.pf_next_label(slug) is distinct from '0002' then raise exception 'Collection failed';end if;
 d:=public.pf_owner_report();
 if d->'daily'->-1->>'bw'<>'3' or d->'daily'->-1->>'colour'<>'1' or d->'daily'->-1->>'received'<>'1600' then raise exception 'Mixed order report';end if;
 req:=gen_random_uuid();tok:=gen_random_uuid();obj:=gen_random_uuid();
 o:=public.pf_create_document_request(slug,req,tok,3,0,false,v,obj,repeat('b',64),1)->'order';
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 perform public.pf_track_counter(tok,true);
 if public.pf_counter_file((o->>'id')::uuid,true,tok) is distinct from obj then raise exception 'Customer cleanup';end if;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 d:=public.pf_create_document_request(slug,gen_random_uuid(),gen_random_uuid(),11,0,false,v,gen_random_uuid(),repeat('d',64),11)->'order';
 if d->'quote'->>'documents'<>'11' then raise exception '11 files';end if;
 perform public.pf_accept_policy('risk',1000);
 req:=gen_random_uuid();tok:=gen_random_uuid();
 o:=public.pf_create_document_request(slug,req,tok,3,0,false,v,gen_random_uuid(),repeat('c',64),1)->'order';
 if o->>'state'<>'COUNTER_ACCEPTED' then raise exception 'Auto accept';end if;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'cash',600);
 -- Test only in this rollback transaction, replace the gate for this synthetic shop.
 execute format('create or replace function printflix.op_allowed(shop uuid,name text) returns boolean language sql stable set search_path='''' as %L','select shop='||quote_literal(sid)||'::uuid');
 j:=printflix.claim_document(sid,'pc1',true,true);
 if j.order_id is distinct from (o->>'id')::uuid then raise exception 'claim';end if;
 if (printflix.claim_document(sid,'pc2',true,true)).order_id is not null then raise exception 'double claim';end if;
 old_ticket:=j.lease;
 update printflix.counter_files set until_at=now()-interval '1 second' where order_id=j.order_id;
 j:=printflix.claim_document(sid,'pc2',true,true);
 if j.lease is null or j.lease=old_ticket or printflix.document_progress(sid,'pc1',j.order_id,old_ticket,'submitting',0) then raise exception 'lease';end if;
 if not printflix.document_progress(sid,'pc2',j.order_id,j.lease,'submitting',0) or not printflix.document_progress(sid,'pc2',j.order_id,j.lease,'review',1) or (printflix.claim_document(sid,'pc1',true,true)).order_id is not null then raise exception 'uncertain job';end if;
 delete from printflix.dispatch_devices where shop_id=sid and device='fixture';
 insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'));
 if public.pf_dispatch(sid,repeat('1',24),repeat('b',32),repeat('a',64),'claim') is not null then raise exception 'Auto-enrollment printed';end if;
 if public.pf_printer_enrollment()->0->>'enabled' is distinct from 'false' then raise exception 'Missing disabled candidate';end if;
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 begin
  perform public.pf_printer_enrollment(repeat('1',24),repeat('b',32),true);
  raise exception 'Other user granted enrollment';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 if public.pf_printer_enrollment(repeat('1',24),repeat('b',32),true)->0->>'enabled' is distinct from 'true' then raise exception 'Failed enrollment';end if;
 begin
  perform public.pf_service_status(sid,repeat('1',24),repeat('x',64),null);
  raise exception 'Bad proof accepted';
 exception when insufficient_privilege then null;end;
 perform public.pf_service_status(gen_random_uuid(),repeat('1',24),repeat('a',64),null);
 if public.pf_printer_enrollment()->0->>'serviceSeen' is not null then raise exception 'Wrong tenant';end if;
 perform public.pf_service_status(sid,repeat('1',24),repeat('a',64),null);
 perform public.pf_service_status(sid,repeat('1',24),repeat('a',64),jsonb_build_object(repeat('b',32),'Paper out'));
 if public.pf_printer_enrollment()->0->>'serviceSeen' is null or public.pf_printer_enrollment()->0->>'reportedStatus' is distinct from 'Paper out'
   or public.pf_printer_enrollment()->0->>'lastPoll' is not null then raise exception 'Service status mixed with idle claims';end if;
 perform public.pf_printer_enrollment(repeat('1',24),repeat('b',32),false);
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,'pc1','printer1',encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'),true,true,true,now(),now(),now(),'Idle');
 o:=public.pf_create_document_request(slug,gen_random_uuid(),gen_random_uuid(),2,0,false,v,gen_random_uuid(),repeat('e',64),1)->'order';
 if o->'quote'->>'automation' is distinct from 'true' then raise exception 'Not enrolled';end if;

 if public.pf_counter_file((o->>'id')::uuid,false) is not null then raise exception 'Download during automation';end if;
 begin
  perform public.pf_dispatch(sid,'other','printer1',repeat('a',64),'claim');
  raise exception 'Foreign PC accepted';
 exception when insufficient_privilege then null;end;
 if public.pf_order_availability(slug)->>'dispatch' is distinct from 'true' then raise exception 'Missing dispatch flag';end if;
 begin
  perform public.pf_dispatch(gen_random_uuid(),'pc1','printer1',repeat('a',64),'claim');
  raise exception 'Foreign shop accepted';
 exception when insufficient_privilege then null;end;
 d:=public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'claim');
 if d->>'job' is distinct from o->>'id' then raise exception 'Missing lease';end if;
 old_ticket:=(d->>'ticket')::uuid;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'start',old_ticket)->>'ok' is distinct from 'true' then raise exception 'Start failed';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'start',old_ticket) is not null then raise exception 'Replayed start';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'review',old_ticket)->>'ok' is distinct from 'true' then raise exception 'Review failed';end if;
 -- A held paid order must not be released, even after a separate review.
 held_job:=public.pf_create_document_request(slug,gen_random_uuid(),gen_random_uuid(),2,0,false,v,gen_random_uuid(),repeat('f',64),1)->'order';
 perform public.pf_owner_counter_action((held_job->>'id')::uuid,'cash',400);
 update printflix.counter_files set phase='waiting' where order_id=(held_job->>'id')::uuid;
 if not exists(select from jsonb_array_elements(public.pf_owner_counter_requests()) r where r->>'id'=held_job->>'id' and r->>'phase'='held') then raise exception 'Missing hold';end if;
 next_job:=public.pf_create_document_request(slug,gen_random_uuid(),gen_random_uuid(),1,0,false,v,gen_random_uuid(),repeat('6',64),1)->'order';
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'claim') is not null then raise exception 'Review cooldown';end if;
 update printflix.counter_files set review_at=clock_timestamp()-interval '25 seconds' where order_id=(o->>'id')::uuid;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'claim')->>'job' is distinct from next_job->>'id' then raise exception 'Fresh job starved';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'claim') is not null then raise exception 'Concurrent lease';end if;
 if not exists(select from jsonb_array_elements(public.pf_printer_enrollment()) r where r->>'device'='pc1' and r->>'lastPoll' is not null) then raise exception 'Missing poll';end if;
 update printflix.counter_files set until_at=now()-interval '1 second' where order_id=(next_job->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 begin
  perform public.pf_confirm_partial((o->>'id')::uuid,1);
  raise exception 'Foreign confirmation accepted';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 update printflix.counter_requests set expires_at=now()-interval '1 minute' where order_id=(o->>'id')::uuid;
 if public.pf_confirm_partial((o->>'id')::uuid,1)->>'confirmedSides' is distinct from '1' then raise exception 'Missing partial';end if;
 if public.pf_confirm_partial((o->>'id')::uuid,1)->>'phase' is distinct from 'review' then raise exception 'Requeued partial';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'review',old_ticket)->>'ok' is distinct from 'true' then raise exception 'Review ack lost';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'claim') is not null then raise exception 'Partial claimed again';end if;
 if public.pf_counter_file((o->>'id')::uuid,true) is not null then raise exception 'Early deletion';end if;
 if (public.pf_owner_report()->'active'->>'accepted')::int<1 then raise exception 'Active review expired';end if;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'ready');
 if (public.pf_owner_report()->'active'->>'due')::int<400 then raise exception 'Unpaid pickup omitted';end if;
 if public.pf_dispatch(sid,'pc1','printer1',repeat('a',64),'review',old_ticket)->>'ok' is distinct from 'true' then raise exception 'Late ack rejected';end if;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'cash',400);
 -- The earlier cancelled upload is now automated too. Acknowledge it independently.
 if not (obj=any(public.pf_dispatch_cleanup(sid,'pc1','printer1',repeat('a',64)))) then raise exception 'Cancelled file missing';end if;
 perform public.pf_dispatch_cleanup(sid,'pc1','printer1',repeat('a',64),array[obj]);
 if cardinality(public.pf_dispatch_cleanup(sid,'pc1','printer1',repeat('a',64)))<>1 then raise exception 'Cleanup scope';end if;
 perform public.pf_dispatch_cleanup(sid,'pc1','printer1',repeat('a',64),array[(d->>'object')::uuid]);
 if cardinality(public.pf_dispatch_cleanup(sid,'pc1','printer1',repeat('a',64)))<>0 then raise exception 'Cleanup receipt';end if;
end $test$;
rollback;

