begin;
-- Access is bound to the confirmed identity and a short-lived MFA session.
create table printflix.team(
 id uuid primary key default gen_random_uuid(),email text unique not null check(email=lower(trim(email)) and email like '%@%.%' and length(email)<=150),
 uid uuid unique references auth.users(id), name text not null check(length(trim(name)) between 2 and 90),
 mobile text, designation text,department text,area text,roles text[], rights text[] not null default '{}',
 state text not null default 'invited' check(state in ('active','invited','disabled')),
 founder boolean not null default false,expires timestamptz default now()+interval '7 days',last_login timestamptz,
 revoked timestamptz not null default '-infinity',created timestamptz not null default now()
);
create unique index pf_one_founder on printflix.team(founder) where founder;
create table printflix.activity(
 id bigint generated always as identity primary key,actor uuid references auth.users(id),action text not null,subject text,
 at timestamptz not null default now(),details jsonb not null default '{}'
);
create table printflix.leads(
 id uuid primary key default gen_random_uuid(),assigned uuid not null references printflix.team(id),
 shop text not null check(length(trim(shop)) between 2 and 100),person text,phone text,city text,address text,source text,interest text,notes text,
 follow_up date,status text not null check(status in ('New','Contacted','Interested','Demo scheduled','Demo completed','Registered','Activated','Converted','Not interested')),updated timestamptz not null default now()
);
create index pf_lead_queue on printflix.leads(assigned,follow_up);
create table printflix.role_templates(
 label text primary key,rights text[] not null default '{}'
);
-- Templates are editable starting points. They never grant access until explicitly assigned.
insert into printflix.role_templates(label) values('Sales Executive'),('Wholesale Operations Executive'),('Finance Executive'),('Support Executive'),('Custom Employee');
alter table printflix.team enable row level security;
alter table printflix.role_templates enable row level security;
alter table printflix.leads enable row level security;
alter table printflix.activity enable row level security;
revoke all on printflix.team,printflix.role_templates,printflix.leads,printflix.activity from public,anon,authenticated;
-- Reuse the pre-existing approved owner identity. No public bootstrap.
create function printflix.bootstrap_founder() returns void language plpgsql security definer set search_path='' as $$
begin
 if public.pf_staff_verified() is true and not exists(select from printflix.team where founder) then
  insert into printflix.team(uid,email,name,founder,state,expires)
  select id,lower(email),'Founder',true,'active',null from auth.users where id=auth.uid() and email_confirmed_at is not null on conflict do nothing;
 end if;
end $$;
create function printflix.check_relay(proof text) returns void language plpgsql set search_path='' as $$
begin
 if length(proof) is distinct from 64 or not exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise insufficient_privilege;end if;
