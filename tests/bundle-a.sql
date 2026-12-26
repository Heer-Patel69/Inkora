begin;
insert into auth.users values('30000000-0000-0000-0000-000000000001','founder@example.org',now()),('30000000-0000-0000-0000-000000000002','sales@example.org',now());
insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('c',64),'UTF8')),'hex'));
create or replace function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('aal',current_setting('test.aal',true),'amr',jsonb_build_array(jsonb_build_object('method','otp','timestamp',floor(extract(epoch from now())))))$$;
create or replace function public.pf_staff_verified() returns boolean language sql as $$select auth.uid()='30000000-0000-0000-0000-000000000001'$$;
insert into public.pf_shops(id,owner_id,name,address,pin) values('30000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000002','Sample','Test road','123456');
set local role authenticated;
do $$
declare boss text:='30000000-0000-0000-0000-000000000001';owner text:='30000000-0000-0000-0000-000000000002';sid text:='30000000-0000-0000-0000-000000000003';p text:=repeat('c',64);a jsonb:=jsonb_build_object('shop',sid,'version','A1','confirm','A1','reason','Review fixture');u jsonb;
begin
 perform set_config('request.jwt.claim.sub',boss,true);
 perform set_config('test.aal','aal2',true);
 perform public.pf_team(p,'accept');
 assert public.pf_plan_admin(p,a||'{"action":"preview"}')->>'migrations'='0';
 begin perform public.pf_plan_admin(p,a||jsonb_build_object('action','schedule','starts',now()));raise exception 'backdate';exception when raise_exception then if sqlerrm<>'Prospective start required' then raise;end if;end;
 begin perform public.pf_plan_admin(p,a||jsonb_build_object('action','schedule','starts',now()+interval '1 day'));raise exception 'legacy republished';exception when raise_exception then if sqlerrm<>'Prospective start required' then raise;end if;end;
 perform public.pf_plan_admin(p,a||'{"action":"invite"}');
 perform set_config('request.jwt.claim.sub',owner,true);
 assert public.pf_membership()->>'state'='pilot';
 begin perform public.pf_membership('activate','magenta','monthly','A1');raise exception 'early activation';exception when insufficient_privilege then null;end;
 begin perform public.pf_plan_admin(p,a||'{"action":"extend","days":5}');raise exception 'owner elevated';exception when insufficient_privilege then null;end;
 assert not has_schema_privilege('authenticated','printflix','usage');
