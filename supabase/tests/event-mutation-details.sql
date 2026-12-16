begin;

set local role service_role;

do $test$
declare
  v_event_id uuid;
  v_draft_id uuid;
  v_draft_version timestamptz;
  v_request_id uuid := gen_random_uuid();
  v_event jsonb := '{"name":"New edition","description":"New description","website_url":"https://example.com"}';
  v_races jsonb := '[{
    "name":"New 21K","date":"2027-05-01","city":"Barcelona","province":"Barcelona",
    "distance_km":21,"elevation_gain_m":900,"results_url":"https://example.com/results",
    "tiers":[{"price_eur":35,"ends_at":"2027-04-15"}]
  }]';
  v_first jsonb;
  v_retry jsonb;
  v_accepted jsonb;
begin
  insert into public.events (name, slug)
  values ('Original event', 'mutation-regression-' || gen_random_uuid())
  returning id into v_event_id;

  v_first := public.save_admin_event(v_event_id, v_event, v_races, true, v_request_id);
  if v_first #>> '{before,event,name}' is distinct from 'Original event'
    or v_first #>> '{after,event,name}' is distinct from 'New edition'
    or v_first #>> '{after,races,0,results_url}' is distinct from 'https://example.com/results'
    or v_first #>> '{after,races,0,race_tiers,0,price_eur}' is distinct from '35'
  then
    raise exception 'Edition creation did not return the before and after details';
  end if;

  v_retry := public.save_admin_event(v_event_id, v_event, v_races, true, v_request_id);
  if v_retry is distinct from v_first
    or (select count(*) from public.races where event_id = v_event_id) <> 1
  then
    raise exception 'Retrying an edition request created duplicate races or changed its result';
  end if;

  begin
    perform public.save_admin_event(v_event_id, '{"name":"Different edition"}', v_races, true, v_request_id);
    raise exception 'A reused request key accepted a different input';
  exception when sqlstate 'P0005' then
    null;
  end;

  v_races := jsonb_build_array((v_races -> 0) || jsonb_build_object(
    'id', v_first #>> '{after,races,0,id}',
    'distance_km', 22
  ));
  v_retry := public.save_admin_event(v_event_id, v_event, v_races, false);
  if v_retry #>> '{before,races,0,distance_km}' is distinct from '21'
    or v_retry #>> '{after,races,0,distance_km}' is distinct from '22' then
    raise exception 'An update did not return the race before and after the edit';
  end if;

  insert into public.event_drafts (event_id, data)
  values (v_event_id, '{
    "event":{"name":"Published draft","websiteUrl":"https://example.com","description":"Draft description"},
    "races":[{"name":"Draft 10K","date":"2028-05-01","city":"Barcelona","province":"Barcelona","distanceKm":10,"tiers":[]}]
  }')
  returning id, updated_at into v_draft_id, v_draft_version;

  begin
    perform public.accept_event_draft_with_detail(v_draft_id, v_draft_version - interval '1 second');
    raise exception 'A stale draft version was accepted';
  exception when sqlstate 'P0005' then
    null;
  end;

  v_accepted := public.accept_event_draft_with_detail(v_draft_id, v_draft_version);
  if v_accepted #>> '{before,event,name}' is distinct from 'New edition'
    or v_accepted #>> '{after,event,name}' is distinct from 'Published draft'
    or jsonb_array_length(v_accepted #> '{after,races}') is distinct from 2
    or (select status from public.event_drafts where id = v_draft_id) is distinct from 'accepted'
  then
    raise exception 'Accepting the draft did not return its committed event details';
  end if;
end;
$test$;

rollback;
