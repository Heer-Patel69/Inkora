begin;
insert into auth.users values('30000000-0000-0000-0000-000000000001','founder@example.org',now()),('30000000-0000-0000-0000-000000000002','sales@example.org',now());
insert into printflix.relay_trust(digest) values(encode(sha256(convert_to(repeat('c',64),'UTF8')),'hex'));
create or replace function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id','40000000-0000-0000-0000-000000000001','aal',current_setting('test.aal',true),'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',floor(extract(epoch from now()))),jsonb_build_object('method','password','timestamp',floor(extract(epoch from now()))),jsonb_build_object('method','otp','timestamp',floor(extract(epoch from now())))))$$;
create or replace function printflix.founder_otp() returns boolean language sql as $$select auth.uid()='30000000-0000-0000-0000-000000000001'$$;
insert into public.pf_shops(name,address,pin,owner_id) values ('Demo Office','Shop 10','123456','30000000-0000-0000-0000-000000000001');
create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
insert into auth.sessions values('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',null);
set local role anon;
do $$
declare p text:=repeat('c',64);b jsonb:=jsonb_build_object('realm','site','route','login','trace',gen_random_uuid(),'network',repeat('a',64));r jsonb;
begin
 assert not has_schema_privilege('anon','printflix','usage');
 begin perform public.pf_guard(repeat('z',64),b);raise exception 'bad relay';exception when insufficient_privilege then null;end;
 for j in 1..30 loop
  r:=public.pf_guard(p,b||jsonb_build_object('keys',jsonb_build_array(jsonb_build_object('key',repeat('a',64),'limit',120),jsonb_build_object('key',lpad(j::text,64,'0'),'limit',4))));
  assert r->>'retry' is null;
 end loop;
 for j in 1..5 loop
  r:=public.pf_guard(p,b||jsonb_build_object('keys',jsonb_build_array(jsonb_build_object('key',lpad(j::text,64,'0'),'limit',120),jsonb_build_object('key',repeat('d',64),'limit',4))));
  if j=3 then assert r->>'challenge'='true';end if;
 end loop;
 assert (r->>'retry')::int>0;
 r:=public.pf_guard(p,b||jsonb_build_object('keys',jsonb_build_array(jsonb_build_object('key',repeat('f',64),'limit',120),jsonb_build_object('key',repeat('d',64),'limit',4,'soft',true))));
 assert r->>'challenge'='true' and r->>'retry' is null;
end $$;
set local role authenticated;
do $$
declare boss text:='30000000-0000-0000-0000-000000000001';p text:=repeat('c',64);
 q jsonb:='{"tab":"directory","expected":1,"reason":"Shop access review","confirmed":true}';j jsonb;r jsonb;a jsonb;
begin
 perform set_config('request.jwt.claim.sub',boss,true);
 assert public.pf_session_ok(p,'owner') and not public.pf_session_ok(p,'partner');
 assert public.pf_contact_allowed(p,'different@example.org');
 assert not public.pf_contact_allowed(p,'sales@example.org');
 assert not public.pf_staff_verified();
 assert not public.pf_session_ok(p,'owner',true);
 perform set_config('test.aal','aal2',true);
 assert public.pf_staff_verified();
 assert (public.pf_team(p,'accept')->>'founder')::boolean;
 assert public.pf_session_ok(p,'hq',true);
 assert not public.pf_contact_allowed(p,'different@example.org');
 r:=public.pf_security_admin(p,'overview','{}');
 assert r->'alerts'->0->>'outcome'='limited';
 a:=jsonb_build_object('ids',jsonb_build_array(r->'alerts'->0->>'id'),'reason','Reviewed volume','confirm',true,'resolved',true);
 assert public.pf_security_admin(p,'alerts',a)->'results'->0->>'changed'='true';
 assert public.pf_security_admin(p,'alerts',a)->'results'->0->>'changed'='false';
 assert public.pf_security_admin(p,'alerts',a||'{"resolved":false}')->'results'->0->>'changed'='true';
 j:=public.pf_security_admin(p,'prepare',q);
 q:=q||jsonb_build_object('ticket',j->'ticket');
 begin perform public.pf_security_admin(p,'download',q||'{"tab":"orders"}');raise exception 'substituted filters';exception when insufficient_privilege then null;end;
 r:=public.pf_security_admin(p,'download',q);
 assert r->>'count'='1' and r->'rows'->0->>'email' like '%***%' and not (r->'rows'->0 ? 'owner_email');
 begin perform public.pf_security_admin(p,'download',q);raise exception 'reuse';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000002',true);
 assert not public.pf_session_ok(p,'owner');
 begin perform public.pf_security_admin(p,'overview','{}');raise exception 'unauthorized';exception when insufficient_privilege then null;end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',true);
do $$
declare p text:=repeat('c',64); q jsonb:='{"tab":"directory","expected":1,"reason":"Shop access review","confirmed":true}'; j jsonb;
begin
 j:=public.pf_security_admin(p,'prepare',q);
 update printflix.export_tickets set expires=now()-interval '1 second' where id=(j->>'ticket')::uuid;
 assert public.pf_security_admin(p,'download',q||jsonb_build_object('ticket',j->'ticket'))->>'expired'='true';
 q:=q||'{"expected":2}';
 j:=public.pf_security_admin(p,'prepare',q);
 assert public.pf_security_admin(p,'download',q||jsonb_build_object('ticket',j->'ticket'))->>'failed'='true';
 perform printflix.expire_security();
 assert (select count(*) from printflix.activity where action='export.expired')=1;
 assert not exists(select from pg_class c join pg_namespace s on s.oid=c.relnamespace
   where (s.nspname='printflix' or s.nspname='public' and c.relname like 'pf_%') and c.relkind='r'
   and (not relrowsecurity or has_table_privilege('anon',c.oid,'SELECT,INSERT,DELETE,UPDATE')
        or s.nspname='printflix' and has_table_privilege('authenticated',c.oid,'SELECT,INSERT,DELETE,UPDATE')));
end $$;
update auth.sessions set not_after=now()-interval '1 second';
select set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',true);
do $$begin
 assert not public.pf_staff_verified();
 assert not public.pf_session_ok(repeat('c',64),'owner');
 assert (select count(*) from printflix.activity where action='export.release')=1;
 assert not exists(select from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='printflix' and c.relname in ('guard_counts','export_tickets','security_events') and (not relrowsecurity or has_table_privilege('authenticated',c.oid,'SELECT')));
end $$;
rollback;
