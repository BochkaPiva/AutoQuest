create table madzone.telegram_connections (
  player_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique check (chat_id > 0),
  label text,
  reachable boolean not null default true,
  checked_at timestamptz not null default statement_timestamp()
);

create table madzone.telegram_pairings (
  player_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  chat_id bigint check (chat_id > 0),
  label text,
  claimed_at timestamptz,
  delivered_at timestamptz
);

create table madzone.telegram_login_attempts (
  player_id uuid primary key references auth.users(id) on delete cascade,
  attempted_at timestamptz not null,
  welcome_suppressed boolean not null default false
);

create table madzone.telegram_team_rule (
  enabled boolean primary key check (enabled)
);

alter table madzone.telegram_connections enable row level security;
alter table madzone.telegram_pairings enable row level security;
alter table madzone.telegram_login_attempts enable row level security;
alter table madzone.telegram_team_rule enable row level security;
revoke all on madzone.telegram_connections, madzone.telegram_pairings, madzone.telegram_login_attempts,
  madzone.telegram_team_rule from public, anon, authenticated;

-- Use the numeric profile claim from the provider's identity, never user_metadata or OIDC sub.
create function madzone.telegram_identity_chat(player uuid) returns bigint
language sql stable set search_path = ''
as $$
  select case when i.identity_data ->> 'id' ~ '^[1-9][0-9]{0,15}$'
    then (i.identity_data ->> 'id')::bigint end
  from auth.identities i where i.user_id = player and i.provider = 'custom:telegram'
  limit 1;
$$;

