begin;
insert into auth.users values ('10000000-0000-0000-0000-000000000001','owner@example.org',now()),('10000000-0000-0000-0000-000000000002','test@example.org',now());
select public.pf_apply_partner_details('Longname Test','Test City','test@example.org',true,'{"area":"City","state":"Here","mobile":"1234567890","kind":"Business","pin":"123456","occupation":"print","experience":"none"}');
update public.pf_partner_applications set status='Shortlisted';
insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'));
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select set_config('test.code',public.pf_partner_portal()->>'code',true);
do $$
declare k text:=current_setting('test.code'); ip text:=repeat('a',64);
begin
 assert length(k)=14;
 assert public.pf_referral_check('wrong',ip,ip)->>'error'='Code not found.';
 update printflix.partner_codes set expires_at=now();
 assert public.pf_referral_check(k,ip,ip)->>'error'='Code expired.';
 update printflix.partner_codes set enabled=false,expires_at=null;
 assert public.pf_referral_check(k,ip,ip)->>'error'='Code inactive.';
 update printflix.partner_codes set enabled=true;
 for i in 1..27 loop assert public.pf_referral_check(k,ip,ip)='{"valid":true}'::jsonb;end loop;
 assert public.pf_referral_check(k,ip,ip)?'limited';
end $$;
set local role authenticated;
do $$
declare k text:=current_setting('test.code'); r jsonb;
begin
 assert public.pf_register_referred('Test shop','Demo lane','123456',k)?'error';
 assert not exists(select from public.pf_shops);
 perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
 r:=public.pf_register_referred('Test shop','Demo lane','123456','  '||lower(replace(k,'-',''))||' ');
 assert r->>'name'='Test shop';
 assert public.pf_shop_referral()->>'code'=k;
 assert public.pf_shop_referral('X12345')?'error';
 assert public.pf_partner_portal()->>'status'='No application';
 perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
 r:=public.pf_partner_portal();
 assert r->>'shops'='1' and r->'referrals'->0->>'name'='Test shop';
 assert r->'referrals'->0->>'trial'='Not started';
 assert not (r->'referrals'->0?'owner_id');
end $$;
rollback;
