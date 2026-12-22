begin;
do $test$
declare uid uuid:=gen_random_uuid(); other_uid uuid:=gen_random_uuid(); evt uuid:=gen_random_uuid(); sid uuid; slug text; v bigint; o jsonb; d jsonb; denied boolean:=false; tok uuid:=gen_random_uuid();req uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email) values(uid,uid::text||'@example.invalid'),(other_uid,other_uid::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 insert into public.pf_shops(owner_id,name,address,pin,published,paused) values(uid,'Shop test '||uid::text,'Test address','382421',true,false) returning id,handle into sid,slug;
 perform public.pf_save_order_settings(true,true,100,50000,60);
 if has_function_privilege('anon','public.pf_cash_switch(boolean)','execute') then raise exception 'Anonymous switch';end if;
 perform public.pf_cash_switch(false);
 if public.pf_my_order_settings()->>'enabled'<>'false' or public.pf_my_order_settings()->>'open'<>'true' then raise exception 'Closing cash changed hours';end if;
 perform public.pf_cash_switch(true);
 select version into v from public.pf_shops where id=sid;
 update printflix.operation_controls set enabled=true where scope='global' and feature='dispatch';
 insert into printflix.operation_controls values(sid::text,'dispatch',true);
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled,can_colour,can_duplex,last_idle_poll,service_seen,summary_seen,reported_status)
 values(sid,'fixture','online',repeat('0',64),true,true,true,now(),now(),now(),'Idle');
 if not exists(select 1 from public.pf_shop_cards(slug) x where x->'ordering'->>'payAtShop'='true') then raise exception 'Card not taking requests';end if;
 o:=public.pf_create_counter_request(slug,req,tok,3,2,false,v);
 if (o->'quote'->>'totalPaise')::integer<>1200 or public.pf_create_counter_request(slug,req,tok,3,2,false,v)->>'id'<>o->>'id' then raise exception 'Bad quote or replay';end if;
 perform public.pf_owner_counter_action((o->>'id')::uuid,'accept');
 perform public.pf_owner_counter_action((o->>'id')::uuid,'cash',1200);
 perform public.pf_owner_counter_action((o->>'id')::uuid,'ready');
 perform public.pf_log_walkin(evt,4,1,1800,'upi');
 perform public.pf_log_walkin(evt,4,1,1800,'upi');
 d:=public.pf_owner_report();
 if d->'daily'->-1->>'received'<>'1200' or d->'daily'->-1->>'bw'<>'6' or d->'daily'->-1->>'walk_upi'<>'1800' or jsonb_array_length(d->'walkins')<>1 or d->'active'->>'ready'<>'1' then raise exception 'Wrong totals';end if;
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 begin perform public.pf_owner_report();exception when insufficient_privilege then denied:=true; end;
 if not denied or has_function_privilege('anon','public.pf_owner_report()','execute') then raise exception 'Tenant check';end if;
 insert into public.pf_shops(owner_id,name,address,pin) values(other_uid,'Other shop '||other_uid::text,'Test address','382421');
 perform public.pf_cash_switch(false);
 if not exists(select from printflix.counter_order_settings where shop_id=sid and enabled and max_paise=50000) then raise exception 'Cross-shop switch';end if;
 if public.pf_owner_report()->'daily'->-1->>'received'<>'0' or jsonb_array_length(public.pf_owner_report()->'walkins')<>0 then raise exception 'Cross-tenant records';end if;
end $test$;
rollback;