create function madzone.player_telegram(p_action text, p_hash text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  player uuid := (select auth.uid());
  current_session uuid := (select (auth.jwt() ->> 'session_id')::uuid);
  connected madzone.telegram_connections;
  pending madzone.telegram_pairings;
  identity_chat bigint;
  has_identity boolean;
begin
  if player is null or current_session is null or (select auth.jwt() ->> 'is_anonymous') = 'true' then
    raise insufficient_privilege;
  end if;
  if p_action <> 'status' then
    perform pg_advisory_xact_lock(hashtextextended(player::text, 127));
  end if;
  select * into connected from madzone.telegram_connections where player_id = player;
  select * into pending from madzone.telegram_pairings
    where player_id = player and session_id = current_session and expires_at > statement_timestamp();
  identity_chat := madzone.telegram_identity_chat(player);
  select exists (select 1 from auth.identities where user_id = player and provider = 'custom:telegram') into has_identity;

  case p_action
    when 'start' then
      perform madzone.require_player_profile();
      if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_pairing'; end if;
      if connected.reachable is true then raise exception 'already_connected'; end if;
      insert into madzone.telegram_pairings as p (player_id, session_id, token_hash, expires_at)
        values (player, current_session, p_hash, statement_timestamp() + interval '10 minutes')
        on conflict (player_id) do update set session_id = excluded.session_id,
          token_hash = excluded.token_hash, expires_at = excluded.expires_at, chat_id = null,
          label = null, claimed_at = null, delivered_at = null
        returning p.* into pending;
    when 'confirm' then
      perform madzone.require_player_profile();
      if connected.reachable is true and pending.player_id is null then
        return jsonb_build_object('state', 'connected', 'label', connected.label, 'loginLinked', has_identity);
      end if;
      select * into pending from madzone.telegram_pairings
        where player_id = player and session_id = current_session and expires_at > statement_timestamp()
          and delivered_at is not null for update;
      if pending.player_id is null then raise exception 'pairing_expired'; end if;
      if identity_chat is not null and pending.chat_id <> identity_chat then raise exception 'telegram_wrong_account'; end if;
      begin
        insert into madzone.telegram_connections (player_id, chat_id, label)
          values (player, pending.chat_id, pending.label)
          on conflict (player_id) do update set chat_id = excluded.chat_id, label = excluded.label,
            reachable = true, checked_at = excluded.checked_at returning * into connected;
      exception when unique_violation then
        raise exception 'telegram_in_use';
      end;
      delete from madzone.telegram_pairings where player_id = player;
      update madzone.telegram_login_attempts set welcome_suppressed = false where player_id = player;
      pending := null;
    when 'cancel' then
      delete from madzone.telegram_pairings where player_id = player and session_id = current_session;
      pending := null;
    when 'disconnect' then
      insert into madzone.telegram_login_attempts (player_id, attempted_at, welcome_suppressed)
        values (player, statement_timestamp(), true)
        on conflict (player_id) do update set welcome_suppressed = true;
      delete from madzone.telegram_connections where player_id = player;
      delete from madzone.telegram_pairings where player_id = player;
      pending := null;
      connected := null;
    when 'status' then null;
    else raise exception 'invalid_action';
  end case;

  return jsonb_build_object(
    'state', case when connected.reachable is true then 'connected'
      when pending.delivered_at is not null then 'confirm'
      when pending.player_id is not null then 'waiting'
      when connected.player_id is not null then 'blocked' else 'idle' end,
    'label', case when connected.reachable is true then connected.label else pending.label end,
    'expiresAt', pending.expires_at,
    'loginLinked', has_identity,
    'loginMatches', identity_chat is not null and connected.chat_id = identity_chat,
    'loginConflict', identity_chat is not null and connected.chat_id is not null and connected.chat_id <> identity_chat
  );
end;
$$;

create function public.player_telegram(p_action text default 'status', p_hash text default null)
returns jsonb language sql set search_path = ''
as $$ select madzone.player_telegram(p_action, p_hash); $$;

create function madzone.telegram_bot_event(p_action text, p_hash text, p_chat bigint, p_label text, p_player uuid, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  pending madzone.telegram_pairings;
  target bigint;
  lock_player uuid;
begin
  case p_action
    when 'claim', 'delivered' then
      select player_id into lock_player from madzone.telegram_pairings where token_hash = p_hash;
      if lock_player is null then return jsonb_build_object('result', 'expired'); end if;
      perform pg_advisory_xact_lock(hashtextextended(lock_player::text, 127));
      select * into pending from madzone.telegram_pairings
        where token_hash = p_hash and expires_at > statement_timestamp() for update;
      if not found or p_chat is null or p_chat <= 0 or (pending.chat_id is not null and pending.chat_id <> p_chat) then
        return jsonb_build_object('result', 'expired');
      end if;
      target := madzone.telegram_identity_chat(pending.player_id);
      if (target is not null and target <> p_chat) or exists (
        select 1 from madzone.telegram_connections where chat_id = p_chat and player_id <> pending.player_id
      ) then return jsonb_build_object('result', 'conflict'); end if;
      if pending.delivered_at is not null then return jsonb_build_object('result', 'already_delivered'); end if;
      if p_action = 'claim' then
        if pending.claimed_at > statement_timestamp() - interval '8 seconds' then
          return jsonb_build_object('result', 'busy');
        end if;
        update madzone.telegram_pairings set chat_id = p_chat, label = left(p_label, 64),
          claimed_at = statement_timestamp() where token_hash = p_hash;
      elsif pending.chat_id = p_chat then
        update madzone.telegram_pairings set delivered_at = statement_timestamp() where token_hash = p_hash;
      else
        return jsonb_build_object('result', 'expired');
      end if;
      return jsonb_build_object('result', 'ok');
    when 'blocked', 'reachable' then
      if p_chat is not null and p_at is not null then
        update madzone.telegram_connections set reachable = (p_action = 'reachable'), checked_at = p_at
          where chat_id = p_chat and checked_at <= p_at;
        if p_action = 'blocked' then
          delete from madzone.telegram_pairings where chat_id = p_chat and claimed_at <= p_at;
        end if;
      end if;
      return jsonb_build_object('result', 'ok');
    when 'oidc_reserve', 'oidc_delivered' then
      if p_player is null then return jsonb_build_object('result', 'skip'); end if;
      perform pg_advisory_xact_lock(hashtextextended(p_player::text, 127));
      target := madzone.telegram_identity_chat(p_player);
      if target is null or exists (
        select 1 from madzone.telegram_login_attempts where player_id = p_player and welcome_suppressed
      ) or exists (
        select 1 from madzone.telegram_connections c where (c.chat_id = target and c.player_id <> p_player)
          or (c.player_id = p_player and c.reachable)
      ) then return jsonb_build_object('result', 'skip'); end if;
      if p_action = 'oidc_reserve' then
        insert into madzone.telegram_login_attempts as previous (player_id, attempted_at)
          values (p_player, statement_timestamp())
          on conflict (player_id) do update set attempted_at = excluded.attempted_at
            where previous.attempted_at < statement_timestamp() - interval '1 minute';
        if not found then return jsonb_build_object('result', 'skip'); end if;
        return jsonb_build_object('result', 'ok', 'chat', target::text);
      end if;
      if p_chat is distinct from target then return jsonb_build_object('result', 'skip'); end if;
      begin
        insert into madzone.telegram_connections (player_id, chat_id, label)
          values (p_player, target, left(p_label, 64))
          on conflict (player_id) do update set chat_id = excluded.chat_id, label = excluded.label,
            reachable = true, checked_at = excluded.checked_at;
      exception when unique_violation then
        return jsonb_build_object('result', 'conflict');
      end;
      delete from madzone.telegram_pairings where player_id = p_player;
      return jsonb_build_object('result', 'ok');
    else raise exception 'invalid_action';
  end case;
end;
$$;

create function public.telegram_bot_event(p_action text, p_hash text default null, p_chat bigint default null,
  p_label text default null, p_player uuid default null, p_at timestamptz default null)
returns jsonb language sql set search_path = ''
as $$ select madzone.telegram_bot_event(p_action, p_hash, p_chat, p_label, p_player, p_at); $$;

create function madzone.telegram_team_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    not exists (select 1 from madzone.telegram_team_rule)
    or exists (
      select 1 from madzone.telegram_connections c where c.player_id = (select auth.uid()) and c.reachable
    )
  );
$$;

create function public.telegram_team_allowed() returns boolean
language sql stable set search_path = ''
as $$ select madzone.telegram_team_allowed(); $$;

create or replace function public.create_team(team_name text) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  if not madzone.telegram_team_allowed() then raise exception 'telegram_required'; end if;
  perform madzone.create_team(team_name);
end;
$$;

create or replace function public.answer_team_invite(invite_id uuid, accept_invite boolean) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  if accept_invite and not madzone.telegram_team_allowed() then raise exception 'telegram_required'; end if;
  perform madzone.answer_team_invite(invite_id, accept_invite);
end;
$$;

revoke execute on function madzone.telegram_identity_chat(uuid), madzone.player_telegram(text, text),
  public.player_telegram(text, text), madzone.telegram_bot_event(text, text, bigint, text, uuid, timestamptz),
  public.telegram_bot_event(text, text, bigint, text, uuid, timestamptz), madzone.telegram_team_allowed(),
  public.telegram_team_allowed() from public, anon, authenticated;
grant execute on function madzone.player_telegram(text, text), public.player_telegram(text, text),
  madzone.telegram_team_allowed(), public.telegram_team_allowed() to authenticated;
grant usage on schema madzone to service_role;
grant execute on function madzone.telegram_bot_event(text, text, bigint, text, uuid, timestamptz),
  public.telegram_bot_event(text, text, bigint, text, uuid, timestamptz) to service_role;
