create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default clock_timestamp(),
  status text check (status in ('pending', 'completed', 'failed')),
  tool_calls jsonb not null default '[]'::jsonb check (jsonb_typeof(tool_calls) = 'array'),
  check ((role = 'user' and status is not null and tool_calls = '[]'::jsonb)
    or (role = 'assistant' and status is null))
);

create index conversations_user_activity_idx on public.conversations (user_id, updated_at desc);
create index conversation_messages_history_idx on public.conversation_messages (conversation_id, created_at);
create unique index conversation_messages_one_pending_idx on public.conversation_messages (conversation_id)
  where role = 'user' and status = 'pending';

alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;

revoke all on public.conversations, public.conversation_messages from public, anon, authenticated;
grant select on public.conversations, public.conversation_messages to authenticated;
grant select, insert, update on public.conversations, public.conversation_messages to service_role;

create policy conversations_select_own on public.conversations for select to authenticated
  using (user_id = (select auth.uid()));

create policy conversation_messages_select_own on public.conversation_messages for select to authenticated
  using (exists (
    select 1 from public.conversations as c
    where c.id = conversation_messages.conversation_id and c.user_id = (select auth.uid())
  ));

create function public.start_conversation_message(
  p_user_id uuid, p_conversation_id uuid, p_message_id uuid, p_question text
)
returns table (outcome text, message_status text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_message public.conversation_messages%rowtype;
begin
  perform 1 from public.conversations
    where id = p_conversation_id and user_id = p_user_id for update;
  if not found then
    raise no_data_found using message = 'Conversation not found';
  end if;

  v_now := clock_timestamp();
  update public.conversation_messages set status = 'failed'
    where conversation_id = p_conversation_id and role = 'user' and status = 'pending'
      and created_at <= v_now - interval '90 seconds';

  select * into v_message from public.conversation_messages where id = p_message_id;
  if found then
    if v_message.conversation_id = p_conversation_id and v_message.role = 'user'
      and v_message.content = p_question then
      return query select 'replay'::text, v_message.status;
    else
      return query select 'conflict'::text, null::text;
    end if;
    return;
  end if;

  if exists (
    select 1 from public.conversation_messages
    where conversation_id = p_conversation_id and role = 'user' and status = 'pending'
  ) then
    return query select 'busy'::text, null::text;
    return;
  end if;

  insert into public.conversation_messages (id, conversation_id, role, content, status, created_at)
    values (p_message_id, p_conversation_id, 'user', p_question, 'pending', v_now)
    on conflict (id) do nothing;
  if not found then
    return query select 'conflict'::text, null::text;
    return;
  end if;

  update public.conversations set title = coalesce(title, left(p_question, 80)), updated_at = v_now
    where id = p_conversation_id;
  return query select 'started'::text, 'pending'::text;
end;
$$;

create function public.finish_conversation_message(
  p_user_id uuid, p_conversation_id uuid, p_message_id uuid, p_answer text, p_tool_calls jsonb
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_message public.conversation_messages%rowtype;
  v_status text;
begin
  perform 1 from public.conversations
    where id = p_conversation_id and user_id = p_user_id for update;
  if not found then
    raise no_data_found using message = 'Conversation not found';
  end if;

  select * into v_message from public.conversation_messages
    where conversation_id = p_conversation_id and id = p_message_id and role = 'user';
  if not found then
    raise no_data_found using message = 'Message not found';
  end if;
  if v_message.status <> 'pending' then
    return v_message.status;
  end if;

  v_now := clock_timestamp();
  if p_answer is null or v_message.created_at <= v_now - interval '90 seconds' then
    v_status := 'failed';
  else
    insert into public.conversation_messages (conversation_id, role, content, tool_calls, created_at)
      values (p_conversation_id, 'assistant', p_answer, p_tool_calls, v_now);
    v_status := 'completed';
  end if;

  update public.conversation_messages set status = v_status where id = p_message_id;
  update public.conversations set updated_at = v_now where id = p_conversation_id;
  return v_status;
end;
$$;

revoke execute on function public.start_conversation_message(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.finish_conversation_message(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.start_conversation_message(uuid, uuid, uuid, text) to service_role;
grant execute on function public.finish_conversation_message(uuid, uuid, uuid, text, jsonb) to service_role;