end $$;
reset role;
update printflix.plan_revision set approved_by=(select id from printflix.team where founder limit 1),starts=now()-interval '1 hour' where version='A1';
do $$
declare sid uuid:='30000000-0000-0000-0000-000000000003'; u jsonb; k uuid; n uuid; rec record;
begin
 assert public.pf_membership()->>'state'='eligible';
 u:=public.pf_membership('activate','magenta','monthly','A1');
 assert u->>'state'='trialing' and u->>'remaining'='30' and u->>'autoDebit'='false' and u->>'duePaise'='0';
 assert u->>'available'='100' and u->'limits'->>'monthly'='39900';
 begin perform public.pf_membership('activate','key','yearly','A1');raise exception 'trial repeated';exception when unique_violation then null;end;
 select * into rec from printflix.wa_window('2028-01-31 12:00+05:30','2028-02-29 12:01+05:30');
 assert rec.first_at='2028-02-29 12:00+05:30'::timestamptz and rec.next_at='2028-03-31 12:00+05:30'::timestamptz;
 k:=gen_random_uuid();
 assert printflix.reserve_wa(sid,k)='reserved';
 assert printflix.reserve_wa(sid,k)='reserved';
 assert public.pf_membership()->>'reserved'='1';
 update printflix.wa_orders set hold_until=now()-interval '1 minute';
 assert public.pf_membership()->>'available'='100';
 insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled) values(sid,'pc1','p1','fixture',true),(sid,'pc2','p2','fixture',true);
 begin
  insert into printflix.dispatch_devices(shop_id,device,printer,secret_hash,enabled) values(sid,'pc3','p3','fixture',true);
  raise exception 'third PC allowed';
 exception when raise_exception then if sqlerrm<>'Trial device limit reached' then raise;end if;end;
 assert public.pf_membership()->>'chargesPaise' is null;
 insert into printflix.wa_delivery values('free',sid,now(),'service',0,'fixture'),('paid',sid,now(),'utility',17,'fixture');
 assert public.pf_membership()->>'chargesPaise'='17' and public.pf_membership()->>'used'='0';
 for j in 1..100 loop
  k:=gen_random_uuid();
  assert printflix.reserve_wa(sid,k)='reserved';
  if j=100 then
   assert printflix.reserve_wa(sid,gen_random_uuid())='limit';
   begin insert into printflix.orders(shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,state) values(sid,'QR','test',k,'test','bypass','{}','COUNTER_ACCEPTED');raise exception 'bypass';exception when raise_exception then if sqlerrm<>'Preserve verified origin' then raise;end if;end;
  end if;
  insert into printflix.orders(shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,state) values(sid,'WHATSAPP','test',k,'test',k::text,'{}','COUNTER_ACCEPTED') returning id into n;
  assert printflix.reserve_wa(sid,k)='committed';
 end loop;
 assert printflix.print_reconciliation(n)->>'settledPaise' is null;
 insert into printflix.print_settlement_event values
  ('capture-1',n,now(),'capture',10000,null),('gst-1',n,now(),'fee_gst',36,'shop'),
  ('fee-1',n,now(),'processing_fee',200,'shop'),('settled-1',n,now(),'settlement',9764,null);
 begin
  insert into printflix.print_settlement_event values ('fee-1',n,now(),'processing_fee',200,'shop');
  raise exception 'duplicate fee accepted';
 exception when unique_violation then null;end;
 assert printflix.print_reconciliation(n)->>'settlementDifferencePaise'='0';
 insert into printflix.print_settlement_event values('refund-1',n,now(),'refund',100,null);
 assert printflix.print_reconciliation(n)->>'settlementDifferencePaise'='-100';
 update printflix.orders set state='COUNTER_CANCELLED' where id=n;
 assert printflix.reserve_wa(sid,gen_random_uuid())='limit';
 assert public.pf_membership()->>'used'='100';
 assert (select count(*) from printflix.wa_alerts)=3;
 insert into printflix.orders(shop_id,channel,actor_hash,request_key,request_hash,tracking_hash,quote,state) values(sid,'QR','test',gen_random_uuid(),'test','qr','{}','COUNTER_ACCEPTED');
 assert (select count(*) from printflix.print_policy where commission_paise=0)=101;
 update printflix.trials set started=now()-interval '31 days',ends=now()-interval '1 day';
 assert public.pf_membership()->>'state'='expired' and public.pf_membership()->>'duePaise'='0';
 assert printflix.reserve_wa(sid,gen_random_uuid())='expired';
 assert (select count(*) from printflix.orders where state='COUNTER_ACCEPTED')=100;
end $$;
update printflix.trials set started=now(),ends=now()+interval '30 days';
set local role authenticated;
do $$
declare p text:=repeat('c',64);a jsonb:=jsonb_build_object('shop','30000000-0000-0000-0000-000000000003','version','A1','confirm','A1','reason','Review fixture');
begin
 perform set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',true);
 perform public.pf_plan_admin(p,a||'{"action":"extend","days":3}');
 perform public.pf_plan_admin(p,a||'{"action":"budget","paise":1000}');
 perform set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000002',true);
 assert public.pf_membership()->>'remaining'='33' and public.pf_membership()->>'budgetPaise'='1000';
 perform set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',true);
 perform public.pf_plan_admin(p,a||'{"action":"revoke"}');
 perform set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000002',true);
 assert public.pf_membership()->>'state'='revoked' and public.pf_membership()->>'available'='0';
end $$;
rollback;
