begin;
-- Daily, low-cardinality counters only. Never accept a URL or browser identifier.
create table printflix.page_counts(
 day date not null, category text not null check(category in ('Shop','City','Home','Pricing','For shops','Other public')),
 requests bigint not null check(requests>0), primary key(day,category)
);
alter table printflix.page_counts enable row level security;
revoke all on printflix.page_counts from public,anon,authenticated;
create function public.pf_page_count(proof text,category text) returns void
language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
begin
 perform printflix.check_relay(proof);
 insert into printflix.page_counts as c values(current_date,category,1)
 on conflict on constraint page_counts_pkey do update set requests=c.requests+1;
 delete from printflix.page_counts where day<current_date-91;
end $$;
revoke all on function public.pf_page_count(text,text) from public,anon,authenticated;
grant execute on function public.pf_page_count(text,text) to anon;
create table printflix.case_notes(
 id bigint generated always as identity primary key,
 ticket uuid not null references printflix.cases,author uuid not null references printflix.team,
 priority text not null check(priority in ('Normal','High','Urgent')),
 due date,note text not null check(length(trim(note)) between 3 and 400),
 at timestamptz not null default now()
);
alter table printflix.case_notes enable row level security;
revoke all on printflix.case_notes from public,anon,authenticated;
create index pf_c_notes on printflix.case_notes(ticket,id desc);
create index pf_c_inbox on printflix.cases((answer is null) desc,updated desc,id);
create index pf_c_apps_time on public.pf_partner_applications(created_at desc,id);
create index pf_c_log_subject on printflix.activity(subject,at desc);
create index pf_c_orders_time on printflix.orders(created_at desc,id);
create index pf_c_cash_time on printflix.counter_requests(cash_received_at) where cash_received_at is not null;
create index pf_c_walk_time on printflix.walkin_book(created_at,shop_id);
create index pf_c_activity_time on printflix.activity(at desc,id);
create index pf_c_ledger_time on printflix.trade_ledger(created desc,id);
create index pf_c_exports on printflix.activity(actor,at) where action='report.export';

-- No tokens, file identifiers, document names, pickup codes or raw quote objects.
create view printflix.c_orders as
select o.id,o.shop_id,s.name shop,c.public_no::text code,o.channel,o.created_at,
 case when o.state in ('COUNTER_PENDING','COUNTER_ACCEPTED') and c.cash_received_at is null
  and c.expires_at<=now() and coalesce(f.phase,'') not in ('submitting','review') then 'EXPIRED'
 else replace(o.state,'COUNTER_','') end status,
 f.phase,f.confirmed,(o.quote->>'totalPages')::int requested,
 (o.quote->>'monoSides')::int mono,(o.quote->>'colourSides')::int colour,
 (o.quote->>'duplex')::boolean duplex,(o.quote->>'copies')::int copies,
 (o.quote->>'totalPaise')::bigint quoted,c.cash_received_at paid_at,c.updated_at,
 o.quote?'documents' uploaded,device.queue_name,device.service_seen,device.summary_seen,device.reported_status,
 case when f.phase='printed' then case when exists(select from printflix.counter_events where order_id=o.id and event='ready' and actor is not null)
  then 'Shop confirmation' else 'Recorded completion' end end completion
from printflix.orders o join printflix.counter_requests c on c.order_id=o.id
join public.pf_shops s on s.id=o.shop_id left join printflix.counter_files f on f.order_id=o.id
left join lateral (select d.queue_name,d.service_seen,d.summary_seen,d.reported_status from printflix.dispatch_devices d where d.shop_id=o.shop_id and f.device=d.device||':'||d.printer order by d.summary_seen desc nulls last limit 1) device on f.device is not null;

create view printflix.c_devices as
select shop_id,device,printer,queue_name,enabled,reported_status,service_seen,summary_seen,
 coalesce(service_seen>now()-interval '90 seconds',false) fresh,
 coalesce(enabled and service_seen>now()-interval '90 seconds' and summary_seen>now()-interval '90 seconds'
 and reported_status in ('Idle','Busy'),false) online,allow_mono,allow_colour,allow_duplex
from printflix.dispatch_devices;

create view printflix.c_directory as
select s.id,s.name,s.created_at,s.address,s.pin,s.listed,s.published,s.paused,
 coalesce(v.decision,'Pending') review,k.status kyc,k.payout_enabled,
 r.source,replace(r.code,'-','') referral,w.plan wholesale_plan,w.valid_until,
 u.email owner_email,u.email_confirmed_at verified_at,
 coalesce(d.online,0) online,printflix.counter_available(s.id) and exists(select from printflix.routes(s.id)) accepting
