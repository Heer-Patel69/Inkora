begin;
create table printflix.cases(
 id uuid primary key default gen_random_uuid(),shop uuid references public.pf_shops(id),application uuid references public.pf_partner_applications(id),
 topic text not null check(topic in ('Print','Plan','Partner','Wholesale','Delivery','Payment','Return')),message text not null check(length(trim(message)) between 3 and 800),
 assigned uuid references printflix.team(id),answer text check(length(trim(answer)) between 2 and 800),
 created timestamptz not null default now(),updated timestamptz not null default now(),check(num_nonnulls(shop,application)=1)
);
create index pf_shop_cases on printflix.cases(shop,updated desc);
create index pf_partner_cases on printflix.cases(application,updated desc);
create index pf_agent_cases on printflix.cases(assigned,updated desc);
create table printflix.shop_review(
 shop uuid primary key references public.pf_shops(id),assigned uuid references printflix.team(id),
 decision text not null check(decision in ('Pending','Approved','Declined')),reason text not null check(length(trim(reason)) between 3 and 300),
 updated timestamptz not null default now()
);
create table printflix.earning_review(
 purchase uuid primary key references printflix.purchases(id),state text not null check(state in ('Eligible','Approved','Payable','Rejected')),
 reason text not null check(length(trim(reason)) between 3 and 300),updated timestamptz not null default now()
);
alter table printflix.cases enable row level security;
alter table printflix.shop_review enable row level security;
alter table printflix.earning_review enable row level security;
revoke all on printflix.cases,printflix.shop_review,printflix.earning_review from public,anon,authenticated;
create trigger pf_log after insert or update on printflix.cases for each row execute function printflix.audit();
create trigger pf_log after insert or update on printflix.shop_review for each row execute function printflix.audit();
create trigger pf_log after insert or update on printflix.earning_review for each row execute function printflix.audit();
create function public.pf_desk(proof text,portal text,op text,b jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare m printflix.team;sid uuid;aid uuid;t uuid:=nullif(b->>'id','')::uuid;assignee uuid:=nullif(b->>'assigned','')::uuid;
 prev text;target text:=b->>'state';resp jsonb:='{}';p printflix.purchases;app public.pf_partner_applications;
begin
 perform printflix.check_relay(proof);
 if portal='owner' then
  select id into sid from public.pf_shops where owner_id=auth.uid();
  if not found then raise insufficient_privilege;end if;
 elsif portal='partner' then
  select a.* into app from public.pf_partner_applications a join auth.users u on lower(u.email)=a.email where u.id=auth.uid() and u.email_confirmed_at is not null and a.consent and not a.suspended;
  if not found then raise insufficient_privilege;end if;
  aid:=app.id;
  resp:=jsonb_build_object('name',app.name,'city',app.city,'status',app.status,'profile',app.profile);
 elsif portal='hq' then
  m:=printflix.member(proof);
 else raise insufficient_privilege;end if;
 if op='view' then
  resp:=resp||jsonb_build_object('cases',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'created',c.created,'updated',c.updated,'topic',c.topic,'message',c.message,'answer',c.answer,
   'assigned',case when m.founder then c.assigned end,'from',case when portal='hq' then coalesce(s.name,a.name) end) order by c.updated desc)
   from printflix.cases c left join public.pf_shops s on s.id=c.shop left join public.pf_partner_applications a on a.id=c.application
   where c.shop=sid or c.application=aid or m.founder or c.assigned=m.id and printflix.allowed(m,'support.view')),'[]'));
  if m.founder then
   resp:=resp||jsonb_build_object('shops',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'slug',coalesce(s.handle,s.slug),'name',s.name,'address',s.address,'pin',s.pin,
   'published',s.published,'version',s.version,'owner',u.email,'joined',s.created_at,'source',r.source,'review',to_jsonb(h),
   'printers',coalesce((select jsonb_agg(jsonb_build_object('enabled',d.enabled,'status',d.reported_status,'lastSeen',d.summary_seen)) from printflix.dispatch_devices d where d.shop_id=s.id),'[]'),
   'membership',(select jsonb_build_object('plan',w.plan,'until',w.valid_until) from printflix.wholesale_memberships w where w.shop=s.id)) order by s.name)
   from public.pf_shops s join auth.users u on u.id=s.owner_id left join printflix.shop_referrals r on r.shop=s.id left join printflix.shop_review h on h.shop=s.id),'[]'));
  end if;
  if m.founder or aid is not null and app.status='Shortlisted' then
   resp:=resp||jsonb_build_object('earnings',coalesce((select jsonb_agg(jsonb_build_object('id',case when m.founder then po.id end,'shop',s.name,'date',e.created,'amount',e.amount,
    'partner',a.name,'state',case when po.payment='Refunded' then 'Reversed' when po.refund in ('Requested','Approved') then 'On hold' else coalesce(er.state,'Pending') end) order by e.created desc)
    from printflix.trade_ledger e join printflix.purchases po on po.id=e.purchase join printflix.partner_codes c on c.code=po.referral join public.pf_partner_applications a on a.id=c.application
    join public.pf_shops s on s.id=po.shop left join printflix.earning_review er on er.purchase=po.id where e.kind='Commission' and (m.founder or a.id=aid)),'[]'));
  end if;
  return resp;
 elsif op='case' and (sid is not null or aid is not null) then
  if (select count(*) from printflix.cases where (shop=sid or application=aid) and created>now()-interval '1 hour')>=10 then raise exception 'Too many requests';end if;
  insert into printflix.cases(shop,application,topic,message) values(sid,aid,b->>'topic',b->>'message');
 elsif portal='hq' and op='answer' and printflix.allowed(m,'support.edit') and printflix.allowed(m,'support.view') then
  update printflix.cases set answer=b->>'answer',updated=now() where id=t and answer is null and (m.founder or assigned=m.id) and b->>'answer' is not null;
  if not found then raise insufficient_privilege;end if;
 elsif portal<>'hq' or m.founder is not true then raise insufficient_privilege;
 elsif op='assign' then
  update printflix.cases set assigned=assignee,updated=now() where id=t and answer is null and exists(select from printflix.team x where x.id=assignee and x.state='active' and printflix.allowed(x,'support.view'));
  if not found then raise insufficient_privilege;end if;
 elsif op='review' then
  perform 1 from public.pf_shops where id=t and version=(b->>'version')::bigint for update;
  if not found or assignee is not null and not exists(select from printflix.team where id=assignee and state='active') then raise insufficient_privilege;end if;
  insert into printflix.shop_review(shop,assigned,decision,reason) values(t,assignee,b->>'decision',b->>'reason') on conflict(shop) do update set assigned=excluded.assigned,decision=excluded.decision,reason=excluded.reason,updated=now();
  if b->>'publication' in ('Publish','Unpublish') then
   if b->>'publication'='Publish' and b->>'decision'<>'Approved' then raise insufficient_privilege;end if;
   update public.pf_shops set published=b->>'publication'='Publish' where id=t;
  end if;
 elsif op='earning' then
  select * into p from printflix.purchases where id=t and payment='Verified' and state='Completed' and refund in ('None','Rejected')
  and exists(select from printflix.trade_ledger where purchase=t and kind='Commission') for update;
  if not found then raise insufficient_privilege;end if;
  select state into prev from printflix.earning_review where purchase=t;
  if target is null or coalesce(prev,'Pending')||'>'||target not in ('Pending>Eligible','Pending>Rejected','Eligible>Approved','Eligible>Rejected','Approved>Payable','Approved>Rejected') then raise insufficient_privilege;end if;
  insert into printflix.earning_review(purchase,state,reason) values(t,target,b->>'reason') on conflict(purchase) do update set state=excluded.state,reason=excluded.reason,updated=now();
  insert into printflix.activity(actor,action,subject,details) values(auth.uid(),'Commission review',t::text,jsonb_build_object('decision',target));
 else raise insufficient_privilege;end if;
 return '{"saved":true}';
end $$;
revoke all on function public.pf_desk(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_desk(text,text,text,jsonb) to authenticated;
commit;
