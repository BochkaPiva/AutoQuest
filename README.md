# MADZONE

Публичный URL Supabase и его Publishable key заданы по умолчанию для Production проекта AutoQuest на Vercel. Чтобы заменить их, выставьте вместе `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` в настройках окружения. Для Preview и локального запуска эти переменные задаются отдельно.

MADZONE — мобильная платформа городских автоквестов. Главная, каталог, темы и демо-маршрут работают без внешних сервисов. Для профилей и экипажей нужен Supabase. [Документация проекта](docs/README.md) включает этапы, архитектуру, дизайн-систему и ролевую модель.

## Запуск

Требуется Node.js 24.

```sh
npm ci
npm run dev
```

Откройте [localhost:3000](http://localhost:3000). Проверки проекта:

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

Для разработки с локальной базой запустите `npx supabase@3.5.0 start` при работающем Docker. Возьмите адрес API и publishable key из вывода команды. Письма с одноразовыми кодами появляются в локальном почтовом просмотрщике по адресу из того же вывода.

## Автоматические проверки

GitHub Actions поднимает локальный Supabase из миграций, сверяет типы, прогоняет SQL-сценарий игры и запускает браузерные тесты на сборке Next.js. Письма тестовых игроков попадают в локальный Mailpit.

Для локального прогона укажите адрес, publishable key и `SUPABASE_SECRET_KEY` локального Supabase в переменных процесса. В `TEST_MAILPIT_URL` укажите адрес Mailpit из вывода `npx supabase@3.5.0 status`. Загрузите `supabase/tests/onboarding-fixture.sql` в отдельную тестовую базу и выполните `npm run build`, `npx playwright install chromium` и `npm run test:e2e`. После изменения публичной схемы обновите локальную базу из миграций и выполните `npm run db:types`.

## Подключение Supabase

1. Скопируйте `.env.example` в `.env.local` для локального запуска. На Vercel добавьте нужные значения в переменные проекта.
2. Заполните `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` из раздела **Connect → App Frameworks** или **Settings → API Keys**. Серверное приложение использует Supabase Auth и Data API через HTTPS. Для этого подключение к Postgres по строке DSN не требуется.
3. Примените миграции из `supabase/migrations` в порядке имён файлов. В Supabase CLI 3 подключите тестовый проект через `supabase link --project-ref <project-ref>`. Сначала проверьте список миграций командой `supabase db push --remote --dry-run`, затем примените через `supabase db push --remote`. Session pooler на порту 5432 подходит для прямого доступа к Postgres по IPv4. Схема `madzone` остаётся вне списка Exposed schemas в Data API. [Справка Supabase CLI](https://supabase.com/docs/reference/cli/introduction#supabase-db-push)
4. Укажите адрес приложения в **Authentication → URL Configuration** и добавьте его `/auth/callback` в список разрешённых адресов перенаправления. Укажите тот же origin как `AUTOQUEST_URL`.
5. Для входа по нику задайте серверный `SUPABASE_SECRET_KEY`. Supabase Auth использует штатный пароль и технический адрес, письма для входа не отправляются. Временный маршрут старого почтового входа управляется `LEGACY_EMAIL_SIGN_IN_ENABLED`. [Регистрация и восстановление](docs/auth-and-privacy.md#пароль-восстановление-и-totp)
6. Для Telegram настройте OpenID Connect Login у [@MadzoneShumBot](https://t.me/MadzoneShumBot) и провайдера `custom:telegram` в Supabase. Включайте `TELEGRAM_LOGIN_ENABLED` на Vercel с новым Production-деплоем после того, как Supabase принимает запрос авторизации. [Параметры и порядок проверки](docs/auth-and-privacy.md#выпуск-входа-на-madzonegameru)

### Первый капитан

Игрок входит и сохраняет никнейм. Владелец проекта берёт его UUID из **Authentication → Users** и выдаёт право создать экипаж через SQL Editor. Подставьте UUID игрока вместо значения в примере.

```sql
insert into madzone.team_creators (user_id)
values ('00000000-0000-0000-0000-000000000000')
on conflict (user_id) do nothing;
```

Капитан открывает «Команда», создаёт экипаж и приглашает зарегистрированного игрока по точному нику. Игрок принимает или отклоняет приглашение на той же вкладке.

## Подключение бота

1. Выпустите токен [@MadzoneShumBot](https://t.me/MadzoneShumBot) через BotFather. Если токен оказался в переписке или журнале, отзовите его перед настройкой.
2. Сохраните новый `TELEGRAM_BOT_TOKEN`, отдельное случайное значение `TELEGRAM_WEBHOOK_SECRET` и серверный `SUPABASE_SECRET_KEY` как секреты Vercel. Укажите постоянный HTTPS-адрес деплоя в `AUTOQUEST_URL`. [Настройка входа и допуска в экипаж](docs/telegram-linking.md#включение-на-пилоте)
3. После деплоя укажите те же три значения в локальном `.env.local` и запустите `npm run telegram:webhook -- configure`. Команда сверяет имя бота и подтверждает адрес вебхука. `npm run telegram:webhook` показывает состояние без изменения адреса. Обычный приватный режим Vercel может блокировать вызов Telegram, поэтому вебхук и Mini App должны открываться на выбранном HTTPS-адресе.
4. Напишите `/start` боту в личке. Он предложит открыть демо как Mini App. Вход в профиль из Mini App использует тот же OIDC, что и сайт.

## Деплой

Проект собирается обычным `next build` и запускается через `next start`. Для Vercel импортируйте `BochkaPiva/AutoQuest`, выберите фреймворк Next.js, корневой каталог репозитория и Node.js 24. Начальный деплой работает без переменных: откройте главную, демо и `/api/health`. Подключение Supabase, вебхука и внешних адресов выполняется после получения публичного HTTPS URL.

На другом хостинге установите Node.js 24 и перенесите переменные окружения из `.env.example`. Укажите публичный HTTPS-адрес как `AUTOQUEST_URL` и задайте обе переменные Supabase до сборки. Выполните `npm ci`, `npm run build` и запустите `npm start` как сервис за HTTPS-прокси. Прокси передаёт исходный `Host`, необходимый для проверки адреса входа. На тестовом адресе сначала проверьте `/api/health`, вход, загрузку медиа и вебхук. Если публичный домен изменится, обновите разрешённые адреса входа в Supabase и BotFather и адрес вебхука. Настройки SMTP хранятся в Supabase Auth и используются автоматически при сохранении того же проекта Supabase.

Выпускайте production через pull request в `main` с успешным `verify`. Если нужны миграции, сначала проверьте список миграций и их порядок относительно приложения. Проверки рабочего домена, пробное восстановление и прогон комнаты описаны в [эксплуатации](docs/operations-readiness.md).
