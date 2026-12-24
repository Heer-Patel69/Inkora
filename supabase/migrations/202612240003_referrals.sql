begin;
alter table printflix.partner_codes add column enabled boolean not null default true, add column expires_at timestamptz;
alter table printflix.shop_referrals add column source text not null default 'owner';
alter table public.pf_partner_applications add column profile jsonb not null default '{}', add column suspended boolean not null default false;
create table printflix.lookup_windows (
  client text primary key, since timestamptz not null default now(), attempts integer not null default 1
);
alter table printflix.lookup_windows enable row level security;
revoke all on printflix.lookup_windows from public,anon,authenticated;
create function printflix.canonical(k text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(upper(btrim(k)),'^([A-Z]{1,8})-?([0-9]{5})$','\1-\2')
$$;
create function printflix.refusal(k text,owner_email text default null) returns text language plpgsql set search_path='' as $$
declare r record;
begin
 select c.enabled,c.expires_at,a.suspended,a.email,a.status,a.consent into r from printflix.partner_codes c
 join public.pf_partner_applications a on a.id=c.application where c.code=k for share of a,c;
 if not found then return 'Code not found.';end if;
 if not r.enabled then return 'Code inactive.';end if;
 if r.expires_at<=now() then return 'Code expired.';end if;
 if r.status<>'Shortlisted' or not r.consent or r.suspended then return 'Partner not eligible.';end if;
 if r.email=lower(owner_email) then return 'Code not applicable to your own shop.';end if;
 return null;
end $$;
create function public.pf_referral_check(k text,client_key text,proof text) returns jsonb language plpgsql security definer set search_path='' as $$
declare tries int; reason text;
begin
 if length(proof) is distinct from 64 or client_key is null or client_key!~'^[a-f0-9]{64}$' or not exists(
 select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')) then raise insufficient_privilege;end if;
 insert into printflix.lookup_windows as w(client) values(client_key)
 on conflict(client) do update set attempts=case when w.since<now()-interval '1 minute' then 1 else least(w.attempts+1,31) end,
 since=case when w.since<now()-interval '1 minute' then now() else w.since end returning attempts into tries;
 if tries>30 then return jsonb_build_object('error','Too many checks. Wait a minute.','limited',true);end if;
 if random()<0.01 then delete from printflix.lookup_windows where since<now()-interval '1 hour';end if;
 reason:=printflix.refusal(printflix.canonical(k));
 return case when reason is null then jsonb_build_object('valid',true) else jsonb_build_object('error',reason) end;
end $$;
create or replace function public.pf_shop_referral(p_code text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid; own text; saved text; v text:=printflix.canonical(p_code);reason text;
begin
 select s.id,u.email into sid,own from public.pf_shops s join auth.users u on s.owner_id=u.id
 where u.id=auth.uid() and u.email_confirmed_at is not null for update of s;
 if sid is null then raise insufficient_privilege;end if;
 select code into saved from printflix.shop_referrals where shop=sid;
 if v is not null then
  if saved is not null and saved<>v then return jsonb_build_object('error','Referral already applied.');end if;
  if saved is null then
   reason:=printflix.refusal(v,own);
   if reason is not null then return jsonb_build_object('error',reason);end if;
   insert into printflix.shop_referrals(shop,code,source) select sid,v,case when s.created_at=now() then 'registration' else 'owner' end from public.pf_shops s where s.id=sid;
   saved:=v;
  end if;
 end if;
 return jsonb_build_object('code',saved);
end $$;
-- Keep shop creation and attribution in one transaction. RLS still applies to the insert.
create function public.pf_register_referred(shop_name text,street text,postal text,k text) returns jsonb language plpgsql set search_path='' as $$
declare sid uuid; result jsonb;
begin
 begin
  insert into public.pf_shops(name,address,pin) values(shop_name,street,postal) returning id into sid;
  result:=public.pf_shop_referral(coalesce(k,''));
  if result?'error' then raise exception using errcode='P0100';end if;

 exception when sqlstate 'P0100' then return result;
 end;
 return jsonb_build_object('name',shop_name);
end $$;
create function public.pf_apply_partner_details(applicant text,place text,contact text,agreed boolean,details jsonb)
 returns boolean language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(details) is distinct from 'object' or length(details::text)>1800 or
 coalesce(details->>'mobile','')!~'^[0-9]{10}$' or coalesce(details->>'pin','')!~'^[0-9]{6}$'
 or coalesce(details->>'kind','') not in ('Individual','Business') or exists(select from unnest(array['area','state','occupation','experience']) x where coalesce(length(trim(details->>x)),0) not between 1 and 120)
 then raise exception 'Invalid application';end if;
 insert into public.pf_partner_applications(name,city,email,consent,profile) values(trim(applicant),trim(place),lower(trim(contact)),agreed,
 jsonb_build_object('mobile',details->>'mobile','pin',details->>'pin','kind',details->>'kind','area',details->>'area','state',details->>'state','occupation',details->>'occupation','experience',details->>'experience','website',details->>'website'))
 on conflict(email) do nothing;
 return true;
end $$;
revoke all on function public.pf_referral_check(text,text,text),public.pf_register_referred(text,text,text,text),public.pf_apply_partner_details(text,text,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.pf_referral_check(text,text,text),public.pf_apply_partner_details(text,text,text,boolean,jsonb) to anon;
grant execute on function public.pf_register_referred(text,text,text,text) to authenticated;
create or replace function public.pf_partner_portal() returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.pf_partner_applications%rowtype; v text; prefix text;
begin
 select p.* into a from public.pf_partner_applications p join auth.users u on lower(u.email)=p.email
 where u.id=auth.uid() and u.email_confirmed_at is not null and p.consent for update of p;
 if not found then return jsonb_build_object('status','No application'); end if;
 if a.suspended then return jsonb_build_object('status','Suspended');end if;
 if a.status<>'Shortlisted' then return jsonb_build_object('status',a.status); end if;
 select code into v from printflix.partner_codes where application=a.id;
 if v is null then
  prefix:=coalesce(nullif(left(regexp_replace(upper(split_part(trim(a.name),' ',1)),'[^A-Z]','','g'),8),''),'PF');
  for i in 1..20 loop
   insert into printflix.partner_codes(application,code) values(a.id,prefix||'-'||(10000+floor(random()*90000)::int))
   on conflict do nothing returning code into v;
   exit when v is not null;
  end loop;
  if v is null then raise exception 'Try again'; end if;
 end if;
 return jsonb_build_object('status',a.status,'code',v,'notice',printflix.refusal(v),'name',a.name,'referrals',
 coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'registered',s.created_at,'activated',s.published) order by r.linked_at desc)
 from printflix.shop_referrals r join public.pf_shops s on s.id=r.shop where r.code=v),'[]'),'shops',(select count(*) from printflix.shop_referrals where code=v));
end $$;
commit;
