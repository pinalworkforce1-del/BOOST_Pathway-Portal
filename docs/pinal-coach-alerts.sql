
create schema if not exists pinal_alert_private;
revoke all on schema pinal_alert_private from public,anon,authenticated;
create table public.boost_pinal_coach_alert_queue (
 id uuid primary key default gen_random_uuid(), journey_id uuid not null, event_key text not null, title text not null,
 recipient_email text not null, notification_type text not null, created_at timestamptz not null default now(),
 status text not null default 'queued' check(status in ('queued','reserved','sent','failed','unknown','disabled')),
 processed_at timestamptz, provider_id text, unique(journey_id,event_key)
);
alter table public.boost_pinal_coach_alert_queue enable row level security;
revoke all on public.boost_pinal_coach_alert_queue from public,anon,authenticated;
grant select,insert,update on public.boost_pinal_coach_alert_queue to service_role;
create table public.boost_pinal_alert_config (id boolean primary key check(id), token_hash text not null, rollout_at timestamptz not null default now());
alter table public.boost_pinal_alert_config enable row level security;
revoke all on public.boost_pinal_alert_config from public,anon,authenticated;
grant select on public.boost_pinal_alert_config to service_role;
do $$
declare tok text := encode(extensions.gen_random_bytes(32),'hex');
begin
 perform vault.create_secret(tok,'pinal_coach_alert_scheduler_v1','Pinal-only coach alert scheduler');
 insert into public.boost_pinal_alert_config(id,token_hash) values(true,encode(extensions.digest(tok,'sha256'),'hex'));
end $$;

create table pinal_alert_private.seen (journey_id uuid not null,event_key text not null,primary key(journey_id,event_key));
revoke all on pinal_alert_private.seen from public,anon,authenticated,service_role;
create function pinal_alert_private.steps() returns table(k text,t text)
language sql immutable set search_path='' as $$
 values ('module1','Discover'),('rapid-discover','Rapid Discover'),('module2','Module 2 — Validate'),('module3','Module 3 — Career Mobility'),('module4','Module 4 — Decide'),('module5','Skill Investment'),('coachAppointmentPrep','Coach Appointment Prep'),('skillmobility','Skill Mobility'),('jobsearch','48-Hour Job Search Strategy'),('financial','Financial Habits'),('ai','AI & You'),('industry-cdl','CDL Industry Skills'),('industry-healthcare','Healthcare Industry Skills'),('industry-it','IT Industry Skills'),('industry-manufacturing','Manufacturing Industry Skills'),('industry-trades','Skilled Trades Industry Skills')
