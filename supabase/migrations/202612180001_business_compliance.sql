-- Public intake, private staff review, and append-only compliance drafts.
create table public.pf_contact_requests (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 name text not null check(char_length(name) between 2 and 80),
 email text not null check(char_length(email) between 5 and 120),
 category text not null check(category in ('Merchant onboarding','Supplier','Distribution','Payment and refund','Technical support','Grievance','Data deletion','General')),
 message text not null check(char_length(message) between 10 and 1500),
 consent_version text not null default 'contact-2026-12-18',
 status text not null default 'New' check(status in ('New','In review','Closed'))
);
alter table public.pf_contact_requests enable row level security;
revoke all on public.pf_contact_requests from public, anon, authenticated;
grant select on public.pf_contact_requests to authenticated;
create policy staff_contact_read on public.pf_contact_requests for select to authenticated using ((select public.pf_staff_verified()));
create index pf_contact_rate on public.pf_contact_requests(email,created_at desc);
create index pf_contact_created on public.pf_contact_requests(created_at desc);
create function public.pf_submit_contact(person text, address text, topic text, detail text, consent boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if consent is distinct from true or person is null or address is null or topic is null or detail is null or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid enquiry'; end if;
 perform pg_advisory_xact_lock(68329431);
 if (select count(*) from public.pf_contact_requests where created_at > now()-interval '1 hour') >= 120 or
 (select count(*) from public.pf_contact_requests where email=lower(trim(address)) and created_at > now()-interval '1 hour') >= 3 then return false; end if;
 insert into public.pf_contact_requests(name,email,category,message) values(trim(person),lower(trim(address)),topic,trim(detail));
 return true;
end $$;
revoke all on function public.pf_submit_contact(text,text,text,text,boolean) from public;
grant execute on function public.pf_submit_contact(text,text,text,text,boolean) to anon,authenticated;
create table public.pf_compliance_history (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 actor uuid not null,
 kind text not null check(kind in ('Draft','Request status')),
 subject text not null check(char_length(subject) between 1 and 160),
 body text not null check(char_length(body) between 1 and 8000),
 proposed_effective_date date
);
alter table public.pf_compliance_history enable row level security;
revoke all on public.pf_compliance_history from public,anon,authenticated;
grant select on public.pf_compliance_history to authenticated;
create policy staff_history_read on public.pf_compliance_history for select to authenticated using ((select public.pf_staff_verified()));
create function public.pf_compliance_draft(subject_name text, content text, effective date default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.pf_staff_verified() then raise exception 'Forbidden' using errcode='42501'; end if;
 insert into public.pf_compliance_history(actor,kind,subject,body,proposed_effective_date) values(auth.uid(),'Draft',subject_name,content,effective);
 return true;
end $$;
create function public.pf_review_contact(request_id uuid,next_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.pf_staff_verified() then raise exception 'Forbidden' using errcode='42501'; end if;
 update public.pf_contact_requests set status=next_status where id=request_id;
 if not found then return false; end if;
 insert into public.pf_compliance_history(actor,kind,subject,body) values(auth.uid(),'Request status',request_id::text,next_status);
 return true;
end $$;
revoke all on function public.pf_compliance_draft(text,text,date),public.pf_review_contact(uuid,text) from public,anon;
grant execute on function public.pf_compliance_draft(text,text,date),public.pf_review_contact(uuid,text) to authenticated;
