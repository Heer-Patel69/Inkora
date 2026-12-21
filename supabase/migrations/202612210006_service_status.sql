-- Status is advisory only. Never grant a lease or change routing based on it.
alter table printflix.dispatch_devices add column service_seen timestamptz,
 add column summary_seen timestamptz, add column reported_status text;
create function public.pf_service_status(sid uuid,pc text,proof text,readings jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if length(proof) is distinct from 64 or not exists(
  select from printflix.relay_trust where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')
 ) then raise exception 'Unauthorized' using errcode='42501';end if;
 if readings is not null and (jsonb_typeof(readings)<>'object' or octet_length(readings::text)>4096) then
  raise exception 'Invalid report';
 end if;
 -- A null report is a service heartbeat. Missing IPP identities never
 -- replace or enroll a printer. Only retain bounded, normalized labels.
 update printflix.dispatch_devices d
 set service_seen=case when readings is null then now() else d.service_seen end,
 summary_seen=case when readings is not null then now() else d.summary_seen end,
 reported_status=case when readings is null then d.reported_status
   when readings->>d.printer in ('Idle','Busy','Paper out','Paper jam','Cover open','Toner empty','Low toner','Offline','Error','Unknown','Reading IPP','IPP unavailable','Incomplete IPP','Queue unknown','IPP stale','Check printer','Identity unknown','A4 not reported') then readings->>d.printer
   else 'No matching IPP reading' end
 where d.shop_id=sid and d.device=pc and d.enabled
 and d.secret_hash=encode(sha256(convert_to(proof,'UTF8')),'hex')
 and coalesce(case when readings is null then d.service_seen else d.summary_seen end,'-infinity'::timestamptz)<now()-interval '20 seconds';
end $$;
revoke all on function public.pf_service_status(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pf_service_status(uuid,text,text,jsonb) to anon;
create or replace function public.pf_printer_enrollment(p_device text default null,p_printer text default null,p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select id into sid from public.pf_shops where owner_id=auth.uid();
 if sid is null then raise exception 'Owner required' using errcode='42501';end if;
 if p_enabled is not null then
  if p_enabled and (printflix.suspended(sid) or not exists(select from printflix.operation_controls where scope=sid::text and feature='dispatch' and enabled)) then
   raise exception 'Shop rollout required';
  end if;
  update printflix.dispatch_devices a set enabled=p_enabled
   where a.shop_id=sid and a.device=p_device and a.printer=p_printer;
  if not found then raise exception 'Device unavailable';end if;
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('device',device,'printer',printer,'enabled',enabled,'lastPoll',last_idle_poll,'serviceSeen',service_seen,'summarySeen',summary_seen,'reportedStatus',reported_status,'duplex',can_duplex,'colour',can_colour) order by device,printer),'[]'::jsonb)
  from printflix.dispatch_devices where shop_id=sid);
end $$;
