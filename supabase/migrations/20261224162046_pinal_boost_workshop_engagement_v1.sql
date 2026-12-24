begin;
create table public.boost_workshop_visitors (
 id uuid primary key default gen_random_uuid(),
 area text not null default 'pinal' check(area='pinal'),
 full_name text not null check(char_length(full_name) between 1 and 100),
 email_normalized text not null check(char_length(email_normalized) between 3 and 254 and email_normalized=lower(email_normalized)),
 first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
 consent_at timestamptz not null default now(), privacy_version text not null default 'pinal-workshops-v1',
 unique(area,email_normalized)
);
create table public.boost_workshop_sessions (
 id uuid primary key default gen_random_uuid(),
 visitor_id uuid not null references public.boost_workshop_visitors(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 proof_nonce uuid not null unique, expires_at timestamptz not null,
 revoked_at timestamptz, current_visit_id uuid, last_pulse_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create table public.boost_workshop_visits (
 id uuid primary key,
 visitor_id uuid not null references public.boost_workshop_visitors(id) on delete cascade,
 session_id uuid not null references public.boost_workshop_sessions(id) on delete cascade,
 workshop_id text not null check(workshop_id in ('job','career','apply','skills','money','discover','ai')),
 opened_at timestamptz not null default now(), last_active_at timestamptz not null default now(),
 active_seconds integer not null default 0 check(active_seconds between 0 and 21600)
);
create index boost_workshop_visitors_retention_idx on public.boost_workshop_visitors(last_seen_at);
create index boost_workshop_sessions_visitor_idx on public.boost_workshop_sessions(visitor_id);
create index boost_workshop_visits_visitor_idx on public.boost_workshop_visits(visitor_id,opened_at desc);
create index boost_workshop_visits_session_idx on public.boost_workshop_visits(session_id);
create index boost_workshop_visits_opened_idx on public.boost_workshop_visits(opened_at);
alter table public.boost_workshop_visitors enable row level security;
alter table public.boost_workshop_sessions enable row level security;
alter table public.boost_workshop_visits enable row level security;
revoke all on table public.boost_workshop_visitors,public.boost_workshop_sessions,public.boost_workshop_visits from public,anon,authenticated;
grant select,insert,update,delete on table public.boost_workshop_visitors,public.boost_workshop_sessions,public.boost_workshop_visits to service_role;
comment on table public.boost_workshop_visitors is 'Opt-in Pinal public workshop contacts only. Not WIOA participants, eligibility, or TalentSync records. Emails self-reported; no identity verification.';
comment on table public.boost_workshop_visits is 'Workshop openings and conservative estimated active seconds. Not verified attendance or completion.';
create function public.boost_workshop_register(p_name text,p_email text,p_hash text,p_nonce uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_exp timestamptz:=now()+interval '6 hours';
begin
 if p_name is null or char_length(trim(p_name)) not between 1 and 100 or p_email is null or char_length(p_email) not between 3 and 254 or p_email<>lower(p_email) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid input'; end if;
 insert into public.boost_workshop_visitors(area,full_name,email_normalized)
 values('pinal',trim(p_name),p_email)
 on conflict(area,email_normalized) do update set last_seen_at=now(),consent_at=now()
 returning id into v_id;
 insert into public.boost_workshop_sessions(visitor_id,token_hash,proof_nonce,expires_at)
 values(v_id,p_hash,p_nonce,v_exp);
 return jsonb_build_object('expires_at',v_exp);
end;$$;
create function public.boost_workshop_event(p_hash text,p_action text,p_visit uuid,p_workshop text,p_seconds integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.boost_workshop_sessions%rowtype; v public.boost_workshop_visits%rowtype; t timestamptz:=clock_timestamp(); credited integer:=0;
begin
 select * into s from public.boost_workshop_sessions where token_hash=p_hash for update;
 if not found or s.revoked_at is not null or s.expires_at<=t then return jsonb_build_object('expired',true); end if;
 if p_action='revoke' then
  update public.boost_workshop_sessions set revoked_at=t,current_visit_id=null where id=s.id;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='open' then
  if p_visit is null or p_workshop is null or not(p_workshop=any(array['job','career','apply','skills','money','discover','ai'])) then return jsonb_build_object('error','Invalid workshop'); end if;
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
end;$$;
create function public.boost_workshop_board(p_days integer,p_search text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with scoped as (
  select v.* from public.boost_workshop_visits v where p_days=0 or v.opened_at>=now()-make_interval(days=>p_days)
 ), grouped as (
  select visitor_id,count(*) visits,sum(active_seconds) seconds,max(opened_at) recent from scoped group by visitor_id
 ), matching as (
  select a.id,a.full_name,a.email_normalized,a.first_seen_at,a.last_seen_at,g.visits,g.seconds,g.recent
  from grouped g join public.boost_workshop_visitors a on a.id=g.visitor_id
  where a.area='pinal' and (coalesce(p_search,'')='' or strpos(lower(a.full_name),lower(p_search))>0 or strpos(a.email_normalized,lower(p_search))>0)
 ), page as (
  select * from matching order by last_seen_at desc,id limit 25 offset greatest(0,p_offset)
 ), activity as (
  select workshop_id,count(*) visits from scoped group by workshop_id
 )
 select jsonb_build_object(
  'unique_visitors',(select count(*) from grouped),
  'workshop_visits',(select count(*) from scoped),
  'avg_active_seconds',(select coalesce(round(avg(active_seconds)),0) from scoped),
  'activity',coalesce((select jsonb_agg(to_jsonb(activity)) from activity),'[]'::jsonb),
  'visitors',coalesce((select jsonb_agg(to_jsonb(page) order by last_seen_at desc,id) from page),'[]'::jsonb),
  'matching_count',(select count(*) from matching)
 );
$$;
create function public.boost_workshop_history(p_visitor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('visitor',jsonb_build_object('id',a.id,'full_name',a.full_name,'email_normalized',a.email_normalized,'first_seen_at',a.first_seen_at,'last_seen_at',a.last_seen_at),'visits',coalesce((select jsonb_agg(to_jsonb(h) order by opened_at desc) from (select workshop_id,opened_at,active_seconds from public.boost_workshop_visits where visitor_id=a.id order by opened_at desc limit 120) h),'[]'::jsonb),'total_visits',(select count(*) from public.boost_workshop_visits where visitor_id=a.id))
 from public.boost_workshop_visitors a where a.id=p_visitor and a.area='pinal';
$$;
revoke all on function public.boost_workshop_register(text,text,text,uuid),public.boost_workshop_event(text,text,uuid,text,integer),public.boost_workshop_board(integer,text,integer),public.boost_workshop_history(uuid) from public,anon,authenticated;
grant execute on function public.boost_workshop_register(text,text,text,uuid),public.boost_workshop_event(text,text,uuid,text,integer),public.boost_workshop_board(integer,text,integer),public.boost_workshop_history(uuid) to service_role;
select cron.schedule('pinal-boost-workshop-retention-v1','25 10 * * *',$job$delete from public.boost_workshop_visitors where last_seen_at < now()-interval '180 days'$job$);
commit;