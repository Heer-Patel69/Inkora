create table printflix.owner_map(
 shop_id uuid primary key references public.pf_shops(id) on delete cascade,
 lat double precision not null,lon double precision not null,
 check(lat between -85 and 85 and lon between -180 and 180 and (lat<>0 or lon<>0))
);
alter table printflix.owner_map enable row level security;
revoke all on printflix.owner_map from public,anon,authenticated;
create function public.pf_my_pin() returns table(lat double precision,lon double precision)
language sql security definer stable set search_path='' as $$
 select m.lat,m.lon from printflix.owner_map m join public.pf_shops s on s.id=m.shop_id where s.owner_id=auth.uid()
$$;
create function public.pf_save_pin(latitude double precision,longitude double precision) returns boolean
language plpgsql security definer set search_path='' as $$
declare own uuid;
begin
 select id into strict own from public.pf_shops where owner_id=auth.uid();
 if latitude is null and longitude is null then delete from printflix.owner_map where shop_id=own;
 else insert into printflix.owner_map values(own,latitude,longitude) on conflict(shop_id) do update set lat=excluded.lat,lon=excluded.lon;end if;
 return true;
end $$;
revoke all on function public.pf_my_pin(),public.pf_save_pin(double precision,double precision) from public,anon;
grant execute on function public.pf_my_pin(),public.pf_save_pin(double precision,double precision) to authenticated;
create function public.pf_directory_map(p_slug text default null)
returns table(id text,name text,address text,pin text,bw integer,color integer,version bigint,lat double precision,lon double precision)
language sql stable security definer set search_path='' as $$
 select s.handle,s.name,s.address,s.pin,s.bw,s.color,s.version,m.lat,m.lon from public.pf_shops s left join printflix.owner_map m on m.shop_id=s.id
 where s.published and (p_slug is null or s.slug=p_slug or s.handle=p_slug) order by s.name,s.handle limit 100
$$;
revoke all on function public.pf_directory_map(text) from public;
grant execute on function public.pf_directory_map(text) to anon,authenticated;
create table public.pf_partner_applications(
 id uuid primary key default gen_random_uuid(),created_at timestamptz not null default now(),
 name text not null check(length(name) between 2 and 65),city text not null check(length(city) between 2 and 65),
 email text not null check(length(email) between 5 and 150 and email=lower(trim(email)) and position('@' in email)>1),
 consent boolean not null check(consent),status text not null default 'Pending' check(status in ('Pending','Shortlisted','Declined')),
 unique(email)
);
alter table public.pf_partner_applications enable row level security;
revoke all on public.pf_partner_applications from public,anon,authenticated;
grant select,update(status) on public.pf_partner_applications to authenticated;
create function public.pf_staff_verified() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=(select auth.uid()) and u.email_confirmed_at is not null
 and encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')='67a2e07bccdd9d770b028fd783fd0dc4d6efcc1dcea538fffeed54867b1c0f2d'
 and exists(select from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method'='otp' and (a->>'timestamp')::bigint>extract(epoch from now())-900))
$$;
revoke all on function public.pf_staff_verified() from public,anon;
grant execute on function public.pf_staff_verified() to authenticated;
create policy pf_partner_admin_read on public.pf_partner_applications for select to authenticated using ((select public.pf_staff_verified()));
create policy pf_partner_admin_review on public.pf_partner_applications for update to authenticated using ((select public.pf_staff_verified())) with check ((select public.pf_staff_verified()));
create function public.pf_apply_partner(applicant text,place text,contact text,agreed boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into public.pf_partner_applications(name,city,email,consent) values(trim(applicant),trim(place),lower(trim(contact)),agreed) on conflict(email) do nothing;
 return true;
end $$;
revoke all on function public.pf_apply_partner(text,text,text,boolean) from public;
grant execute on function public.pf_apply_partner(text,text,text,boolean) to anon,authenticated;
