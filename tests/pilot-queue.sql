begin;
do $test$
declare
 u uuid:=gen_random_uuid();t uuid;o uuid:=gen_random_uuid();g uuid:=gen_random_uuid();p uuid:=gen_random_uuid();a uuid;r uuid:=gen_random_uuid();e text:=repeat('e',64);ev uuid:=gen_random_uuid();
begin
 insert into auth.users(id) values(u);
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.pf_shops(name,address,pin,published,paused) values('Test Fixture','Test only','123456',true,false) returning id into t;
 if not public.pf_move_stock('sheet',20,ev) or public.pf_move_stock('sheet',20,ev) then raise exception 'Stock dedup failed';end if;
 if (select units from public.pf_stock() where sku='sheet')<>20 then raise exception 'wrong balance';end if;
 insert into printflix.orders(id,shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,payment,state) values(o,t,'QR','test',gen_random_uuid(),'test',o::text,'{}','NOT_REQUIRED','AUTHORIZED');
 insert into printflix.groups(id,shop_id,order_id,ordinal,manifest_hash,settings,state) values(g,t,o,0,'test','{"media":"A4","color":false,"duplex":false}','VALIDATED');
 insert into printflix.objects(shop_id,group_id,bytes,sha256,state) values(t,g,30,'test','VERIFIED');
 insert into printflix.printers(id,shop_id,identity_hash,enabled,color,duplex,media) values(p,t,p::text,true,false,false,'A4');
 perform printflix.approve_pilot(t,g,e,'test');
 if printflix.claim(t,p,r,g,'wrong') is not null then raise exception 'invalid evidence accepted';end if;
 a:=printflix.claim(t,p,r,g,e);
 if a is null or printflix.claim(t,p,r,g,e) is not null then raise exception 'duplicate or failed claim';end if;
 begin perform printflix.confirm_group(t,a,1); raise exception 'missing output accepted';exception when others then if sqlerrm<>'Evidence missing' then raise;end if;end;
 update printflix.attempts set stage='OUTPUT_VERIFIED' where id=a;
 perform printflix.confirm_group(t,a,1);
 if printflix.confirm_group(t,a,1) or (select count(*) from printflix.cleanup where object_id in (select id from printflix.objects where group_id=g))<>3 then raise exception 'cleanup mismatch';end if;
end $test$;
select true as stock_dedup_and_fencing_passed;
rollback;