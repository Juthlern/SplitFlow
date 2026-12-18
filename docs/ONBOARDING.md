# Подключение второго разработчика

## Доступ и первый запуск

1. Владелец добавляет ваш GitHub-аккаунт как collaborator в приватный репозиторий SplitFlow. Примите приглашение в своём аккаунте и используйте его для Git.
2. Установите Git и Node.js 24 с npm. Клонируйте репозиторий и перейдите на `main`.

   ```powershell
   git clone https://github.com/Juthlern/SplitFlow.git
   Set-Location SplitFlow
   git switch main
   npm ci
   Copy-Item .env.example .env.local
   npm run dev
   ```

3. Откройте [локальное приложение](http://localhost:3000). Для работы с авторизованными экранами получите у владельца URL и publishable key согласованного тестового проекта Supabase и запишите их в `.env.local` как `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Доступ к панели Supabase согласуйте отдельно, если он нужен для задачи.
4. Оставьте `APP_ORIGIN=http://localhost:3000` и `AI_PROVIDER=mock`. Пользуйтесь выделенными тестовыми аккаунтами и вымышленными расходами. Сценарий локальной проверки почты через Mailpit и ограничения облачной регистрации описаны в [тест-плане](TEST_PLAN.md#sf-03-integration-checks).

Храните `.env.local`, пароли, фикстуры с учётными данными и сертификаты вне Git. Личный ключ GigaChat, ключ серверных RPC и Supabase service-role key для обычной разработки не требуются.

## Рабочий процесс

1. Прочитайте [AGENTS.md](../AGENTS.md), [PRD](PRD.md), [архитектуру](TECH.md) и [бэклог](BACKLOG.md). Согласуйте одну задачу и область изменений. Первая предложенная область для разработчика B — дизайн-ревью оболочки, дашборда и AI-экранов.
2. Обновите `main` через `git pull --ff-only` и создайте ветку через `git switch -c codex/<task>`, подставив имя задачи. Договоритесь заранее, если изменения затрагивают общие файлы, контракты или миграции Supabase.
3. Выполните `npm run lint`, `npm run typecheck`, `npm test` и `npm run build`. Отправьте рабочую ветку и откройте черновик pull request в `main`. Укажите проверенные сценарии и открытые вопросы в описании.
4. Проверьте результат GitHub Actions вместе с ревьюером. Интеграцию с Vercel и тестирование внешнего URL координирует владелец проекта. [Условия Vercel Hobby для приватного репозитория](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)

Production доступен по адресу [split-flow-zeta.vercel.app](https://split-flow-zeta.vercel.app). Для пилота предусмотрен [Google OAuth](GOOGLE_OAUTH.md), который владелец должен настроить и проверить. До этого используйте согласованные тестовые аккаунты. План пилота и критерии приёмки описаны в [TEST_PLAN.md](TEST_PLAN.md#checkpoint-06b--production-and-pilot).
