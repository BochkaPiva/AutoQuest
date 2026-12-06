<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## MADZONE

Начинай изменения с [документации проекта](docs/README.md). Для интерфейса сверяйся с [DESIGN.md](DESIGN.md) и хранящимся в репозитории [брендбуком](docs/brand/reference.png). Учитывай состояние на телефоне и вне зависимости от темы.

Записывай пользовательский сценарий и критерии проверки в [этапы](docs/stages.md). После прототипа или реализации укажи, что сделано, как проверено и где остались ограничения. Правила города и админского доступа сверяй с [ролевой моделью](docs/roles-and-security.md).

Веди новую функцию по реальному сценарию от входа до результата. Проверяй ближайшие переходы, доступ разных ролей, потерю связи и повтор действий. Исправляй выявленные пробелы в рамках этого сценария сразу.
