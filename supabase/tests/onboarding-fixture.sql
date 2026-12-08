-- Apply only to the local Supabase test database.
insert into madzone.entry_documents (kind, version, title, body, is_current)
values
  ('rules', 'e2e', 'Правила сообщества', 'Правила для тестового игрока.', true),
  ('consent', 'e2e', 'Согласие на обработку персональных данных', 'Согласие для тестового игрока.', true)
on conflict (kind, version) do nothing;
