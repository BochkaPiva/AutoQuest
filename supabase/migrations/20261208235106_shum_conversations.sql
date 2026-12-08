create table madzone.telegram_starts (
  chat_id bigint primary key check (chat_id > 0),
  update_id bigint not null,
  requested_at timestamptz not null,
  attempted_at timestamptz not null default statement_timestamp(),
  replied boolean not null default false,
  introduced boolean not null default false
);

create table madzone.telegram_club_welcomes (
  player_id uuid primary key references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default statement_timestamp(),
  delivered_at timestamptz
);

alter table madzone.telegram_starts enable row level security;
alter table madzone.telegram_club_welcomes enable row level security;
revoke all on madzone.telegram_starts, madzone.telegram_club_welcomes from public, anon, authenticated;

insert into madzone.telegram_club_welcomes (player_id, delivered_at)
select player_id, min(delivered_at)
from madzone.telegram_city_welcomes
where delivered_at is not null
group by player_id;

create function public.reserve_telegram_start(p_chat bigint, p_update bigint, p_date timestamptz) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  visit madzone.telegram_starts;
  player record;
  active_game uuid;
begin
  insert into madzone.telegram_starts as previous (chat_id, update_id, requested_at)
  values (p_chat, p_update, p_date)
  on conflict (chat_id) do update set
    update_id = excluded.update_id, requested_at = excluded.requested_at,
    attempted_at = statement_timestamp(), replied = false
  where ((previous.requested_at, previous.update_id) < (excluded.requested_at, excluded.update_id)
      and (previous.replied or previous.attempted_at <= statement_timestamp() - interval '12 seconds'))
    or (previous.update_id = p_update and not previous.replied
      and previous.attempted_at <= statement_timestamp() - interval '12 seconds')
  returning * into visit;
  if not found then
    return jsonb_build_object('state', case when exists (
      select 1 from madzone.telegram_starts where chat_id = p_chat and not replied
        and (requested_at, update_id) <= (p_date, p_update)
    ) then 'busy' else 'duplicate' end);
  end if;

  select c.player_id, p.nickname, p.home_city into player
  from madzone.telegram_connections c left join public.profiles p on p.id = c.player_id
  where c.chat_id = p_chat;
  if not found then return jsonb_build_object('state', case when visit.introduced then 'visitor' else 'new' end); end if;
  if player.nickname is null or player.home_city is null then return jsonb_build_object('state', 'setup'); end if;

  select g.id into active_game
  from madzone.game_starters member
  join madzone.games g on g.id = member.game_id and g.published
  join lateral madzone.game_clock(g.id, statement_timestamp()) clock on clock.phase in ('active', 'paused')
  left join madzone.room_progress progress on progress.game_id = g.id and progress.team_id = member.team_id
  where member.player_id = player.player_id and progress.finished_at is null
    and exists (select 1 from madzone.game_stages where game_id = g.id)
    and not exists (select 1 from madzone.game_disqualifications
      where game_id = g.id and team_id = member.team_id)
  order by g.starts_at desc, g.id
  limit 1;

  return jsonb_build_object('state', 'player', 'player', player.player_id, 'nickname', player.nickname, 'game', active_game);
end;
$$;

create function public.finish_telegram_start(p_chat bigint, p_update bigint, p_intro boolean) returns void
language sql security definer set search_path = ''
as $$
  update madzone.telegram_starts set replied = true, introduced = introduced or p_intro
  where chat_id = p_chat and update_id = p_update;
$$;

create function public.reserve_telegram_onboarding(p_player uuid, p_cities text[]) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  target record;
  club boolean;
  invite jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_player::text, 127));
  select p.nickname, ct.slug, ct.name, c.chat_id into target
  from public.profiles p join madzone.cities ct on ct.slug = p.home_city
  join madzone.telegram_connections c on c.player_id = p.id and c.reachable
  where p.id = p_player and p.nickname is not null;
  if not found then return null; end if;

  insert into madzone.telegram_club_welcomes as previous (player_id) values (p_player)
  on conflict (player_id) do update set attempted_at = excluded.attempted_at
  where previous.delivered_at is null and previous.attempted_at <= statement_timestamp() - interval '1 minute';
  club := found;
  if not club and exists (select 1 from madzone.telegram_club_welcomes
    where player_id = p_player and delivered_at is null) then return null; end if;

  invite := public.reserve_telegram_city_welcome(p_player, p_cities);
  if not club and invite is null then return null; end if;
  return jsonb_build_object('chat', target.chat_id::text, 'nickname', target.nickname, 'city', target.slug,
    'name', target.name, 'club', club, 'invite', invite is not null);
end;
$$;

create function public.finish_telegram_onboarding(p_player uuid, p_club boolean, p_city text default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_club then
    update madzone.telegram_club_welcomes set delivered_at = statement_timestamp()
    where player_id = p_player and delivered_at is null;
  end if;
  if p_city is not null then perform public.finish_telegram_city_welcome(p_player, p_city); end if;
end;
$$;

revoke execute on function public.reserve_telegram_start(bigint, bigint, timestamptz),
  public.finish_telegram_start(bigint, bigint, boolean), public.reserve_telegram_onboarding(uuid, text[]),
  public.finish_telegram_onboarding(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.reserve_telegram_start(bigint, bigint, timestamptz),
  public.finish_telegram_start(bigint, bigint, boolean), public.reserve_telegram_onboarding(uuid, text[]),
  public.finish_telegram_onboarding(uuid, boolean, text) to service_role;