$$;
revoke all on function pinal_alert_private.steps() from public,anon,authenticated;
create function pinal_alert_private.done(d jsonb,k text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(d#>>array['progress',k]='complete',false) or (k='ai' and coalesce(d#>>'{progress,careerAi}'='complete',false))
$$;
revoke all on function pinal_alert_private.done(jsonb,text) from public,anon,authenticated;
create function pinal_alert_private.enqueue(jid uuid,ek text,ttl text,nt text) returns void
language plpgsql security definer set search_path='' as $$
declare coach text; seen_id uuid;
begin
 if not exists(select 1 from public.pinal_boost_journeys where id=jid and region='Pinal County') then return; end if;
 insert into pinal_alert_private.seen values(jid,ek) on conflict do nothing returning journey_id into seen_id;
 if seen_id is null then return; end if;
 select lower(s.email) into coach from public.boost_participant_assignments a join public.boost_staff_access s on lower(s.email)=lower(a.primary_staff_email)
 where a.journey_id=jid and a.area='pinal' and s.active and s.can_pinal and s.email_notifications limit 1;
 if coach is null then return; end if;
 insert into public.boost_pinal_coach_alert_queue(journey_id,event_key,title,recipient_email,notification_type)
 values(jid,ek,ttl,coach,nt) on conflict(journey_id,event_key) do nothing;
end $$;
revoke all on function pinal_alert_private.enqueue(uuid,text,text,text) from public,anon,authenticated;
create function pinal_alert_private.capture_journey() returns trigger language plpgsql security definer set search_path='' as $$
declare b jsonb; a jsonb; step text; ttl text;
begin
 if new.region is distinct from 'Pinal County' then return new; end if;
 b:=case when tg_op='INSERT' then '{}'::jsonb else coalesce(old.journey_data,'{}'::jsonb) end;
 a:=coalesce(new.journey_data,'{}'::jsonb);
 for step,ttl in select * from pinal_alert_private.steps() loop
 if pinal_alert_private.done(a,step) and not pinal_alert_private.done(b,step) then
 perform pinal_alert_private.enqueue(new.id,step||'_complete',ttl||' completed','module_completed');
 end if; end loop;
 return new;
end $$;
revoke all on function pinal_alert_private.capture_journey() from public,anon,authenticated;
create function pinal_alert_private.capture_module() returns trigger language plpgsql security definer set search_path='' as $$
declare jid uuid; ttl text;
begin
 if new.region is distinct from 'Pinal County' or new.status not in ('completed','complete') then return new; end if;
 if tg_op='UPDATE' then if old.status in ('completed','complete') then return new; end if; end if;
 select t into ttl from pinal_alert_private.steps() where k=new.module_id;
 if ttl is null then return new; end if;
 select j.id into jid from public.pinal_boost_journeys j where j.user_id=new.user_id and j.region='Pinal County' and (select count(*) from public.pinal_boost_journeys x where x.user_id=new.user_id and x.region='Pinal County')=1;
 if jid is null then return new; end if;
 if new.completed_at is null or new.completed_at < (select rollout_at from public.boost_pinal_alert_config where id) then
 insert into pinal_alert_private.seen values(jid,new.module_id||'_complete') on conflict do nothing;
 else perform pinal_alert_private.enqueue(jid,new.module_id||'_complete',ttl||' completed','module_completed'); end if;
 return new;
end $$;
revoke all on function pinal_alert_private.capture_module() from public,anon,authenticated;
create function pinal_alert_private.capture_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.area='pinal' and new.event_type='boost_completed' then
 perform pinal_alert_private.enqueue(new.journey_id,'boost_complete','BOOST pathway completed','boost_completed');
 end if; return new;
end $$;
revoke all on function pinal_alert_private.capture_event() from public,anon,authenticated;
create function pinal_alert_private.r2w_stage(p jsonb,st text) returns boolean language sql immutable set search_path='' as $$
 select case st
 when 'basecamp' then not exists(select 1 from generate_series(1,12) i where coalesce(p#>>array['sceneSelections',i::text],'') !~ '^[A-D]$')
 when 'resume' then p#>'{resumeBuilder,complete}'='true'::jsonb and not exists(select 1 from generate_series(21,25) i where coalesce(p#>>array['sceneSelections',i::text],'') !~ '^[A-D]$')
 when 'interview' then p#>'{jacquelineInterview,verifiedComplete}'='true'::jsonb and not exists(select 1 from generate_series(31,35) i where coalesce(p#>>array['sceneSelections',i::text],'') !~ '^[A-D]$')
 else false end
$$;
revoke all on function pinal_alert_private.r2w_stage(jsonb,text) from public,anon,authenticated;
create function pinal_alert_private.capture_r2w() returns trigger language plpgsql security definer set search_path='' as $$
declare jid uuid; b jsonb; a jsonb; st text; ttl text;
begin
 select j.id into jid from public.pinal_boost_journeys j where j.user_id=new.participant_id and j.region='Pinal County' and (select count(*) from public.pinal_boost_journeys x where x.user_id=new.participant_id and x.region='Pinal County')=1;
 if jid is null then return new; end if;
 b:=case when tg_op='INSERT' then '{}'::jsonb else coalesce(old.progress_json,'{}'::jsonb) end;
 a:=coalesce(new.progress_json,'{}'::jsonb);
 for st,ttl in select * from (values ('basecamp','Soft Skills Synergy'),('resume','Résumé Studio'),('interview','Jacqueline Interview')) v(k,t) loop
 if coalesce(pinal_alert_private.r2w_stage(a,st),false) and not coalesce(pinal_alert_private.r2w_stage(b,st),false) then
 perform pinal_alert_private.enqueue(jid,'r2w_'||st||'_complete',ttl||' completed','module_completed');
 end if;
 end loop;
 if pinal_alert_private.r2w_stage(a,'basecamp') and pinal_alert_private.r2w_stage(a,'resume') and pinal_alert_private.r2w_stage(a,'interview') and not coalesce(pinal_alert_private.r2w_stage(b,'basecamp') and pinal_alert_private.r2w_stage(b,'resume') and pinal_alert_private.r2w_stage(b,'interview'),false) then
 perform pinal_alert_private.enqueue(jid,'r2w_requirements_complete','Ready 2 Work activities completed','module_completed');
 end if;
 return new;
end $$;
revoke all on function pinal_alert_private.capture_r2w() from public,anon,authenticated;

create function public.claim_pinal_coach_alerts(p_token text) returns setof public.boost_pinal_coach_alert_queue language plpgsql security invoker set search_path='' as $$
declare capacity integer;
begin
 if not exists(select 1 from public.boost_pinal_alert_config where id and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) then raise exception 'Forbidden' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext('pinal_coach_alerts'));
 select greatest(0,least(3,10-count(*)::integer)) into capacity from public.boost_pinal_coach_alert_queue where status in ('reserved','sent','failed','unknown') and processed_at>now()-interval '24 hours';
 update public.boost_pinal_coach_alert_queue set status='disabled',processed_at=now() where status='queued' and created_at<now()-interval '24 hours';
 return query update public.boost_pinal_coach_alert_queue q set status='reserved',processed_at=now()
 where q.id in (select x.id from public.boost_pinal_coach_alert_queue x where x.status='queued' order by x.created_at limit capacity for update skip locked) returning q.*;
end $$;
revoke all on function public.claim_pinal_coach_alerts(text) from public,anon,authenticated;
grant execute on function public.claim_pinal_coach_alerts(text) to service_role;

-- Snapshot historical completions without producing any emails.
lock table public.pinal_boost_journeys, public.boost_module_progress, public.boost_ready2work_progress, public.boost_activity_events in share row exclusive mode;
insert into pinal_alert_private.seen select j.id,s.k||'_complete' from public.pinal_boost_journeys j cross join pinal_alert_private.steps() s where j.region='Pinal County' and pinal_alert_private.done(j.journey_data,s.k) on conflict do nothing;
insert into pinal_alert_private.seen select j.id,m.module_id||'_complete' from public.pinal_boost_journeys j join public.boost_module_progress m on m.user_id=j.user_id and m.region='Pinal County' join pinal_alert_private.steps() s on s.k=m.module_id where j.region='Pinal County' and m.status in ('completed','complete') on conflict do nothing;
insert into pinal_alert_private.seen select j.id,e.event_key from public.pinal_boost_journeys j join public.boost_activity_events e on e.journey_id=j.id and e.area='pinal' where e.event_type in ('module_completed','boost_completed') on conflict do nothing;
insert into pinal_alert_private.seen select j.id,'boost_complete' from public.pinal_boost_journeys j where j.boost_completed_at is not null and j.region='Pinal County' on conflict do nothing;
insert into pinal_alert_private.seen select j.id,'r2w_'||s.st||'_complete' from public.pinal_boost_journeys j join public.boost_ready2work_progress r on r.participant_id=j.user_id cross join (values ('basecamp'),('resume'),('interview')) s(st) where j.region='Pinal County' and pinal_alert_private.r2w_stage(r.progress_json,s.st) on conflict do nothing;
insert into pinal_alert_private.seen select j.id,'r2w_requirements_complete' from public.pinal_boost_journeys j join public.boost_ready2work_progress r on r.participant_id=j.user_id where j.region='Pinal County' and pinal_alert_private.r2w_stage(r.progress_json,'basecamp') and pinal_alert_private.r2w_stage(r.progress_json,'resume') and pinal_alert_private.r2w_stage(r.progress_json,'interview') on conflict do nothing;
create trigger zz_pinal_coach_alert_journey after insert or update of journey_data on public.pinal_boost_journeys for each row execute function pinal_alert_private.capture_journey();
create trigger zz_pinal_coach_alert_module after insert or update of status on public.boost_module_progress for each row execute function pinal_alert_private.capture_module();
create trigger zz_pinal_coach_alert_event after insert on public.boost_activity_events for each row execute function pinal_alert_private.capture_event();
create trigger zz_pinal_coach_alert_r2w after insert or update of progress_json on public.boost_ready2work_progress for each row execute function pinal_alert_private.capture_r2w();
notify pgrst,'reload schema';
