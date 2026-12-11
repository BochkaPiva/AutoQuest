create or replace function madzone.admin_mfa_factor(p_fresh boolean) returns uuid
language sql stable set search_path = '' as $$
  select f.id from auth.sessions s
  join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id and f.factor_type = 'totp' and f.status = 'verified'
  where s.user_id = (select auth.uid())
    and s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.aal = 'aal2' and auth.jwt()->>'aal' = 'aal2'
    and (s.not_after is null or s.not_after > statement_timestamp())
    and (not p_fresh or exists (select 1 from auth.mfa_amr_claims a where a.session_id = s.id
      and a.authentication_method = 'totp' and a.updated_at >= statement_timestamp() - interval '30 minutes'));
$$;
