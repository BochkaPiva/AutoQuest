create table madzone.telegram_verified_identities (
  identity_id uuid primary key references auth.identities(id) on delete cascade,
  chat_id bigint not null unique check (chat_id between 1 and 4503599627370495)
);

alter table madzone.telegram_verified_identities enable row level security;
revoke all on madzone.telegram_verified_identities from public, anon, authenticated;

create or replace function madzone.telegram_identity_chat(player uuid) returns bigint
language sql stable set search_path = ''
as $$
  select coalesce(verified.chat_id, case when i.identity_data ->> 'id' ~ '^[1-9][0-9]{0,15}$'
    then (i.identity_data ->> 'id')::bigint end)
  from auth.identities i left join madzone.telegram_verified_identities verified on verified.identity_id = i.id
  where i.user_id = player and i.provider = 'custom:telegram'
  limit 1;
$$;

create function madzone.remember_telegram_identity(p_player uuid, p_subject text, p_chat bigint) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare identity_key uuid;
begin
  if p_chat is null or p_chat not between 1 and 4503599627370495 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_player::text, 127));
  select i.id into identity_key from auth.identities i
    where i.user_id = p_player and i.provider = 'custom:telegram' and i.provider_id = p_subject
    for key share;
  if not found or exists (select 1 from madzone.telegram_connections c
    where (c.chat_id = p_chat and c.player_id <> p_player) or (c.player_id = p_player and c.chat_id <> p_chat))
  then return false; end if;

  insert into madzone.telegram_verified_identities (identity_id, chat_id) values (identity_key, p_chat)
  on conflict do nothing;
  return exists (select 1 from madzone.telegram_verified_identities v where v.identity_id = identity_key and v.chat_id = p_chat);
end;
$$;

create function public.remember_telegram_identity(p_player uuid, p_subject text, p_chat bigint) returns boolean
language sql set search_path = ''
as $$ select madzone.remember_telegram_identity(p_player, p_subject, p_chat); $$;

revoke execute on function madzone.remember_telegram_identity(uuid, text, bigint),
  public.remember_telegram_identity(uuid, text, bigint) from public, anon, authenticated;
grant execute on function madzone.remember_telegram_identity(uuid, text, bigint),
  public.remember_telegram_identity(uuid, text, bigint) to service_role;

alter function public.reserve_telegram_start(bigint, bigint, timestamptz) set schema madzone;

create function public.reserve_telegram_start(p_chat bigint, p_update bigint, p_date timestamptz) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  player uuid;
begin
  select i.user_id into player
  from madzone.telegram_verified_identities v join auth.identities i on i.id = v.identity_id
  where v.chat_id = p_chat and i.provider = 'custom:telegram'
    and not exists (select 1 from madzone.telegram_connections c where c.chat_id = p_chat);
  if found and p_date >= statement_timestamp() - interval '10 minutes' then
    perform madzone.telegram_bot_event('oidc_delivered', null, p_chat, null, player, p_date);
  end if;
  return madzone.reserve_telegram_start(p_chat, p_update, p_date);
end;
$$;

revoke execute on function public.reserve_telegram_start(bigint, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_telegram_start(bigint, bigint, timestamptz) to service_role;
