alter table public.boost_workshop_visits drop constraint boost_workshop_visits_workshop_id_check, add constraint boost_workshop_visits_workshop_id_check check (workshop_id in ('job','career','apply','skills','money','discover','ai','resume'));
CREATE OR REPLACE FUNCTION public.boost_workshop_event(p_hash text, p_action text, p_visit uuid, p_workshop text, p_seconds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s public.boost_workshop_sessions%rowtype; v public.boost_workshop_visits%rowtype; t timestamptz:=clock_timestamp(); credited integer:=0;
begin
 select * into s from public.boost_workshop_sessions where token_hash=p_hash for update;
 if not found or s.revoked_at is not null or s.expires_at<=t then return jsonb_build_object('expired',true); end if;
 if p_action='revoke' then
  update public.boost_workshop_sessions set revoked_at=t,current_visit_id=null where id=s.id;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='open' then
  if p_visit is null or p_workshop is null or not(p_workshop=any(array['job','career','apply','skills','money','discover','ai','resume'])) then return jsonb_build_object('error','Invalid workshop'); end if;
  select * into v from public.boost_workshop_visits where id=p_visit and session_id=s.id;
  if found then return jsonb_build_object('ok',true); end if;
  if (select count(*) from public.boost_workshop_visits where session_id=s.id)>=120 then return jsonb_build_object('expired',true); end if;
  insert into public.boost_workshop_visits(id,visitor_id,session_id,workshop_id,opened_at,last_active_at)
  values(p_visit,s.visitor_id,s.id,p_workshop,t,t);
  update public.boost_workshop_sessions set current_visit_id=p_visit,last_pulse_at=t where id=s.id;
  update public.boost_workshop_visitors set last_seen_at=t where id=s.visitor_id;
  return jsonb_build_object('ok',true);
 elsif p_action='pulse' then
  if p_visit is null or p_visit is distinct from s.current_visit_id or p_seconds is null or p_seconds not between 1 and 20 then return jsonb_build_object('error','Invalid engagement update'); end if;
  credited:=least(p_seconds,20,greatest(0,floor(extract(epoch from t-s.last_pulse_at))::integer));
  if credited>0 then
   update public.boost_workshop_visits set active_seconds=least(21600,active_seconds+credited),last_active_at=t where id=p_visit and session_id=s.id;
   update public.boost_workshop_sessions set last_pulse_at=t where id=s.id;
   update public.boost_workshop_visitors set last_seen_at=t where id=s.visitor_id;
  end if;
  return jsonb_build_object('ok',true,'credited',credited);
 end if;
 return jsonb_build_object('error','Invalid action');
end;$function$;
 
revoke execute on function public.boost_workshop_event(text,text,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.boost_workshop_event(text,text,uuid,text,integer) to service_role;