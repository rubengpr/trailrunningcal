-- Run after the conversation history migration in a development database.
-- All fixtures are rolled back.
begin;

insert into auth.users (id, email) values
  ('46d57a00-1eae-470e-a2e4-e862959dbc01', 'weather-history-owner@example.test'),
  ('46d57a00-1eae-470e-a2e4-e862959dbc02', 'weather-history-other@example.test');

insert into public.conversations (id, user_id) values
  ('46d57a00-1eae-470e-a2e4-e862959dbc03', '46d57a00-1eae-470e-a2e4-e862959dbc01'),
  ('46d57a00-1eae-470e-a2e4-e862959dbc04', '46d57a00-1eae-470e-a2e4-e862959dbc02');

set local role service_role;
do $test$
declare
  v_owner uuid := '46d57a00-1eae-470e-a2e4-e862959dbc01';
  v_other uuid := '46d57a00-1eae-470e-a2e4-e862959dbc02';
  v_chat uuid := '46d57a00-1eae-470e-a2e4-e862959dbc03';
  v_first uuid := '46d57a00-1eae-470e-a2e4-e862959dbc05';
  v_expired uuid := '46d57a00-1eae-470e-a2e4-e862959dbc06';
  v_failed uuid := '46d57a00-1eae-470e-a2e4-e862959dbc07';
  v_tools jsonb := '[{"name":"get_forecast","input":{"location":"Madrid"},"result":{},"durationMs":5}]';
  v_start record;
begin
  begin
    perform public.start_conversation_message(v_other, v_chat, v_first, 'Intrusion');
    raise exception 'Another user could send a message';
  exception when no_data_found then
    null;
  end;

  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_first, '¿Qué tiempo hace en Madrid?');
  if v_start.outcome <> 'started' or v_start.message_status <> 'pending' then
    raise exception 'Expected the question to start';
  end if;
  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_first, '¿Qué tiempo hace en Madrid?');
  if v_start.outcome <> 'replay' or v_start.message_status <> 'pending' then
    raise exception 'Expected a replay of the pending question';
  end if;
  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_first, 'Distinct question');
  if v_start.outcome <> 'conflict' then
    raise exception 'Expected a conflict when the same ID has different content';
  end if;
  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_expired, '¿Y mañana?');
  if v_start.outcome <> 'busy' then
    raise exception 'Expected the pending question to block another submission';
  end if;

  if public.finish_conversation_message(v_owner, v_chat, v_first, 'Pronóstico guardado', v_tools) <> 'completed' then
    raise exception 'Expected an assistant message';
  end if;
  perform public.finish_conversation_message(v_owner, v_chat, v_first, 'Duplicate answer', '[]');
  if (select count(*) from public.conversation_messages where conversation_id = v_chat) <> 2
    or (select array_agg(role order by created_at) from public.conversation_messages where conversation_id = v_chat)
       is distinct from array['user', 'assistant']
    or (select tool_calls from public.conversation_messages where conversation_id = v_chat and role = 'assistant') <> v_tools
    or (select title from public.conversations where id = v_chat) <> '¿Qué tiempo hace en Madrid?' then
    raise exception 'Unexpected conversation history, title, or tool calls';
  end if;
  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_first, '¿Qué tiempo hace en Madrid?');
  if v_start.outcome <> 'replay' or v_start.message_status <> 'completed' then
    raise exception 'Expected a replay of the completed question';
  end if;

  perform public.start_conversation_message(v_owner, v_chat, v_expired, '¿Y mañana?');
  update public.conversation_messages set created_at = clock_timestamp() - interval '91 seconds' where id = v_expired;
  select * into v_start from public.start_conversation_message(v_owner, v_chat, v_failed, '¿Y el miércoles?');
  if v_start.outcome <> 'started'
    or public.finish_conversation_message(v_owner, v_chat, v_expired, 'Late answer', v_tools) <> 'failed'
    or public.finish_conversation_message(v_owner, v_chat, v_failed, null, '[]') <> 'failed'
    or (select count(*) from public.conversation_messages where conversation_id = v_chat and role = 'assistant') <> 1 then
    raise exception 'Expired or failed requests unexpectedly produced an answer';
  end if;
end;
$test$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '46d57a00-1eae-470e-a2e4-e862959dbc01', true);
do $test$
begin
  if (select count(*) from public.conversations where id in (
      '46d57a00-1eae-470e-a2e4-e862959dbc03', '46d57a00-1eae-470e-a2e4-e862959dbc04'
    )) <> 1
    or (select count(*) from public.conversation_messages where conversation_id = '46d57a00-1eae-470e-a2e4-e862959dbc03') <> 4 then
    raise exception 'The owner could not read only their own history';
  end if;
  if has_table_privilege('public.conversation_messages', 'INSERT, UPDATE, DELETE')
    or has_table_privilege('public.conversations', 'INSERT, UPDATE, DELETE')
    or has_function_privilege('public.start_conversation_message(uuid, uuid, uuid, text)', 'EXECUTE')
    or has_function_privilege('public.finish_conversation_message(uuid, uuid, uuid, text, jsonb)', 'EXECUTE') then
    raise exception 'Authenticated users can write directly';
  end if;
end;
$test$;

select set_config('request.jwt.claim.sub', '46d57a00-1eae-470e-a2e4-e862959dbc02', true);
do $test$
begin
  if exists (select 1 from public.conversations where id = '46d57a00-1eae-470e-a2e4-e862959dbc03')
    or exists (select 1 from public.conversation_messages where conversation_id = '46d57a00-1eae-470e-a2e4-e862959dbc03') then
    raise exception 'Another user could retrieve a private conversation';
  end if;
end;
$test$;

reset role;
set local role anon;
do $test$
begin
  if has_table_privilege('public.conversations', 'SELECT')
    or has_table_privilege('public.conversation_messages', 'SELECT')
    or has_function_privilege('public.start_conversation_message(uuid, uuid, uuid, text)', 'EXECUTE')
    or has_function_privilege('public.finish_conversation_message(uuid, uuid, uuid, text, jsonb)', 'EXECUTE') then
    raise exception 'Anonymous users have conversation privileges';
  end if;
end;
$test$;
rollback;
