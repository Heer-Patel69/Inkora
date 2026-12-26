begin;
-- Only keyed hashes cross the perimeter. The service relay has no table grants.
create table printflix.guard_counts(
 route text not null, key_hash text not null, bucket timestamptz not null, hits integer not null,
 primary key(route,key_hash,bucket));
create index pf_guard_prune on printflix.guard_counts(bucket);
create table printflix.security_events(
 id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), correlation uuid not null,
 actor uuid, actor_role text not null, operation text not null, scope text not null, route text not null, outcome text not null, source text,
 severity text not null default 'info', resolved boolean not null default false);
create index pf_security_time on printflix.security_events(at desc);
create index pf_security_open on printflix.security_events(at desc) where not resolved and severity<>'info';
create table printflix.export_tickets(
 id uuid primary key default gen_random_uuid(), actor uuid not null, fingerprint bytea not null,
 expires timestamptz not null default now()+interval '2 minutes', redeemed timestamptz);
create index pf_export_expiration on printflix.export_tickets(expires);
do $$declare tbl regclass;begin
 foreach tbl in array array['printflix.guard_counts'::regclass,'printflix.security_events','printflix.export_tickets'] loop
  execute format('alter table %s enable row level security',tbl);
  execute format('revoke all on %s from public,anon,authenticated',tbl);
 end loop;
end $$;

create function public.pf_guard(proof text, b jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r text:=b->>'route'; k jsonb; n integer; cap integer; wait_s int:=0; risk boolean:=false;
 minute_start timestamptz:=date_trunc('minute',now()); trace uuid:=(b->>'trace')::uuid;
 action_name text:=coalesce(b->>'audit',r); actor_kind text:='anonymous';
 event text:=b->>'outcome'; src text:=b->>'network'; realm text:=b->>'realm';
begin
 perform printflix.check_relay(proof);
 if r is null or r not in ('login','register','recovery','code','confirm','upload','commit','catalog','status','pair','agent','webhook','export','hq','contact','write','download')
 or realm is null or realm not in ('hq','partner','site') or src is null or src!~'^[a-f0-9]{64}$' or trace is null then raise insufficient_privilege; end if;
 if event is null then
  if coalesce(jsonb_array_length(b->'keys'),0) not between 2 and 6 then raise insufficient_privilege; end if;
  for k in select value from jsonb_array_elements(b->'keys') order by value->>'key' loop
   cap:=(k->>'limit')::int;
   if cap is null or cap not between 1 and 100000 or coalesce(k->>'key','')!~'^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
   insert into printflix.guard_counts values(r,k->>'key',minute_start,1)
   on conflict(route,key_hash,bucket) do update set hits=least(100001,guard_counts.hits+1) returning hits into n;
   if n>cap and (k->>'soft') is distinct from 'true' then
    wait_s:=greatest(wait_s,60-extract(second from now())::int,least(60,(n-cap)*2));
   elsif n*2>=cap then risk:=true;end if;
  end loop;
  if wait_s=0 then return jsonb_build_object('challenge',risk);end if;
  event:='limited';
 elsif event not in ('failed','success','challenge','requested','delivered','expired','denied') then raise insufficient_privilege;end if;
 if action_name!~'^[a-zA-Z]{1,32}$' then raise insufficient_privilege;end if;
 if auth.uid() is not null then
  actor_kind:=case
   when realm='hq' then coalesce((select case when founder then 'founder' else 'staff' end from printflix.team where uid=auth.uid() and state='active' limit 1),'signed in')
   when realm='partner' then 'partner session'
   when exists(select from public.pf_shops where owner_id=auth.uid()) then 'owner'
   else 'signed in' end;
 end if;
 insert into printflix.security_events(correlation,actor,actor_role,operation,scope,route,outcome,source,severity)
 values(trace,auth.uid(),actor_kind,action_name,realm,r,event,left(src,12),case when event in ('denied','limited') then 'high' when event in ('failed','challenge') then 'warning' else 'info' end);
 return jsonb_build_object('retry',wait_s);
end $$;

-- Retain the existing verified founder and OTP predicate without copying a personal identifier.
-- Replace the public function in place so existing policies keep the same function OID.
do $$declare predicate text;begin
 select prosrc into strict predicate from pg_proc where oid='public.pf_staff_verified()'::regprocedure;
 execute format('create function printflix.founder_otp() returns boolean language sql stable security definer set search_path=%L as %L','',predicate);
end $$;
create function printflix.active_session() returns boolean language plpgsql stable set search_path='' as $$
declare ok boolean;
begin
 if auth.uid() is null or auth.jwt()->>'session_id' is null then return false; end if;
 execute 'select exists(select from auth.sessions where id=$1 and user_id=$2 and (not_after is null or not_after>now()))'
 into ok using (auth.jwt()->>'session_id')::uuid,auth.uid();
 return ok;
end $$;
revoke all on function printflix.founder_otp(),printflix.active_session() from public,anon,authenticated;

create or replace function public.pf_staff_verified() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2' and printflix.active_session() and printflix.founder_otp() and
  exists(select from jsonb_array_elements(auth.jwt()->'amr') x where x->>'method'='totp' and
  to_timestamp((x->>'timestamp')::bigint) between now()-interval '15 minutes' and now()),false)
