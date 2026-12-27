-- Pinal-specific supplemental learning. No changes to pathway or visitor records.
begin;
create table public.pinal_workshop_assignments (
 id uuid primary key default gen_random_uuid(),
 journey_id uuid not null references public.pinal_boost_journeys(id) on delete cascade,
 workshop text not null check (workshop in ('resume','interviews')),
 assigned_by text not null,
 assigned_at timestamptz not null default now(),
 due_date date,
 section_mask integer not null default 0 check (section_mask between 0 and 255),
 started_at timestamptz,
 last_activity_at timestamptz,
 completed_at timestamptz,
 active_seconds integer not null default 0 check(active_seconds>=0),
 last_pulse_at timestamptz,
 cancelled_at timestamptz,
 unique(journey_id,workshop),
 check(section_mask <= case workshop when 'resume' then 127 else 255 end),
 check(completed_at is null or section_mask=case workshop when 'resume' then 127 else 255 end)
);
alter table public.pinal_workshop_assignments enable row level security;
revoke all on public.pinal_workshop_assignments from public, anon, authenticated;
grant select,insert,update,delete on public.pinal_workshop_assignments to service_role;

create function public.pinal_workshop_assign(p_journey uuid,p_slugs text[],p_due date,p_actor text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if cardinality(p_slugs) not between 1 and 2 or exists(select 1 from unnest(p_slugs) v where v not in ('resume','interviews')) or nullif(trim(p_actor),'') is null then raise exception 'Invalid assignment'; end if;
 insert into public.pinal_workshop_assignments(journey_id,workshop,due_date,assigned_by)
 select p_journey,v,p_due,p_actor from (select distinct unnest(p_slugs) v) s
 on conflict(journey_id,workshop) do update set due_date=excluded.due_date,
 assigned_by=case when pinal_workshop_assignments.cancelled_at is not null then excluded.assigned_by else pinal_workshop_assignments.assigned_by end,
 assigned_at=case when pinal_workshop_assignments.cancelled_at is not null then now() else pinal_workshop_assignments.assigned_at end,
 cancelled_at=null;
end;$$;
revoke all on function public.pinal_workshop_assign(uuid,text[],date,text) from public,anon,authenticated;
grant execute on function public.pinal_workshop_assign(uuid,text[],date,text) to service_role;

create function public.pinal_workshop_progress(p_assignment uuid,p_user uuid,p_email text,p_mask integer,p_complete boolean,p_pulse boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.pinal_workshop_assignments%rowtype; v_total integer; stamp timestamptz := clock_timestamp();
begin
 select w.* into a from public.pinal_workshop_assignments w join public.pinal_boost_journeys j on j.id=w.journey_id
 where w.id=p_assignment and j.user_id=p_user and lower(j.participant_email)=lower(p_email) and w.cancelled_at is null for update of w;
 if not found then return null; end if;
 v_total:=case a.workshop when 'resume' then 127 else 255 end;
 if p_mask is null or p_mask<0 or p_mask>v_total then raise exception 'Invalid progress'; end if;
 update public.pinal_workshop_assignments
 set section_mask=section_mask | p_mask,
 started_at=coalesce(started_at,stamp),last_activity_at=stamp,
 completed_at=case when p_complete and (section_mask | p_mask)=v_total then coalesce(completed_at,stamp) else completed_at end,
 active_seconds=active_seconds+case when p_pulse and (last_pulse_at is null or last_pulse_at<=stamp-interval '15 seconds') then 15 else 0 end,
 last_pulse_at=case when p_pulse and (last_pulse_at is null or last_pulse_at<=stamp-interval '15 seconds') then stamp else last_pulse_at end
 where id=a.id returning * into a;
 return jsonb_build_object('id',a.id,'workshop',a.workshop,'section_mask',a.section_mask,'started_at',a.started_at,'last_activity_at',a.last_activity_at,'completed_at',a.completed_at,'active_seconds',a.active_seconds,'due_date',a.due_date,'assigned_at',a.assigned_at);
end;$$;
revoke all on function public.pinal_workshop_progress(uuid,uuid,text,integer,boolean,boolean) from public,anon,authenticated;
grant execute on function public.pinal_workshop_progress(uuid,uuid,text,integer,boolean,boolean) to service_role;
commit;
