-- TTP Intelligence Hub: esquema inicial.
-- Regla general: solo los usuarios registrados en public.members ven o escriben datos, y solo los suyos.

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where user_id = (select auth.uid())) $$;

create table public.business_context (
  user_id uuid primary key references auth.users(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 20000),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_model text,
  daily_limit_usd numeric(10,2) check (daily_limit_usd >= 0),
  monthly_limit_usd numeric(10,2) check (monthly_limit_usd >= 0),
  agents_seeded boolean not null default false
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  context text not null default '' check (char_length(context) <= 10000),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  instructions text not null default '' check (char_length(instructions) <= 20000),
  model_family text not null default 'gpt' check (model_family in ('gpt','claude','grok','gemini','deepseek')),
  model_id text, -- null = automático: el modelo más reciente de la familia
  use_business_context boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.prompts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  content text not null check (char_length(content) between 1 and 20000),
  created_at timestamptz not null default now()
);

-- Las llaves foráneas compuestas impiden apuntar a agentes o proyectos de otro usuario.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Nueva conversación' check (char_length(title) between 1 and 200),
  kind text not null default 'chat' check (kind in ('chat','compare')),
  models text[] not null default '{}',
  agent_id uuid,
  project_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (agent_id, user_id) references public.agents(id, user_id) on delete set null (agent_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete set null (project_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null default auth.uid(),
  turn_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null default '',
  model text,
  status text not null default 'complete' check (status in ('complete','stopped','error')),
  error text,
  prompt_tokens integer,
  completion_tokens integer,
  cost_usd numeric(12,6),
  cost_estimated boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (conversation_id, user_id) references public.conversations(id, user_id) on delete cascade
);

-- Registro de consumo. El usuario solo puede leerlo: si pudiera borrarlo, se saltaría los límites.
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  model text not null,
  status text not null default 'pending' check (status in ('pending','done')),
  reserved_usd numeric(12,6) not null check (reserved_usd >= 0),
  cost_usd numeric(12,6) check (cost_usd >= 0),
  prompt_tokens integer,
  completion_tokens integer,
  estimated boolean not null default false,
  created_at timestamptz not null default now()
);

-- Preparado para integraciones futuras: ninguna acción externa se ejecuta sin una fila aprobada.
create table public.action_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  integration text not null,
  action text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.conversations (user_id, updated_at desc);
create index on public.messages (conversation_id, created_at);
create index on public.usage_events (user_id, created_at);
create index on public.usage_events (conversation_id);

do $$
declare t text;
begin
  foreach t in array array['members','business_context','user_settings','projects','agents','prompts',
                           'conversations','messages','usage_events','action_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['business_context','user_settings','projects','agents','prompts','conversations','messages'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy owner_all on public.%I for all to authenticated
      using (user_id = (select auth.uid()) and (select public.is_member()))
      with check (user_id = (select auth.uid()) and (select public.is_member()))$p$, t);
  end loop;
  foreach t in array array['members','usage_events','action_requests'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format($p$create policy owner_read on public.%I for select to authenticated
      using (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- Reserva atómica: revisa límites y aparta el costo máximo antes de llamar al modelo.
create function public.reserve_usage(
  p_user uuid, p_conversation uuid, p_model text, p_estimate numeric,
  p_daily numeric, p_monthly numeric, p_per_minute integer
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_day timestamptz := date_trunc('day', now() at time zone 'America/Monterrey') at time zone 'America/Monterrey';
  v_month timestamptz := date_trunc('month', now() at time zone 'America/Monterrey') at time zone 'America/Monterrey';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.usage_events where user_id = p_user and created_at > now() - interval '1 minute') >= p_per_minute then
    raise exception 'LIMIT_RATE';
  end if;
  if (select coalesce(sum(coalesce(cost_usd, reserved_usd)), 0) from public.usage_events
      where user_id = p_user and created_at >= v_day) + p_estimate > p_daily then
    raise exception 'LIMIT_DAILY';
  end if;
  if (select coalesce(sum(coalesce(cost_usd, reserved_usd)), 0) from public.usage_events
      where user_id = p_user and created_at >= v_month) + p_estimate > p_monthly then
    raise exception 'LIMIT_MONTHLY';
  end if;
  insert into public.usage_events (user_id, conversation_id, model, reserved_usd)
  values (p_user, p_conversation, p_model, p_estimate) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.reserve_usage(uuid,uuid,text,numeric,numeric,numeric,integer) from public, anon, authenticated;
grant execute on function public.reserve_usage(uuid,uuid,text,numeric,numeric,numeric,integer) to service_role;

create view public.usage_by_conversation with (security_invoker = true) as
  select u.user_id, u.conversation_id, c.title,
         count(*) as requests,
         coalesce(sum(u.prompt_tokens),0) as prompt_tokens,
         coalesce(sum(u.completion_tokens),0) as completion_tokens,
         coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)),0) as cost_usd,
         bool_or(u.estimated or u.status = 'pending') as estimated,
         max(u.created_at) as last_used
  from public.usage_events u left join public.conversations c on c.id = u.conversation_id
  group by u.user_id, u.conversation_id, c.title;

-- Suma por día en la base: así el total no depende del máximo de filas que devuelve la API.
create view public.usage_by_day with (security_invoker = true) as
  select user_id, (created_at at time zone 'America/Monterrey')::date as day,
         sum(coalesce(cost_usd, reserved_usd)) as cost_usd
  from public.usage_events group by 1, 2;

revoke all on public.usage_by_day from anon, authenticated;
grant select on public.usage_by_day to authenticated, service_role;

revoke all on public.usage_by_conversation from anon, authenticated;
grant select on public.usage_by_conversation to authenticated, service_role;
