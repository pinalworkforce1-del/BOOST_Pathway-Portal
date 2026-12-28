-- Add Soft Skills 101 to the existing Pinal assignable workshop catalog.
alter table public.pinal_workshop_assignments
  drop constraint if exists pinal_workshop_assignments_workshop_check;
alter table public.pinal_workshop_assignments
  drop constraint if exists pinal_workshop_assignments_check;
alter table public.pinal_workshop_assignments
  drop constraint if exists pinal_workshop_assignments_check1;
alter table public.pinal_workshop_assignments
  add constraint pinal_workshop_assignments_workshop_check
  check (workshop in ('resume','interviews','soft-skills'));

alter table public.pinal_workshop_assignments
  drop constraint if exists pinal_workshop_assignments_section_mask_check;
alter table public.pinal_workshop_assignments
  add constraint pinal_workshop_assignments_section_mask_check
  check(section_mask <= case workshop when 'resume' then 127 when 'interviews' then 255 when 'soft-skills' then 127 end);

alter table public.pinal_workshop_assignments
  drop constraint if exists pinal_workshop_assignments_completed_at_check;
alter table public.pinal_workshop_assignments
  add constraint pinal_workshop_assignments_completed_at_check
  check(completed_at is null or section_mask=case workshop when 'resume' then 127 when 'interviews' then 255 when 'soft-skills' then 127 end);

create or replace function public.pinal_workshop_assign(p_journey uuid,p_slugs text[],p_due date,p_actor text)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  if cardinality(p_slugs) not between 1 and 3 or exists(select 1 from unnest(p_slugs) v where v not in ('resume','interviews','soft-skills')) or nullif(trim(p_actor),'') is null then raise exception 'Invalid assignment'; end if;
  insert into public.pinal_workshop_assignments(journey_id,workshop,due_date,assigned_by)
  select p_journey,v,p_due,p_actor from (select distinct unnest(p_slugs) v) s
  on conflict(journey_id,workshop) do update set due_date=excluded.due_date,
    cancelled_at=null,
    assigned_by=case when pinal_workshop_assignments.cancelled_at is not null then excluded.assigned_by else pinal_workshop_assignments.assigned_by end,
    assigned_at=case when pinal_workshop_assignments.cancelled_at is not null then now() else pinal_workshop_assignments.assigned_at end;
end $$;

create or replace function public.pinal_workshop_progress(p_assignment uuid,p_user uuid,p_email text,p_mask integer,p_complete boolean,p_pulse boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.pinal_workshop_assignments%rowtype; v_total integer; stamp timestamptz := clock_timestamp();
begin
  select w.* into a from public.pinal_workshop_assignments w join public.pinal_boost_journeys j on j.id=w.journey_id where w.id=p_assignment and w.cancelled_at is null and j.user_id=p_user and lower(j.participant_email)=lower(p_email) for update of w;
  if not found then return null; end if;
  v_total:=case a.workshop when 'resume' then 127 when 'interviews' then 255 when 'soft-skills' then 127 end;
  if p_mask<0 or p_mask>v_total then raise exception 'Invalid section mask'; end if;
  update public.pinal_workshop_assignments set section_mask=section_mask | p_mask,started_at=coalesce(started_at,stamp),last_activity_at=stamp,active_seconds=active_seconds+case when p_pulse and (last_pulse_at is null or last_pulse_at<=stamp-interval '15 seconds') then 15 else 0 end,last_pulse_at=case when p_pulse and (last_pulse_at is null or last_pulse_at<=stamp-interval '15 seconds') then stamp else last_pulse_at end,completed_at=case when p_complete and (section_mask | p_mask)=v_total then coalesce(completed_at,stamp) else completed_at end where id=a.id returning * into a;
  return jsonb_build_object('id',a.id,'workshop',a.workshop,'section_mask',a.section_mask,'started_at',a.started_at,'last_activity_at',a.last_activity_at,'completed_at',a.completed_at,'active_seconds',a.active_seconds,'due_date',a.due_date,'assigned_at',a.assigned_at);
end $$;
