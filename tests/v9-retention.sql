begin;
do $test$
declare next_job jsonb; held_job jsonb; j printflix.counter_files; old_ticket uuid; obj uuid:=gen_random_uuid(); uid uuid:=gen_random_uuid(); other_uid uuid:=gen_random_uuid(); evt uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; o jsonb; d jsonb; denied boolean:=false; tok uuid:=gen_random_uuid();req uuid:=gen_random_uuid();
begin
 insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('c',64),'UTF8')),'hex'));
 perform public.pf_file_retention(repeat('c',64),'stage',null,array[evt]);
 update printflix.pending_uploads set started=now()-interval '15 minutes',retry_after=now()-interval '1 minute' where object_id=evt;
 assert public.pf_file_retention(repeat('c',64),'due')=jsonb_build_array(evt);
 assert public.pf_file_retention(repeat('c',64),'due')='[]'::jsonb;
 perform public.pf_file_retention(repeat('c',64),'ack',null,array[evt]);
 assert not exists(select from printflix.pending_uploads where object_id=evt);
 perform public.pf_file_retention(repeat('c',64),'stage',null,array[obj]);
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid'),(other_uid,other_uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused) values(uid,'Shop test '||uid::text,'Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 select version into v from public.pf_shops where id=sid;
 update printflix.operation_controls set enabled=true where scope='global' and feature='dispatch';
 insert into printflix.operation_controls values(sid::text,'dispatch',true);
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,'fixture','online',repeat('0',64),true,true,true,now(),now(),now(),'Idle');
 update printflix.dispatch_devices set meter_seen=now(),meter='{"total":71,"printTotal":100}' where shop_id=sid;
 assert public.pf_owner_report()->'daily'->-1->>'copy_delta' is null;
 update printflix.dispatch_devices set meter_seen=now()+interval '1 second',meter='{"total":73,"printTotal":106}' where shop_id=sid;
 assert public.pf_owner_report()->'daily'->-1->>'copy_delta'='2' and public.pf_owner_report()->'daily'->-1->>'print_delta'='6';
 assert public.pf_owner_report()->'daily'->-1->>'walkins'='0';
 update printflix.dispatch_devices set meter_seen=now()+interval '2 seconds',meter='{"total":1}' where shop_id=sid;
 assert public.pf_owner_report()->'daily'->-1->>'copy_delta' is null;
 if not exists(select 1 from public.pf_shop_cards(slug) x where x->'ordering'->>'payAtShop'='true') then raise exception 'Card not taking requests';end if;
 if public.pf_next_label(slug) is distinct from '0001' then raise exception 'First ticket';end if;
 begin
  perform public.pf_sorted_document(slug,req,tok,3,1,true,v,obj,repeat('a',64),2,'0002',2);
  raise exception 'Mismatch accepted';
 exception when others then if sqlerrm<>'Label changed' then raise; end if;end;
 o:=public.pf_sorted_document(slug,req,tok,3,1,true,v,obj,repeat('a',64),2,'0001',2)->'order';
 assert not exists(select from printflix.pending_uploads where object_id=obj);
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

 assert public.pf_file_retention(repeat('c',64),'status',gen_random_uuid()) is null;
 begin perform public.pf_file_retention(repeat('d',64),'status',tok);raise exception 'proof';exception when insufficient_privilege then null;end;
 begin perform public.pf_file_retention(repeat('c',64),'erase',tok);raise exception 'unprinted';exception when insufficient_privilege then null;end;
 begin
  update printflix.counter_files set expires_at=now()-interval '1 second' where object_id=obj;
  assert public.pf_counter_file((o->>'id')::uuid,false) is null;
  assert public.pf_file_retention(repeat('c',64),'due') @> jsonb_build_array(obj);
  assert public.pf_file_retention(repeat('c',64),'due')='[]'::jsonb;
  update printflix.counter_files set phase='leased' where object_id=obj;
  raise exception 'expired lease';
 exception when raise_exception then if sqlerrm<>'Print source expired' then raise;end if;end;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'cash',1600);
 perform public.pf_owner_counter_action((o->>'id')::uuid,'ready');
 assert public.pf_file_retention(repeat('c',64),'erase',tok)->>'object'=obj::text;
 assert public.pf_file_retention(repeat('c',64),'terminal',tok)->>'object'=obj::text;
 perform public.pf_file_retention(repeat('c',64),'ack',null,array[obj]);
 assert public.pf_file_retention(repeat('c',64),'erase',tok)->>'removed' is not null;
 assert public.pf_track_counter(tok,false)->>'reference'='0001';
end $test$;
rollback;