$$;

-- Check the Supabase session as well as the signed access token after sign-out.
create function public.pf_session_ok(proof text, realm text, step_up boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare claim jsonb:=auth.jwt(); u auth.users;
begin
 perform printflix.check_relay(proof);
 select * into u from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if not found or not printflix.active_session() then return false;end if;
 if step_up and (claim->>'aal' is distinct from 'aal2' or not exists(select from jsonb_array_elements(claim->'amr') x
  where x->>'method'='totp' and to_timestamp((x->>'timestamp')::bigint) between now()-interval '5 minutes' and now())) then return false;end if;
 case realm
  when 'hq' then return exists(select from printflix.team where uid=u.id and email=lower(u.email) and state='active');
  when 'partner' then return exists(select from public.pf_partner_applications where email=lower(u.email) and consent and not suspended);
  when 'contact' then return exists(select from public.pf_shops where owner_id=u.id)
   and exists(select from jsonb_array_elements(claim->'amr') x where x->>'method'='password'
    and to_timestamp((x->>'timestamp')::bigint) between now()-interval '5 minutes' and now())
   and not exists(select from printflix.team where uid=u.id or email=lower(u.email))
   and not exists(select from public.pf_partner_applications where email=lower(u.email));
  when 'owner' then return exists(select from public.pf_shops where owner_id=u.id);
  when 'active' then return true;
  else return false;
 end case;
end $$;

-- Preserve account links that use email as their key. No direct writes to auth.users.
create function public.pf_contact_allowed(proof text, target text) returns boolean
language sql security definer set search_path='' as $$
 select public.pf_session_ok(proof,'contact') and length(target) between 5 and 120
  and not exists(select from printflix.team where email=lower(trim(target)))
  and not exists(select from public.pf_partner_applications where email=lower(trim(target)))
  and not exists(select from auth.users where lower(email)=lower(trim(target)))
$$;
revoke all on function public.pf_contact_allowed(text,text) from public,anon;
grant execute on function public.pf_contact_allowed(text,text) to authenticated;

create function public.pf_security_admin(proof text, op text,b jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare m printflix.team:=printflix.member(proof); rid uuid; result jsonb; rows_out jsonb:='[]';
 job printflix.export_tickets; params jsonb:=b-'ticket'; tab text:=params->>'tab'; reason text:=trim(b->>'reason');
 digest bytea:=sha256(convert_to(params::text,'UTF8')); state boolean;
begin
 if m.founder is not true or public.pf_staff_verified() is not true or public.pf_session_ok(proof,'hq',op<>'overview') is not true then raise insufficient_privilege;end if;
 if op='overview' then
  return jsonb_build_object('trend',(select coalesce(jsonb_agg(t),'[]') from
   (select at::date as day,route,outcome,count(*) total from printflix.security_events where at>=current_date-6 group by 1,2,3 order by 1 desc,2) t),
   'alerts',(select coalesce(jsonb_agg(a),'[]') from
   (select id,at,scope,route,operation,actor_role,outcome,source,severity,resolved from printflix.security_events
     where severity<>'info' order by at desc limit 50) a));
 end if;
 if coalesce(length(reason),0) not between 5 and 160 or reason~*'(https?://|@|[0-9]{7}|[[:cntrl:]])' then raise exception 'Provide a short reason without personal data';end if;
 if op='alerts' then
  if b->>'confirm' is distinct from 'true' or coalesce(jsonb_array_length(b->'ids'),0) not between 1 and 50 or jsonb_typeof(b->'resolved') is distinct from 'boolean' then raise insufficient_privilege;end if;
  state:=(b->>'resolved')::boolean;
  for rid in select distinct value::uuid from jsonb_array_elements_text(b->'ids') order by 1 loop
   update printflix.security_events set resolved=state where id=rid and severity<>'info' and resolved<>state;
   rows_out:=rows_out||jsonb_build_object('id',rid,'changed',found);
  end loop;
  insert into printflix.activity(actor,action,subject,details) values(m.uid,'security.alerts','alerts',jsonb_build_object('status',state,'reason',reason,'results',rows_out));
  return jsonb_build_object('results',rows_out);
 end if;
 if tab is null or tab not in ('directory','partners','orders','ledger','audit') or (params->>'expected')::int not between 1 and 1000 then raise insufficient_privilege;end if;
 if op='prepare' then
  if b->>'confirmed' is distinct from 'true' or coalesce((params->>'expected')::int,0)<1 then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtext(m.id::text));
  if (select count(*) from printflix.export_tickets where actor=m.uid and expires>now()-interval '8 minutes')>=5 then raise insufficient_privilege;end if;
  insert into printflix.export_tickets(actor,fingerprint) values(m.uid,digest) returning * into job;
  insert into printflix.activity(actor,action,subject,details) values(m.uid,'export.request',job.id::text,jsonb_build_object('reason',reason,'status',tab,'rows',params->'expected'));
  return jsonb_build_object('ticket',job.id,'expires',job.expires);
 elsif op='download' then
  update printflix.export_tickets set redeemed=now() where id=(b->>'ticket')::uuid and actor=m.uid and fingerprint=digest and redeemed is null returning * into job;
  if not found then raise insufficient_privilege;end if;
  if job.expires<=now() then
   insert into printflix.activity(actor,action,subject) values(m.uid,'export.expired',job.id::text);
   return '{"expired":true}';
  end if;
  begin
   result:=public.pf_insights(proof,params||'{"export":true}');
   if result->'rows' is null or jsonb_array_length(result->'rows')<>(params->>'expected')::int then raise exception 'Selection changed';end if;
   insert into printflix.activity(actor,action,subject) values(m.uid,'export.release',job.id::text);
   return result;
  exception when others then
   insert into printflix.activity(actor,action,subject) values(m.uid,'export.failed',job.id::text);
   return '{"failed":true}';
  end;
 end if;
 raise insufficient_privilege;
end $$;
create index pf_ticket_actor on printflix.export_tickets(actor,expires);

-- Invoke daily from a private maintenance job. No public scheduler privileges.
create function printflix.expire_security() returns void language plpgsql set search_path='' as $$
begin
 delete from printflix.guard_counts where bucket<now()-interval '1 hour';
 delete from printflix.security_events where at<now()-interval '30 days';
 with expired as (delete from printflix.export_tickets where expires<=now() returning *)
 insert into printflix.activity(actor,action,subject)
 select actor,'export.expired',id::text from expired where redeemed is null;
end $$;
revoke all on function printflix.expire_security(),public.pf_guard(text,jsonb),public.pf_session_ok(text,text,boolean),public.pf_security_admin(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_guard(text,jsonb) to anon,authenticated;
grant execute on function public.pf_session_ok(text,text,boolean),public.pf_security_admin(text,text,jsonb) to authenticated;
commit;
