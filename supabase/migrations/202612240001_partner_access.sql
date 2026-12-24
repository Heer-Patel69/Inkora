begin;
create table printflix.partner_codes(
 application uuid primary key references public.pf_partner_applications(id) on delete cascade,
 code text unique not null
);
create table printflix.shop_referrals(
 shop uuid primary key references public.pf_shops(id) on delete cascade,
 code text not null references printflix.partner_codes(code) on delete cascade,
 linked_at timestamptz not null default now()
);
create index pf_referrals_by_code on printflix.shop_referrals(code);
alter table printflix.partner_codes enable row level security;
alter table printflix.shop_referrals enable row level security;
revoke all on printflix.partner_codes, printflix.shop_referrals from public,anon,authenticated;
create function public.pf_partner_portal() returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.pf_partner_applications%rowtype; v text; prefix text;
begin
 select p.* into a from public.pf_partner_applications p join auth.users u on lower(u.email)=p.email
 where u.id=auth.uid() and u.email_confirmed_at is not null and p.consent for update of p;
 if not found then return jsonb_build_object('status','No application'); end if;
 if a.status<>'Shortlisted' then return jsonb_build_object('status',a.status); end if;
 select code into v from printflix.partner_codes where application=a.id;
 if v is null then
  prefix:=coalesce(nullif(left(regexp_replace(upper(split_part(trim(a.name),' ',1)),'[^A-Z]','','g'),8),''),'PF');
  for i in 1..20 loop
   insert into printflix.partner_codes values(a.id,prefix||'-'||(10000+floor(random()*90000)::int))
   on conflict do nothing returning code into v;
   exit when v is not null;
  end loop;
  if v is null then raise exception 'Try again'; end if;
 end if;
 return jsonb_build_object('status',a.status,'code',v,'shops',(select count(*) from printflix.shop_referrals where code=v));
end $$;
create function public.pf_shop_referral(p_code text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid; own text; saved text; v text:=upper(trim(p_code));
begin
 select s.id,lower(u.email) into sid,own from public.pf_shops s join auth.users u on s.owner_id=u.id
 where u.id=auth.uid() and u.email_confirmed_at is not null for update of s;
 if sid is null then raise exception 'Owner required'; end if;
 select code into saved from printflix.shop_referrals where shop=sid;
 if v is not null and saved is null then
  perform 1 from printflix.partner_codes c join public.pf_partner_applications p on p.id=c.application
   where c.code=v and p.status='Shortlisted' and p.email<>own and p.consent for share of p;
  if not found then return jsonb_build_object('error','Use an active code from another partner.'); end if;
  insert into printflix.shop_referrals(shop,code) values(sid,v);
  saved:=v;
 elsif v is not null and saved<>v then return jsonb_build_object('error','This shop already has a partner.');
 end if;
 return jsonb_build_object('code',saved);
end $$;
revoke all on function public.pf_shop_referral(text),public.pf_partner_portal() from public,anon,authenticated;
grant execute on function public.pf_shop_referral(text),public.pf_partner_portal() to authenticated;
create function public.pf_partner_can_login(contact text,proof text) returns boolean language sql security definer set search_path='' as $$
 select length(proof)=64 and exists(select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))
 and exists(select from public.pf_partner_applications where email=lower(trim(contact)) and consent)
$$;
revoke all on function public.pf_partner_can_login(text,text) from public,anon,authenticated;
grant execute on function public.pf_partner_can_login(text,text) to anon;
commit;
