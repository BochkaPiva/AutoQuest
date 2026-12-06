# MADZONE

Мобильный каркас городских автоквестов в репозитории AutoQuest. Стартовая страница, каталог, серверный демо-маршрут и темы работают локально. [Документация проекта](docs/README.md) включает этапы, архитектуру, дизайн-систему и ролевую модель.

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

## Подключение Supabase

1. Скопируйте `.env.example` в `.env.local` для локального запуска. На Vercel добавьте нужные значения в переменные проекта.
2. Заполните `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` из раздела **Connect → App Frameworks** или **Settings → API Keys**. Серверное приложение использует Supabase Auth и Data API через HTTPS. Для этого подключение к Postgres по строке DSN не требуется.
3. Примените миграцию профилей из `supabase/migrations` к тестовой базе. Прямой доступ к Postgres для CLI или psql можно настроить через Session pooler на порту 5432, если локальная сеть использует IPv4.
4. Укажите адрес приложения в **Authentication → URL Configuration** и добавьте его `/auth/callback` в список разрешённых адресов перенаправления. Укажите тот же origin как `AUTOQUEST_URL`.
5. Для почтового входа включите Email и добавьте `{{ .Token }}` в шаблон Magic Link, чтобы письмо содержало код. Для публичной регистрации настройте собственный SMTP.
6. Для теста входа через Telegram включите Login Widget у [@MadzoneShumBot](https://t.me/MadzoneShumBot) в BotFather. Укажите callback Supabase `https://<project-ref>.supabase.co/auth/v1/callback` среди разрешённых адресов. Создайте OIDC-провайдера `custom:telegram` с issuer `https://oauth.telegram.org`, scopes `openid`, `profile` и параметром `email_optional: true`, затем выставьте `TELEGRAM_LOGIN_ENABLED=true`. Эта конфигурация использует отдельные Client ID и Client Secret из BotFather.

## Подключение бота

1. Выпустите токен [@MadzoneShumBot](https://t.me/MadzoneShumBot) через BotFather. Если токен оказался в переписке или журнале, отзовите его перед настройкой.
2. Сохраните новый `TELEGRAM_BOT_TOKEN` и отдельное случайное значение `TELEGRAM_WEBHOOK_SECRET` как серверные секреты Vercel. Укажите постоянный HTTPS-адрес деплоя в `AUTOQUEST_URL`.
3. После деплоя укажите те же три значения в локальном `.env.local` и запустите `npm run telegram:webhook -- configure`. Команда сверяет имя бота и подтверждает адрес вебхука. `npm run telegram:webhook` показывает состояние без изменения адреса. Обычный приватный режим Vercel может блокировать вызов Telegram, поэтому вебхук и Mini App должны открываться на выбранном HTTPS-адресе.
4. Напишите `/start` боту в личке. Он предложит открыть демо как Mini App. Вход в профиль из Mini App использует тот же OIDC, что и сайт.

## Деплой

Проект собирается обычным `next build` и запускается через `next start`. Для Vercel импортируйте `BochkaPiva/AutoQuest`, выберите фреймворк Next.js, корневой каталог репозитория и Node.js 24. Начальный деплой работает без переменных: откройте главную, демо и `/api/health`. Подключение Supabase, вебхука и внешних адресов выполняется после получения публичного HTTPS URL.
