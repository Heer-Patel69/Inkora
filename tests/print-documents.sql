begin;
do $test$
declare j printflix.counter_files; old_ticket uuid; obj uuid:=gen_random_uuid(); uid uuid:=gen_random_uuid(); other_uid uuid:=gen_random_uuid(); evt uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; o jsonb; d jsonb; denied boolean:=false; tok uuid:=gen_random_uuid();req uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid'),(other_uid,other_uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused) values(uid,'Shop test '||uid::text,'Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 select version into v from public.pf_shops where id=sid;
 if not exists(select 1 from public.pf_shop_cards(slug) x where x->'ordering'->>'payAtShop'='true') then raise exception 'Card not taking requests';end if;
 o:=public.pf_create_document_request(slug,req,tok,3,1,true,v,obj,repeat('a',64),2)->'order';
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
 d:=public.pf_owner_report();
 if d->'daily'->-1->>'bw'<>'3' or d->'daily'->-1->>'colour'<>'1' or d->'daily'->-1->>'received'<>'1600' then raise exception 'Mixed order report';end if;
 req:=gen_random_uuid();tok:=gen_random_uuid();obj:=gen_random_uuid();
 o:=public.pf_create_document_request(slug,req,tok,3,0,false,v,obj,repeat('b',64),1)->'order';
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 perform public.pf_track_counter(tok,true);
 if public.pf_counter_file((o->>'id')::uuid,true,tok) is distinct from obj then raise exception 'Customer cleanup';end if;
 perform set_config('request.jwt.claim.sub',uid::text,true);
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
end $test$;
rollback;

