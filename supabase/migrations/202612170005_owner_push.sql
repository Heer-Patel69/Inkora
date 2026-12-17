create table public.pf_owner_push(
 shop_id uuid not null references public.pf_shops(id) on delete cascade,
 device text not null check(device ~ '^[0-9a-f]{64}$'),
 sealed text not null check(length(sealed) between 60 and 5000),
 primary key(shop_id,device)
);
alter table public.pf_owner_push enable row level security;
revoke all on public.pf_owner_push from public,anon,authenticated;
grant select,insert,update,delete on public.pf_owner_push to authenticated;
create policy owner_push on public.pf_owner_push for all to authenticated
using (exists(select from public.pf_shops s where s.id=shop_id and s.owner_id=(select auth.uid())))
with check (exists(select from public.pf_shops s where s.id=shop_id and s.owner_id=(select auth.uid())));
