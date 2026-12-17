alter table public.events
  add column status text not null default 'active'
  check (status in ('active', 'cancelled'));

create function public.get_admin_events_page(
  p_status text,
  p_limit integer,
  p_offset integer,
  p_search text default null,
  p_province text default null,
  p_sort_column text default 'dates',
  p_sort_direction text default 'asc',
  p_provinces text[] default null,
  p_pending_only boolean default false
)
returns table (
  event_ids uuid[],
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path to ''
as $$
declare
  v_search text := lower(nullif(btrim(p_search), ''));
  v_province text := nullif(btrim(p_province), '');
begin
  if p_limit < 1 or p_limit > 100 then
    raise exception 'p_limit must be between 1 and 100'
      using errcode = '22023';
  end if;

  if p_offset < 0 then
    raise exception 'p_offset must be non-negative'
      using errcode = '22023';
  end if;

  if p_sort_column not in ('dates', 'name', 'province') then
    raise exception 'p_sort_column must be dates, name or province'
      using errcode = '22023';
  end if;

  if p_sort_direction not in ('asc', 'desc') then
    raise exception 'p_sort_direction must be asc or desc'
      using errcode = '22023';
  end if;

  if p_status is null or p_status not in ('active', 'cancelled') then
    raise exception 'Invalid event status' using errcode = '22023';
  end if;

  return query
  with race_anchor as (
    select
      race.event_id,
      coalesce(
        min(race.date) filter (where race.date >= current_date),
        max(race.date)
      ) as anchor_date
    from public.races as race
    where race.date is not null
    group by race.event_id
  ),
  event_start as (
    select
      race.event_id,
      min(race.date) as start_date
    from public.races as race
    join race_anchor as anchor on anchor.event_id = race.event_id
    where race.date is not null
      and extract(year from race.date) = extract(year from anchor.anchor_date)
    group by race.event_id
  ),
  event_province as (
    select
      race.event_id,
      string_agg(distinct race.province, ', ' order by race.province) as provinces
    from public.races as race
    group by race.event_id
  ),
  event_index as (
    select
      event.id,
      event.name,
      event_start.start_date,
      event_province.provinces
    from public.events as event
    left join event_start on event_start.event_id = event.id
    left join event_province on event_province.event_id = event.id
    where event.status = p_status
      and (v_search is null
        or strpos(lower(event.name), v_search) > 0
        or strpos(lower(coalesce(event.website_url, '')), v_search) > 0)
      and (not p_pending_only or exists (
        select 1 from public.event_drafts as draft
        where draft.event_id = event.id and draft.status = 'pending'
      ))
      and (p_provinces is null or exists (
        select 1 from public.races as race
        where race.event_id = event.id and race.province = any(p_provinces)
      ))
      and (
        v_province is null
        or exists (
          select 1
          from public.races as race
          where race.event_id = event.id
            and race.province = v_province
        )
      )
  ),
  ordered_events as (
    select
      event_index.id,
      row_number() over (
        order by
          case
            when p_sort_column = 'dates' and p_sort_direction = 'asc'
              then event_index.start_date
          end asc nulls first,
          case
            when p_sort_column = 'dates' and p_sort_direction = 'desc'
              then event_index.start_date
          end desc nulls first,
          case
            when p_sort_column = 'name' and p_sort_direction = 'asc'
              then lower(event_index.name)
          end asc,
          case
            when p_sort_column = 'name' and p_sort_direction = 'desc'
              then lower(event_index.name)
          end desc,
          case
            when p_sort_column = 'province' and p_sort_direction = 'asc'
              then lower(event_index.provinces)
          end asc nulls last,
          case
            when p_sort_column = 'province' and p_sort_direction = 'desc'
              then lower(event_index.provinces)
          end desc nulls last,
          lower(event_index.name) asc,
          event_index.id asc
      ) as position
    from event_index
  ),
  page_events as (
    select ordered_event.id, ordered_event.position
    from ordered_events as ordered_event
    where
      ordered_event.position > p_offset
      and ordered_event.position <= p_offset + p_limit
  )
  select
    coalesce(
      array_agg(page_event.id order by page_event.position),
      '{}'::uuid[]
    ) as event_ids,
    (select count(*) from event_index)::bigint as total_count
  from page_events as page_event;
end;
$$;

revoke all on function public.get_admin_events_page(text, integer, integer, text, text, text, text, text[], boolean)
  from public, anon, authenticated;
grant execute on function public.get_admin_events_page(text, integer, integer, text, text, text, text, text[], boolean)
  to service_role;

create function public.complete_event_refresh(
  p_event_id uuid,
  p_expected_updated_at timestamptz,
  p_draft_data jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_updated_at timestamptz;
  v_status text;
  v_draft public.event_drafts;
begin
  select updated_at, status into v_updated_at, v_status
  from public.events
  where id = p_event_id
  for update;

  if not found or v_updated_at is distinct from p_expected_updated_at then
    raise exception 'Event changed during refresh' using errcode = 'P0004';
  end if;

  if exists (
    select 1 from public.event_drafts where event_id = p_event_id and status = 'pending'
  ) then
    raise exception 'Event already has a pending draft' using errcode = '23505';
  end if;

  if p_draft_data is null then
    update public.events
    set status = 'cancelled', updated_at = clock_timestamp()
    where id = p_event_id and status = 'active';
    return null;
  end if;

  if v_status = 'cancelled' and not exists (
    select 1 from jsonb_array_elements(p_draft_data -> 'races') as race
    where (race ->> 'date')::date >= (now() at time zone 'UTC')::date
  ) then
    raise exception 'No new edition data found' using errcode = 'P0005';
  end if;

  insert into public.event_drafts (event_id, data)
  values (p_event_id, p_draft_data)
  returning * into v_draft;
  return to_jsonb(v_draft);
end;
$$;

revoke all on function public.complete_event_refresh(uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.complete_event_refresh(uuid, timestamptz, jsonb) to service_role;

create function public.accept_event_draft_and_activate(p_draft_id uuid, p_updated_at timestamptz)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_details jsonb;
begin
  v_details := public.accept_event_draft_with_detail(p_draft_id, p_updated_at);

  -- Acceptance already updates the event timestamp in this transaction.
  update public.events as event
  set status = 'active'
  from public.event_drafts as draft
  where draft.id = p_draft_id
    and event.id = draft.event_id
    and event.status = 'cancelled'
    and exists (
      select 1
      from jsonb_array_elements(draft.data -> 'races') as race
      where (race ->> 'date')::date >= (now() at time zone 'UTC')::date
    );

  return v_details;
end;
$$;

revoke all on function public.accept_event_draft_and_activate(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.accept_event_draft_and_activate(uuid, timestamptz)
  to service_role;