from public.pf_shops s
left join auth.users u on u.id=s.owner_id
left join printflix.shop_review v on v.shop=s.id left join printflix.kyc k on k.shop_id=s.id
left join printflix.shop_referrals r on r.shop=s.id left join printflix.wholesale_memberships w on w.shop=s.id
left join (select shop_id,count(distinct printer) filter(where online) online from printflix.c_devices group by shop_id)d on d.shop_id=s.id;
revoke all on printflix.c_orders,printflix.c_directory,printflix.c_devices from public,anon,authenticated;

create function public.pf_insights(proof text,b jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare
 m printflix.team:=printflix.member(proof);
 tab text:=b->>'tab'; lo date:=coalesce((b->>'from')::date,current_date-6);
 hi date:=coalesce((b->>'to')::date,current_date)+1;
 prior date:=lo-(hi-lo); sid uuid:=nullif(b->>'shop','')::uuid;
 query_text text:=lower(trim(coalesce(b->>'q','')));
 st text:=nullif(b->>'status',''); ch text:=nullif(b->>'channel','');
 start_row int:=coalesce((b->>'offset')::int,0);
 exporting boolean:=coalesce((b->>'export')::boolean,false);
 purpose text:=trim(b->>'reason'); chosen jsonb:=b->'ids'; cap int:=25;
 result jsonb; target uuid:=nullif(b->>'id','')::uuid;
begin
 if chosen is not null then
  if not exporting or jsonb_typeof(chosen)<>'array' then raise exception 'Invalid selection';end if;
  if jsonb_array_length(chosen) not between 1 and 1000 then raise exception 'Invalid selection';end if;
 end if;
 if tab='shell' then
  if not m.founder then return jsonb_build_object('id',m.id,'name',m.name,'roles',m.roles,'rights',m.rights,'founder',false);end if;
  if public.pf_staff_verified() is not true then raise insufficient_privilege; end if;
  return jsonb_build_object('id',m.id,'name',m.name,'founder',true,'rights',m.rights,'roles',m.roles,
   'team',(select jsonb_agg(to_jsonb(t)-'uid' order by t.created) from printflix.team t),
   'templates',(select jsonb_agg(t order by label) from printflix.role_templates t),
   'operations',jsonb_build_object(
    'shops',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'partner',replace(r.code,'-','')) order by s.name),'[]') from public.pf_shops s left join printflix.shop_referrals r on r.shop=s.id),
    'flags',(select jsonb_agg(c order by feature) from printflix.operation_controls c where scope='global'),
    'products',(select coalesce(jsonb_agg(to_jsonb(i)-'changed_by' order by title),'[]') from printflix.catalog_items i)));
 end if;
 if start_row not between 0 and 100000 or length(query_text)>100 then raise exception 'Invalid page';end if;
 if tab in ('support','triage') then
  if not printflix.allowed(m,'support.view') or exporting then raise insufficient_privilege;end if;
  if tab='triage' then
   if not printflix.allowed(m,'support.edit') then raise insufficient_privilege;end if;
   perform 1 from printflix.cases where id=target and answer is null and (m.founder or assigned=m.id) for update;
   if not found then raise insufficient_privilege;end if;
   insert into printflix.case_notes(ticket,author,priority,due,note) values(target,m.id,b->>'priority',nullif(b->>'due','')::date,b->>'note');
   insert into printflix.activity(actor,action,subject,details) values(m.uid,'support.triage',target::text,jsonb_build_object('status',b->>'priority'));
   return '{"saved":true}';
  end if;
  return (with page as (
   select c.id,c.created,c.updated,c.topic,c.message,c.answer,c.assigned,coalesce(s.name,a.name) as "from",
    t.name assignee,case when c.answer is null then 'Open' else 'Answered' end status,count(*) over() n
   from printflix.cases c left join public.pf_shops s on s.id=c.shop left join public.pf_partner_applications a on a.id=c.application left join printflix.team t on t.id=c.assigned
   where (m.founder or c.assigned=m.id) and strpos(lower(concat_ws(' ',c.id,c.topic,t.name,s.name,a.name,case when c.answer is null then 'Open' else 'Answered' end)),query_text)>0
   order by (c.answer is null) desc,c.updated desc,c.id limit 25 offset start_row
  ), notes as (
   select ticket,jsonb_agg(jsonb_build_object('priority',priority,'due',due,'note',note,'at',at,'author',t.name) order by x.id desc) items
   from printflix.case_notes x join printflix.team t on t.id=x.author where ticket in (select id from page) group by ticket
  )
  select jsonb_build_object('asOf',now(),'rows',coalesce(jsonb_agg(to_jsonb(p)-'n'||jsonb_build_object('notes',items,'priority',items->0->>'priority','due',items->0->>'due')
  order by (answer is null) desc,updated desc,p.id),'[]'),'count',coalesce(max(n),0)) from page p left join notes on notes.ticket=p.id);
 end if;
 if tab='leads' then
  if not printflix.allowed(m,'leads.view') or exporting then raise insufficient_privilege;end if;
  return (with page as (
   select l.*,count(*) over() n from printflix.leads l where (m.founder or assigned=m.id)
   and strpos(lower(concat_ws(' ',l.shop,l.phone,l.city,l.person,l.status,l.source)),query_text)>0
   order by follow_up nulls last,id limit 25 offset start_row
  ) select jsonb_build_object('asOf',now(),'rows',coalesce(jsonb_agg(to_jsonb(page)-'n' order by follow_up nulls last,id),'[]'),'count',coalesce(max(n),0)) from page);
 end if;
 if not m.founder or public.pf_staff_verified() is not true then raise insufficient_privilege; end if;
 if tab='shop_note' then
  if coalesce(length(trim(b->>'note')),0) not between 3 and 400 or not exists(select from public.pf_shops where id=target)
   then raise exception 'Invalid shop note';end if;
  insert into printflix.activity(actor,action,subject,details) values(m.uid,'shop.note',target::text,jsonb_build_object('note',trim(b->>'note')));
  return '{"saved":true}';
 end if;
 if tab='setting' then
  if b->>'feature' is null or b->>'feature' not in ('customer_orders','pay_at_shop','publishing','registration','fraud_suspended') then raise insufficient_privilege;end if;
  if coalesce(length(purpose),0) not between 5 and 160 then raise exception 'Reason required'; end if;
  perform public.pf_team(proof,'control',b);
  insert into printflix.activity(actor,action,subject,details) values(m.uid,'setting.change',b->>'scope',
   jsonb_build_object('reason',purpose,'status',(b->>'feature')||' = '||(b->>'enabled')));
  return '{"saved":true}';
 end if;
 if hi<=lo or hi-lo>92 or hi>current_date+1 then raise exception 'Invalid range';end if;
 if exporting then
  if tab not in ('orders','directory','ledger','audit','partners') or coalesce(length(purpose),0) not between 5 and 160 or
   not exists(select from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method'='totp' and to_timestamp((a->>'timestamp')::bigint)>now()-interval '10 minutes') then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtext(m.id::text));
  if (select count(*) from printflix.activity where actor=m.uid and action='report.export' and at>now()-interval '10 minutes')>=5 then raise insufficient_privilege; end if;
  cap:=1000; start_row:=0;
 end if;
 if tab='traffic' then
  return (with daily as (
   select day,sum(requests) requests,jsonb_object_agg(category,requests) routes from printflix.page_counts
   where day>=greatest(lo,current_date-91) and day<hi group by day
  ) select jsonb_build_object('days',coalesce(jsonb_agg(d order by day),'[]'),'asOf',now()) from daily d);
 elsif tab='summary' then
  with facts as materialized (
   select o.*,created_at::date as day from printflix.c_orders o
   where created_at>=prior and created_at<hi and (sid is null or shop_id=sid)
    and (st is null or status=st) and (ch is null or channel=ch)
  ), daily as (
   select day,count(*) orders,sum(confirmed) sides,count(*) filter(where status='COLLECTED') collected,
    count(*) filter(where phase='review') uncertain,count(*) filter(where status='READY') ready,
    count(*) filter(where status in ('CANCELLED','EXPIRED')) lost,
    count(*) filter(where uploaded) uploads,
    count(*) filter(where uploaded and quoted is not null) priced,
    count(*) filter(where uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED')) accepted,
    count(*) filter(where uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED') and phase='printed') printed,
    count(*) filter(where uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED') and phase='printed' and status='COLLECTED') picked,
    sum(requested) requested,sum(mono) mono,sum(colour) colour,
    sum(quoted) filter(where status not in ('CANCELLED','EXPIRED','PENDING')) booked
   from facts group by day
  ), cash as (
   select paid_at::date as day,sum(quoted) amount from printflix.c_orders
   where paid_at>=prior and paid_at<hi and (sid is null or shop_id=sid)
    and (st is null or status=st) and (ch is null or channel=ch) group by 1
  ), walk as (
   select created_at::date as day,sum(amount_paise) filter(where method='cash') cash,
   sum(amount_paise) filter(where method='upi') upi,count(*) jobs,sum(mono+colour) sides
   from printflix.walkin_book where created_at>=prior and created_at<hi and (sid is null or shop_id=sid) group by 1
  )
  select jsonb_build_object(
   'days',(select jsonb_agg(jsonb_build_object('day',d::date,'orders',coalesce(a.orders,0),'sides',a.sides,'requested',a.requested,
    'mono',a.mono,'colour',a.colour,'collected',coalesce(a.collected,0),'ready',a.ready,'uncertain',a.uncertain,'lost',a.lost,
    'priced',a.priced,'accepted',a.accepted,
    'uploads',a.uploads,'printed',a.printed,'picked',a.picked,'booked',a.booked,'received',c.amount,
    'walkCash',w.cash,'upi',w.upi,'walks',w.jobs,'walkSides',w.sides) order by d)
    from generate_series(prior::timestamp,(hi-1)::timestamp,interval '1 day')d
    left join daily a on a.day=d::date left join cash c on c.day=d::date left join walk w on w.day=d::date),
   'top',(select jsonb_agg(t) from (select shop_id,shop,count(*) n from facts where day>=lo group by shop_id,shop order by n desc,shop_id limit 8)t),
   'cohort',(select jsonb_build_object('registered',count(*),'published',count(*) filter(where published),
    'ordered',count(*) filter(where published and exists(select from printflix.c_orders x where x.shop_id=s.id and x.created_at<hi)))
    from public.pf_shops s where s.created_at>=lo and s.created_at<hi and (sid is null or s.id=sid)),
   'active',(select count(distinct shop_id) from facts where day>=lo),
   'mix',(select jsonb_object_agg(status,n) from (select status,count(*) n from facts where day>=lo group by status)t),
   'channels',(select jsonb_object_agg(channel,n) from (select channel,count(*) n from facts where day>=lo group by channel)t),
   'shops',(select jsonb_build_object('registered',count(*),'approved',count(*) filter(where review='Approved'),'pending',count(*) filter(where review='Pending'),
    'published',count(*) filter(where published),'accepting',count(*) filter(where accepting))
    from printflix.c_directory where sid is null or id=sid),
   'devices',(select jsonb_build_object('agents',count(distinct (shop_id,device)) filter(where fresh),
    'stale',count(distinct (shop_id,device))-count(distinct (shop_id,device)) filter(where fresh),
    'online',count(distinct (shop_id,printer)) filter(where online),
    'offline',count(distinct (shop_id,printer))-count(distinct (shop_id,printer)) filter(where online))
    from printflix.c_devices where enabled and (sid is null or shop_id=sid)),
   'tickets',(select count(*) from printflix.cases where answer is null and (sid is null or shop=sid)),
   'liability',(select coalesce(sum(l.amount),0) from printflix.trade_ledger l join printflix.purchases p on p.id=l.purchase
    join printflix.earning_review e on e.purchase=p.id where l.kind='Commission' and e.state='Payable' and p.payment='Verified'
    and p.refund not in ('Requested','Approved','Refunded') and (sid is null or p.shop=sid)
    and not exists(select 1 from printflix.trade_ledger x where x.purchase=p.id and x.kind in ('Payout','Reversal'))),
   'vendors',(select count(*) from printflix.vendors where not verified),
   'postings',(select jsonb_agg(t order by day) from (
    select l.created::date as day,coalesce(sum(amount) filter(where kind='Receipt'),0) receipts,
     coalesce(sum(amount) filter(where kind='Refund'),0) refunds,
     coalesce(sum(amount) filter(where kind in ('Stock','Freight','Packing','Processing','Other')),0) costs
    from printflix.trade_ledger l join printflix.purchases p on l.purchase=p.id
    where l.created>=lo and l.created<hi and (sid is null or p.shop=sid) group by 1)t),
   'ledger',(select jsonb_object_agg(kind,n) from (select kind,sum(amount) n from printflix.trade_ledger l
     join printflix.purchases p on l.purchase=p.id where l.created>=lo and l.created<hi and (sid is null or p.shop=sid) group by kind)t)
  ) into result;
 elsif tab='partner' then
  select jsonb_build_object('partner',jsonb_build_object('id',a.id,'name',a.name,'profile',a.profile,'city',a.city,
   'email',a.email,'status',a.status,'suspended',a.suspended,'code',replace(c.code,'-',''),'enabled',c.enabled,'expires',c.expires_at,
   'registered',a.created_at,'applicationConsent',a.consent),'history',(select jsonb_agg(t) from
   (select at,action,details->>'status' status from printflix.activity where subject=a.id::text order by at desc limit 30)t))
   into result from public.pf_partner_applications a left join printflix.partner_codes c on c.application=a.id where a.id=target;
  if result is not null then insert into printflix.activity(actor,action,subject) values(m.uid,'partner.open',target::text);end if;
 elsif tab='order' then
  select jsonb_build_object('order',to_jsonb(o),'history',(select jsonb_agg(jsonb_build_object('at',created_at,'event',event) order by created_at)
   from printflix.counter_events where order_id=o.id)) into result from printflix.c_orders o where o.id=target;
 elsif tab='shop' then
  select jsonb_build_object('shop',to_jsonb(s),'devices',(select jsonb_agg(to_jsonb(d)-'device'-'printer') from printflix.c_devices d where shop_id=s.id),
   'history',(select jsonb_agg(t order by at desc) from (select a.at,a.action,mbr.name author,a.details->>'note' note,a.details->>'reason' reason
    from printflix.activity a left join printflix.team mbr on mbr.uid=a.actor where a.subject=s.id::text order by a.at desc limit 30)t),
   'switches',(select jsonb_agg(jsonb_build_object('feature',g.feature,'global',g.enabled,'override',local.enabled,
    'effective',case when g.feature='fraud_suspended' then printflix.suspended(s.id) else printflix.op_allowed(s.id,g.feature) end) order by g.feature)
     from printflix.operation_controls g left join printflix.operation_controls local on local.scope=s.id::text and local.feature=g.feature where g.scope='global'),
   'inventory',(select jsonb_agg(t) from (select sku,sum(units) balance from printflix.inventory_movements where shop_id=s.id group by sku order by sku limit 50)t),
   'products',(select products from public.pf_counter_info where shop_id=s.id),
   'activity',(select jsonb_build_object('first_order',min(created_at),'last_order',max(created_at),
    'accepted_gmv_paise',coalesce(sum(quoted) filter(where status not in ('EXPIRED','PENDING','CANCELLED')),0),
    'counter_cash_paise',coalesce(sum(quoted) filter(where paid_at is not null),0),
    'under_review',count(*) filter(where phase='review')) from printflix.c_orders where shop_id=s.id),
   'stock',(select count(*) from printflix.inventory_movements where shop_id=s.id),
   'tickets',(select count(*) from printflix.cases where shop=s.id and answer is null),
   'purchases',(select count(*) from printflix.purchases where shop=s.id))
  into result from printflix.c_directory s where id=target;
  if result is not null then insert into printflix.activity(actor,action,subject) values(m.uid,'directory.open',target::text);end if;
 else
  if tab not in ('orders','directory','ledger','audit','partners') or tab is null then raise insufficient_privilege; end if;
  with matches as (
   select id::text key,created_at ts,to_jsonb(o)||jsonb_build_object('queue_minutes',case when status in ('ACCEPTED','CASH_CONFIRMED','PENDING') then floor(extract(epoch from now()-created_at)/60) end) item from printflix.c_orders o where tab='orders'
    and created_at>=lo and created_at<hi and (sid is null or shop_id=sid) and (st is null or status=st) and (ch is null or channel=ch)
    and case coalesce(b->>'stage','')
     when '' then true when 'Uploaded' then uploaded when 'Priced' then uploaded and quoted is not null
     when 'Approved' then uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED')
     when 'Print confirmed' then uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED') and phase='printed'
     when 'Also collected' then uploaded and quoted is not null and status in ('ACCEPTED','CASH_CONFIRMED','READY','COLLECTED') and phase='printed' and status='COLLECTED'
     when 'B&W' then mono>0 when 'Colour' then colour>0 when 'Review' then phase='review'
     else phase=lower(b->>'stage') end
    and strpos(lower(concat_ws(' ',code,id,shop,status,phase,queue_name)),query_text)>0
   union all
   select id::text,created_at,to_jsonb(s)-'owner_email'||jsonb_build_object('email',case when owner_email is not null then left(owner_email,1)||'***@'||split_part(owner_email,'@',2) end)
    from printflix.c_directory s where tab='directory' and (sid is null or id=sid)
    and case coalesce(b->>'cohort','')
     when '' then true
     when 'Registered' then s.created_at>=lo and s.created_at<hi
     when 'Currently published' then s.created_at>=lo and s.created_at<hi and s.published
     when 'Also received an order' then s.created_at>=lo and s.created_at<hi and s.published and exists(select from printflix.orders o join printflix.counter_requests cr on cr.order_id=o.id where o.shop_id=s.id and o.created_at<hi)
     when 'With orders' then exists(select from printflix.c_orders o where o.shop_id=s.id and o.created_at>=lo and o.created_at<hi and (st is null or o.status=st) and (ch is null or o.channel=ch))
     else false end
    and strpos(lower(concat_ws(' ',name,id,owner_email,address,pin,referral,review)),query_text)>0
   union all
   select a.id::text,a.created_at,jsonb_build_object('id',a.id,'name',a.name,'city',a.city,'area',a.profile->>'area',
    'state',a.profile->>'state','email',left(a.email,1)||'***@'||split_part(a.email,'@',2),
    'mobile',case when length(a.profile->>'mobile')>=8 then '******'||right(a.profile->>'mobile',4) end,
    'source','Partner application','created_at',a.created_at,'application_consent',a.consent,'marketing_consent','Unknown',
    'status',case when a.suspended then 'Suspended' else a.status end,'code',replace(c.code,'-',''),
    'referrals',coalesce(rc.links,0),'published',coalesce(rc.live,0),
    'availability',case when c.code is null then 'No code' when a.suspended or not c.enabled or a.status<>'Shortlisted' then 'Disabled' when c.expires_at<=now() then 'Expired' else 'Enabled' end)
    from public.pf_partner_applications a left join printflix.partner_codes c on c.application=a.id
    left join (select code,count(*) links,count(*) filter(where s.published) live from printflix.shop_referrals r join public.pf_shops s on s.id=r.shop group by code) rc on rc.code=c.code
    where tab='partners' and strpos(lower(concat_ws(' ',a.name,a.email,a.profile->>'mobile',a.city,a.profile->>'area',a.profile->>'state',a.status,replace(c.code,'-',''))),query_text)>0
   union all
   select l.id::text,l.created,jsonb_build_object('id',l.id,'shop',s.name,'purchase',l.purchase,'kind',l.kind,'amount',l.amount,'created',l.created,'reference',l.reference)
    from printflix.trade_ledger l join printflix.purchases p on p.id=l.purchase join public.pf_shops s on s.id=p.shop
    where tab='ledger' and l.created>=lo and l.created<hi and (sid is null or p.shop=sid)
    and strpos(lower(concat_ws(' ',l.purchase,l.kind,s.name,l.reference)),query_text)>0
   union all
   select a.id::text,a.at,jsonb_build_object('id',a.id::text,'at',a.at,'action',a.action,'name',t.name,'subject',a.subject,
    'current_role',case when t.founder then 'Founder' else array_to_string(t.roles,', ') end,
    'status',a.details->>'status','reason',a.details->>'reason','rows',a.details->>'rows')
    from printflix.activity a left join printflix.team t on t.uid=a.actor
    where tab='audit' and a.at>=lo and a.at<hi and strpos(lower(concat_ws(' ',a.action,t.name,a.subject)),query_text)>0
  ), filtered as (select *,count(*) over() n from matches where chosen is null or chosen ? key order by ts desc,key limit cap offset start_row)
  select jsonb_build_object('rows',coalesce(jsonb_agg(item order by ts desc,key),'[]'::jsonb),'count',coalesce(max(n),0)) into result from filtered;
  if exporting then
   if (result->>'count')::int not between 1 and cap or (result->>'count')::int is distinct from (b->>'expected')::int then raise exception 'Refresh selection';end if;
   insert into printflix.activity(actor,action,subject,details) values(m.uid,'report.export',tab,jsonb_build_object('rows',result->'count','reason',purpose,'from',lo,'to',hi-1));
  end if;
 end if;
 if result is null then raise exception 'Unavailable';end if;
 return result||jsonb_build_object('asOf',now());
end $$;
revoke all on function public.pf_insights(text,jsonb) from public,anon;
grant execute on function public.pf_insights(text,jsonb) to authenticated;
commit;
