-- Pinal-only, server-accessed communication audit and atomic send reservation.
create table public.boost_pinal_comms_log (
  id uuid primary key,
  coach_email text not null,
  recipient_email text not null,
  intended_recipient_email text not null,
  journey_id uuid,
  template_key text not null,
  subject text not null,
  mode text not null check (mode in ('test','participant')),
  status text not null default 'reserved' check (status in ('reserved','accepted','failed','unknown')),
  provider_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.boost_pinal_comms_log enable row level security;
revoke all on public.boost_pinal_comms_log from public, anon, authenticated;
grant select, insert, update on public.boost_pinal_comms_log to service_role;
create index boost_pinal_comms_log_created_idx on public.boost_pinal_comms_log(created_at);
create index boost_pinal_comms_log_coach_idx on public.boost_pinal_comms_log(coach_email,created_at desc);

create function public.reserve_pinal_comms(
  p_id uuid,p_coach text,p_to text,p_intended text,p_journey uuid,p_template text,p_subject text,p_mode text
) returns text
language plpgsql security invoker set search_path = ''
as $$
begin
  -- Serialize reservations, including concurrent requests from different coaches.
  perform pg_catalog.pg_advisory_xact_lock(193820612, 902);
  if exists(select 1 from public.boost_pinal_comms_log where id=p_id) then return 'duplicate'; end if;
  if (select count(*) from public.boost_pinal_comms_log where created_at >= now()-interval '24 hours') >= 15 then return 'daily_limit'; end if;
  if (select count(*) from public.boost_pinal_comms_log where coach_email=p_coach and created_at >= now()-interval '24 hours') >= 5 then return 'coach_limit'; end if;
  if (select count(*) from public.boost_pinal_comms_log where created_at >= now()-interval '30 days') >= 300 then return 'monthly_limit'; end if;
  insert into public.boost_pinal_comms_log(id,coach_email,recipient_email,intended_recipient_email,journey_id,template_key,subject,mode)
    values(p_id,p_coach,p_to,p_intended,p_journey,p_template,p_subject,p_mode);
  return 'reserved';
end $$;
revoke all on function public.reserve_pinal_comms(uuid,text,text,text,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.reserve_pinal_comms(uuid,text,text,text,uuid,text,text,text) to service_role;

create table public.boost_pinal_comms_settings(singleton boolean primary key default true check(singleton),participant_send_enabled boolean not null default false,updated_at timestamptz not null default now());
alter table public.boost_pinal_comms_settings enable row level security;
revoke all on public.boost_pinal_comms_settings from public,anon,authenticated,service_role;
grant select on public.boost_pinal_comms_settings to service_role;
insert into public.boost_pinal_comms_settings values(true,false,now());
notify pgrst,'reload schema';