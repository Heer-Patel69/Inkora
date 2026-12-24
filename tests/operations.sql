begin;
do $$
begin
 begin perform public.pf_staff_controls();raise exception 'unverified';exception when insufficient_privilege then null; end;
 begin perform public.pf_staff_product(null,'A4','ream',20000,true);raise exception 'unverified';exception when insufficient_privilege then null;end;
end $$;
insert into auth.users values('10000000-0000-0000-0000-000000000001','staff@example.invalid',now());
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
insert into public.pf_shops(name,address,pin) values ('Counter test','Shop 10','123456');
create or replace function public.pf_staff_verified() returns boolean language sql as $$select true$$;
set local role authenticated;
do $$
declare x jsonb;
begin
 perform public.pf_staff_product(null,'A4','ream',20000,true);
 x:=public.pf_staff_controls();
 assert x->'shops'->0->>'name'='Counter test';
 assert public.pf_catalog()->0->>'price'='20000';
 perform public.pf_staff_product((x->'products'->0->>'id')::uuid,'A4','ream',21000,false);
 assert public.pf_catalog()='[]'::jsonb;
end $$;
rollback;