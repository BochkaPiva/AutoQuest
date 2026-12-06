-- Bind $1 to the ID of an existing test game with no route.
with route as (
  insert into madzone.game_routes (game_id, duration_minutes)
  values ($1::uuid, 90)
  returning game_id
),
stages as (
  insert into madzone.game_stages (game_id, position, title, task, photo, hint, hint_delay_seconds)
  select route.game_id, stage.position, stage.title, stage.task, stage.photo, stage.hint, stage.hint_delay
  from route cross join (values
    (1, 'Сигнал платформы', 'На стенде три таблички. Найдите коды под символами трёх сигналов: линия, круг и стрелка.',
      '/images/announcement-night.webp', 'Читайте метки слева направо. Начните со знака линии.', 25),
    (2, 'Пульт связи', 'На схеме два открытых канала. Код с резервной панели принесёт бонус.',
      '/images/factory-7.webp', 'Резервная панель помечена буквой R.', 45)
  ) stage(position, title, task, photo, hint, hint_delay)
  returning game_id, position
)
insert into madzone.game_codes (game_id, stage_position, code, is_bonus)
select stage.game_id, stage.position, token.code, token.is_bonus
from (values
  (1, 'L1NE7', false), (1, 'R0UND', false), (1, 'ARW05', false),
  (2, 'CH1A7', false), (2, 'CH2B8', false), (2, 'RSV05', true)
) token(position, code, is_bonus)
join stages stage on stage.position = token.position;
