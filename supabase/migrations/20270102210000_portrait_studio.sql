-- Appearance only. The existing role and achievement checks still own the pins.
alter table madzone.teams drop constraint teams_profile_accent_check,
  add constraint teams_profile_accent_check check (profile_accent in
    ('lime','ice','iris','rose','amber','coral','mint','blue','cherry','lemon','turquoise'));

create or replace function madzone.visible_look(p_look madzone.player_looks, p_stats jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'accent', case
      when p_look.accent in ('mint','coral') then p_look.accent
      when extras->>'adminThemes' = '1' and p_look.accent in
        ('ice','iris','rose','amber','pearl','blue','cherry','lemon','turquoise') then p_look.accent
      when p_look.accent = 'pearl' and (p_stats->>'cleanFinishes')::int >= 1 then 'pearl'
      when p_look.accent in ('ice','iris','rose','amber','blue','cherry','lemon','turquoise') and (p_stats->>'finishes')::int >= 1 then p_look.accent
      else 'lime' end,
    'backdrop', case
      when extras->>'adminThemes' = '1' and p_look.backdrop in
        ('radio','track','zero','apex','duet','polar','radar','prism') then p_look.backdrop
      when p_look.backdrop = 'radio' and (p_stats->>'riddles')::int >= 1 then 'radio'
      when p_look.backdrop = 'track' and (p_stats->>'codes')::int >= 1 then 'track'
      when p_look.backdrop in ('city','aurora','pulse','orbit','facets','eclipse') then p_look.backdrop
      when p_look.backdrop = 'zero' and extras->>'oldGuard'='1' then 'zero'
      when p_look.backdrop = 'apex' and madzone.shard_medal('tempo-change',p_stats) then 'apex'
      when p_look.backdrop = 'duet' and madzone.shard_medal('sync-crew',p_stats) then 'duet'
      when p_look.backdrop = 'polar' and madzone.shard_medal('clean-master',p_stats) then 'polar'
      else 'plain' end,
    'pins', array(select id from unnest(p_look.pins) with ordinality pin(id, pos)
      where madzone.allowed_profile_medal(id, p_stats) or madzone.shard_medal(id, p_stats)
         or (id='old-guard' and extras->>'oldGuard'='1')
      order by pos)
  ) from (select madzone.profile_extras(p_look.player_id) as extras) permission;
$$;
