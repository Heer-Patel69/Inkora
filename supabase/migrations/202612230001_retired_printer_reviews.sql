-- A new pairing changes the PC binding even when the HP UUID is unchanged.
-- Only relax the cross-PC hold for retired pairings after ten minutes.
-- Review rows stay in review. They can never be claimed again.
do $fix$
declare src text:=pg_get_functiondef('public.pf_dispatch(uuid,text,text,text,text,uuid,boolean,boolean)'::regprocedure);
newsrc text;
rule text:=$rule$or (c.device<>binding and (c.review_at>now()-interval '10 minutes' or exists(
select 1 from printflix.dispatch_devices prior where prior.shop_id=sid and prior.enabled
and prior.device||':'||prior.printer=c.device))) or c.review_at is null$rule$;
begin
 if strpos(src,rule)>0 then return; end if;
 newsrc:=replace(src,'or c.device<>binding or c.review_at is null',rule);
 if newsrc=src then raise exception 'Unexpected dispatch version'; end if;
 execute newsrc;
end $fix$;
