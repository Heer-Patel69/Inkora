begin;
insert into auth.users values('20000000-0000-0000-0000-000000000001','partner@example.org',now()),('20000000-0000-0000-0000-000000000002','owner@example.org',now());
insert into public.pf_partner_applications(name,city,email,consent,status) values('Jiya Shah','Delhi','partner@example.org',true,'Shortlisted');
insert into public.pf_shops(owner_id,name,address,pin) select id,'Test','Test lane','123456' from auth.users;
set local role authenticated;
do $$
declare k text;
begin
 perform set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
 k:=public.pf_partner_portal()->>'code';
 assert k is not null and k ~ '^JIYA-[0-9]{5}$';
 assert public.pf_partner_portal()->>'code'=k;
 assert public.pf_shop_referral(k)?'error';
 perform set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
 assert public.pf_shop_referral()->>'code' is null;
 assert public.pf_shop_referral(lower(k))->>'code'=k;
 assert public.pf_shop_referral('TEST-10000')?'error';
 assert public.pf_shop_referral()->>'code'=k;
 assert public.pf_partner_portal()->>'status'='No application';
 assert not has_function_privilege('anon','public.pf_partner_portal()','EXECUTE');
end $$;
rollback;