end $$;
create function public.pf_team_allowed(contact text,proof text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform printflix.check_relay(proof);
 return exists(select from printflix.team where email=lower(trim(contact)) and (state='active' or state='invited' and expires>now()));
end $$;
create function printflix.member(proof text) returns printflix.team language plpgsql set search_path='' as $$
declare m printflix.team;
begin
 perform printflix.check_relay(proof);
 if auth.uid() is null or auth.jwt()->>'aal' is distinct from 'aal2' then raise insufficient_privilege;end if;
 select t.* into m from printflix.team t join auth.users u on u.id=t.uid and lower(u.email)=t.email
 where t.uid=auth.uid() and u.email_confirmed_at is not null and t.state='active' and
 exists(select from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method'='otp' and to_timestamp((a->>'timestamp')::bigint)>greatest(t.revoked,now()-interval '15 minutes')) for share of t;
 if not found then raise insufficient_privilege;end if;
 return m;
end $$;
create function printflix.allowed(m printflix.team,right_name text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(m.founder or right_name=any(m.rights),false)
$$;
create function printflix.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare val jsonb:=to_jsonb(new);
begin
 insert into printflix.activity(actor,action,subject,details) values(auth.uid(),tg_table_name||'.'||tg_op,coalesce(val->>'id',val->>'shop',val->>'code',val->>'label',val->>'scope'),
 jsonb_build_object('status',coalesce(val->>'state',val->>'status'),'feature',val->>'feature','enabled',val->>'enabled'));
 return new;
end $$;
do $$declare relation regclass;begin
 foreach relation in array array['printflix.team'::regclass,'printflix.role_templates','printflix.leads','printflix.catalog_items','printflix.operation_controls','printflix.partner_codes','printflix.shop_referrals','public.pf_partner_applications'] loop
 execute format('create trigger pf_log after insert or update on %s for each row execute function printflix.audit()',relation);
 end loop;
end $$;
create function printflix.approval_code() returns trigger language plpgsql security definer set search_path='' as $$
declare prefix text;
begin
 if new.status='Shortlisted' and new.consent and not exists(select from printflix.partner_codes where application=new.id) then
  prefix:=coalesce(nullif(left(regexp_replace(upper(split_part(trim(new.name),' ',1)),'[^A-Z]','','g'),8),''),'PF');
  for i in 1..20 loop
   insert into printflix.partner_codes(application,code) values(new.id,prefix||'-'||(10000+floor(random()*90000)::int)) on conflict do nothing;
   if found then return new;end if;
  end loop;
  raise exception 'Retry approval';
 end if;
 return new;
end $$;
create trigger pf_issue_ref after insert or update of status on public.pf_partner_applications for each row execute function printflix.approval_code();
create function public.pf_team(proof text,op text,b jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare m printflix.team;t uuid;perms text[];resp jsonb; assignee uuid;
begin
 perform printflix.check_relay(proof);
 if op='accept' then
  perform printflix.bootstrap_founder();
  update printflix.team t1 set uid=u.id,state='active',expires=null,last_login=now() from auth.users u
  where u.id=auth.uid() and lower(u.email)=t1.email and u.email_confirmed_at is not null and
   ((t1.state='invited' and t1.expires>now() and (t1.uid is null or t1.uid=u.id)) or (t1.state='active' and t1.uid=u.id));
 end if;
 m:=printflix.member(proof);
 if op in ('view','accept') then
  resp:=jsonb_build_object('id',m.id,'name',m.name,'founder',m.founder,'roles',m.roles,'rights',m.rights);
  if m.founder then
   resp:=resp||jsonb_build_object('team',(select jsonb_agg(to_jsonb(t2)-'uid' order by created) from printflix.team t2),
    'templates',(select jsonb_agg(to_jsonb(rt) order by label) from printflix.role_templates rt),
    'activity',(select jsonb_agg(to_jsonb(a)) from (select l.id,l.action,l.subject,l.at,t2.name from printflix.activity l left join printflix.team t2 on t2.uid=l.actor order by l.id desc limit 120)a),
    'operations',public.pf_staff_controls(),
    'applications',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'city',a.city,'email',a.email,'profile',a.profile,'status',a.status,'suspended',a.suspended,'code',replace(c.code,'-',''),'enabled',c.enabled,'expires',c.expires_at) order by a.created_at desc),'[]') from public.pf_partner_applications a left join printflix.partner_codes c on c.application=a.id));
  end if;
  if printflix.allowed(m,'leads.view') then resp:=resp||jsonb_build_object('leads',coalesce((select jsonb_agg(to_jsonb(l) order by follow_up) from printflix.leads l where m.founder or assigned=m.id),'[]')); end if;
  return resp;
 end if;
 t:=nullif(b->>'id','')::uuid;
 if op='lead' then
  if not printflix.allowed(m,case when t is null then 'leads.create' else 'leads.edit' end) then raise insufficient_privilege;end if;
  assignee:=case when m.founder then coalesce(nullif(b->>'assigned','')::uuid,m.id) else m.id end;
  if t is null then
   insert into printflix.leads(assigned,shop,person,phone,city,address,source,interest,notes,follow_up,status)
   values(assignee,b->>'shop',b->>'person',b->>'phone',b->>'city',b->>'address',b->>'source',b->>'interest',b->>'notes',nullif(b->>'follow_up','')::date,b->>'status');
  else
   update printflix.leads set assigned=assignee,shop=b->>'shop',person=b->>'person',phone=b->>'phone',city=b->>'city',address=b->>'address',source=b->>'source',interest=b->>'interest',notes=b->>'notes',follow_up=nullif(b->>'follow_up','')::date,status=b->>'status',updated=now()
   where id=t and (m.founder or assigned=m.id);
   if not found then raise insufficient_privilege;end if;
  end if;
 elsif not m.founder then raise insufficient_privilege;
 elsif op in ('invite','permissions','template') then
  perms:=array(select distinct jsonb_array_elements_text(b->'rights'));
  if exists(select from unnest(perms) p where p!~'^(leads|orders|catalog|finance|support|procurement|delivery|commissions)\.(view|create|edit|delete|approve|reject|export|assign|payments|pricing|refunds|sensitive)$') then raise insufficient_privilege;end if;
  if op='template' then update printflix.role_templates set rights=perms where label=b->>'label';
  elsif op='invite' then
   insert into printflix.team(name,email,mobile,designation,department,area,roles,rights)
    values(b->>'name',lower(trim(b->>'email')),b->>'mobile',b->>'designation',b->>'department',b->>'area',array(select jsonb_array_elements_text(b->'roles')),perms);
  else
   update printflix.team set rights=perms,roles=array(select jsonb_array_elements_text(b->'roles')),department=b->>'department',designation=b->>'designation',area=b->>'area' where id=t and not founder;
  end if;
  if not found then raise insufficient_privilege;end if;
 elsif op in ('disable','enable','revoke','renew') then
  update printflix.team set revoked=now(),state=case when op='disable' then 'disabled' when op='enable' then 'active' when op='renew' then 'invited' else state end,
   expires=case when op='renew' then now()+interval '7 days' else expires end where id=t and not founder and (op<>'enable' or uid is not null) and (op<>'renew' or uid is null);
  if not found then raise insufficient_privilege;end if;
 elsif op='control' then
  perform public.pf_staff_set_control(b->>'scope',b->>'feature',(b->>'enabled')::boolean);
 elsif op='product' then
  perform public.pf_staff_product(t,b->>'title',b->>'unit',(b->>'price')::int,(b->>'visible')::boolean);
 elsif op='partner' then
  update public.pf_partner_applications set status=b->>'status',suspended=coalesce((b->>'suspended')::boolean,suspended) where id=t;
  if not found then raise exception 'Missing partner';end if;
  update printflix.partner_codes set enabled=coalesce((b->>'enabled')::boolean,enabled),expires_at=case when b?'expires' then nullif(b->>'expires','')::timestamptz else expires_at end where application=t;
 else raise insufficient_privilege;
 end if;
 return '{"saved":true}';
end $$;
revoke all on function public.pf_team_allowed(text,text), public.pf_team(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_team_allowed(text,text) to anon;
grant execute on function public.pf_team(text,text,jsonb) to authenticated;
revoke all on function printflix.bootstrap_founder(),printflix.check_relay(text),printflix.member(text),printflix.allowed(printflix.team,text),printflix.audit(),printflix.approval_code() from public,anon,authenticated;
commit;
