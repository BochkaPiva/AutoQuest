-- These milestones use confirmed lifetime totals. No extra event, XP or permission is created.
create function madzone.shard_medal(id text, stats jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case id
    when 'tempo-change' then (stats->>'classicFinishes')::int >= 1 and (stats->>'sprintFinishes')::int >= 1
    when 'sync-crew' then (stats->>'pairedFinishes')::int >= 10
    when 'clean-master' then (stats->>'cleanFinishes')::int >= 25
    when 'distance' then (stats->>'finishes')::int >= 25
    when 'last-stop' then (stats->>'finishes')::int >= 50
    when 'century' then (stats->>'finishes')::int >= 100
    when 'prize-run' then (stats->>'podiums')::int >= 5
    when 'steady-podium' then (stats->>'podiums')::int >= 15
    when 'pedestal' then (stats->>'podiums')::int >= 30
    when 'city-elite' then (stats->>'podiums')::int >= 60
    when 'hat-trick' then (stats->>'wins')::int >= 3
    when 'pacesetter' then (stats->>'wins')::int >= 7
    when 'front-runner' then (stats->>'wins')::int >= 15
    when 'champion' then (stats->>'wins')::int >= 30
    when 'no-shortcuts' then (stats->>'cleanFinishes')::int >= 3
    when 'true-line' then (stats->>'cleanFinishes')::int >= 7
    when 'clear-run' then (stats->>'cleanFinishes')::int >= 15
    when 'in-tune' then (stats->>'pairedFinishes')::int >= 3
    when 'click-team' then (stats->>'pairedFinishes')::int >= 6
    when 'resonance' then (stats->>'pairedFinishes')::int >= 20
    when 'seat-swap' then (stats->>'guestFinishes')::int >= 3
    when 'friendly' then (stats->>'guestFinishes')::int >= 5
    when 'road-friend' then (stats->>'guestFinishes')::int >= 10
    when 'welcome' then (stats->>'guestFinishes')::int >= 20
    when 'landmark' then (stats->>'classicFinishes')::int >= 5
    when 'old-school' then (stats->>'classicFinishes')::int >= 25
    when 'classic-legend' then (stats->>'classicFinishes')::int >= 50
    when 'dash' then (stats->>'sprintFinishes')::int >= 5
    when 'full-throttle' then (stats->>'sprintFinishes')::int >= 25
    when 'lightning' then (stats->>'sprintFinishes')::int >= 50
    else false end, false);
$$;
revoke all on function madzone.shard_medal(text,jsonb) from public, anon, authenticated;

create or replace function madzone.visible_look(p_look madzone.player_looks, p_stats jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'accent', case
      when p_look.accent = 'pearl' and (p_stats->>'cleanFinishes')::int >= 1 then 'pearl'
      when p_look.accent in ('ice','iris','rose','amber') and (p_stats->>'finishes')::int >= 1 then p_look.accent
      else 'lime' end,
    'backdrop', case
      when p_look.backdrop = 'radio' and (p_stats->>'riddles')::int >= 1 then 'radio'
      when p_look.backdrop = 'track' and (p_stats->>'codes')::int >= 1 then 'track'
      when p_look.backdrop in ('city','aurora','pulse','orbit','facets','eclipse') then p_look.backdrop
      when p_look.backdrop = 'zero' and extras->>'oldGuard'='1' then 'zero'
      when p_look.backdrop = 'apex' and madzone.shard_medal('tempo-change',p_stats) then 'apex'
      when p_look.backdrop = 'duet' and madzone.shard_medal('sync-crew',p_stats) then 'duet'
      when p_look.backdrop = 'polar' and madzone.shard_medal('clean-master',p_stats) then 'polar'
      when p_look.backdrop in ('radar','prism') and extras->>'adminThemes' = '1' then p_look.backdrop
      else 'plain' end,
    'pins', array(select id from unnest(p_look.pins) with ordinality pin(id, pos)
      where madzone.allowed_profile_medal(id, p_stats) or madzone.shard_medal(id, p_stats)
         or (id='old-guard' and extras->>'oldGuard'='1')
      order by pos)
  ) from (select madzone.profile_extras(p_look.player_id) as extras) permission;
$$;
