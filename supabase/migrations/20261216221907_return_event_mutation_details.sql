create schema if not exists private;
grant usage on schema private to service_role;

create function private.event_mutation_detail(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'event', jsonb_build_object(
      'id', e.id, 'name', e.name, 'slug', e.slug, 'website_url', e.website_url,
      'facebook_url', e.facebook_url, 'instagram_url', e.instagram_url,
      'youtube_url', e.youtube_url, 'tiktok_url', e.tiktok_url,
      'organizer_id', e.organizer_id, 'description', e.description,
      'hero_image_filename', e.hero_image_filename, 'updated_at', e.updated_at
    ),
    'races', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'date', r.date, 'distance_km', r.distance_km,
        'elevation_gain_m', r.elevation_gain_m, 'city', r.city, 'province', r.province,
        'map_url', r.map_url, 'results_url', r.results_url,
        'race_tiers', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', t.id, 'ends_at', t.ends_at, 'price_eur', t.price_eur
          ) order by t.ends_at, t.id)
          from public.race_tiers t where t.race_id = r.id
        ), '[]'::jsonb)
      ) order by r.id)
      from public.races r where r.event_id = e.id
    ), '[]'::jsonb)
  )
  from public.events e
  where e.id = p_event_id;
$$;

revoke all on function private.event_mutation_detail(uuid) from public, anon, authenticated;
grant execute on function private.event_mutation_detail(uuid) to service_role;

create table private.event_edition_requests (
  event_id uuid not null references public.events(id) on delete cascade,
  request_id uuid not null,
  input jsonb not null,
  result jsonb not null,
  primary key (event_id, request_id)
);

alter table private.event_edition_requests enable row level security;
revoke all on private.event_edition_requests from public, anon, authenticated;
grant select, insert on private.event_edition_requests to service_role;

create function public.save_admin_event(
  p_event_id uuid,
  p_event jsonb,
  p_races jsonb,
  p_insert_races boolean,
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_input jsonb;
  v_request private.event_edition_requests%rowtype;
  v_result jsonb;
begin
  -- Hold the same lock for snapshotting, mutation, and edition retries.
  perform 1 from public.events where id = p_event_id for update;
  if not found then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;

  if p_insert_races and p_request_id is not null then
    v_input := jsonb_build_array(p_event, p_races);
    select * into v_request from private.event_edition_requests
    where event_id = p_event_id and request_id = p_request_id;

    if found then
      if v_request.input is distinct from v_input then
        raise exception 'Edition request was already used' using errcode = 'P0005';
      end if;
      return v_request.result;
    end if;
  end if;

  v_before := private.event_mutation_detail(p_event_id);
  if p_insert_races then
    perform public.create_event_edition_with_results(p_event_id, p_event, p_races);
  else
    perform public.update_event_with_results(p_event_id, p_event, p_races);
  end if;

  v_after := private.event_mutation_detail(p_event_id);
  if v_after is null then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;
  v_result := jsonb_build_object('before', v_before, 'after', v_after);

  if v_input is not null then
    insert into private.event_edition_requests (event_id, request_id, input, result)
    values (p_event_id, p_request_id, v_input, v_result);
  end if;

  return v_result;
end;
$$;

revoke all on function public.save_admin_event(uuid, jsonb, jsonb, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.save_admin_event(uuid, jsonb, jsonb, boolean, uuid)
  to service_role;

create function public.accept_event_draft_with_detail(p_draft_id uuid, p_updated_at timestamptz)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.event_drafts%rowtype;
  v_before jsonb;
  v_after jsonb;
begin
  select * into v_draft from public.event_drafts
  where id = p_draft_id and status = 'pending'
  for update;

  if not found then
    raise exception 'Draft not found' using errcode = 'P0002';
  end if;

  if v_draft.updated_at is distinct from p_updated_at then
    raise exception 'Draft changed during acceptance' using errcode = 'P0005';
  end if;

  perform 1 from public.events where id = v_draft.event_id for update;
  if not found then
    raise exception 'Event not found' using errcode = 'P0003';
  end if;

  v_before := private.event_mutation_detail(v_draft.event_id);
  perform public.accept_event_draft(p_draft_id);
  v_after := private.event_mutation_detail(v_draft.event_id);
  if v_after is null then
    raise exception 'Event not found' using errcode = 'P0003';
  end if;

  return jsonb_build_object('before', v_before, 'after', v_after);
end;
$$;

revoke all on function public.accept_event_draft_with_detail(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.accept_event_draft_with_detail(uuid, timestamptz)
  to service_role;
