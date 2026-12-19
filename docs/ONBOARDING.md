# Подключение второго разработчика

## 1. Доступ и ветка для ревью

Примите приглашение collaborator с правами Write в приватный [Juthlern/SplitFlow](https://github.com/Juthlern/SplitFlow). Работайте через собственный GitHub-аккаунт. Установите Git, Node.js 24 и npm. Для локального стенда дополнительно нужны PowerShell 7 и Docker Desktop с Linux engine (WSL 2).

```powershell
git clone https://github.com/Juthlern/SplitFlow.git
Set-Location SplitFlow
git fetch origin
git switch --track origin/codex/checkpoint-07-defense-readiness
```

Это ветка ревью Checkpoint 07, которая содержит также подготовку Google OAuth и автономный Supabase. `main` соответствует действующему развёртыванию и будет обновлён только после решения владельца. Прочитайте [AGENTS.md](../AGENTS.md), [PRD](PRD.md), [архитектуру](TECH.md), [решения](DECISIONS.md) и [бэклог](BACKLOG.md).

## 2. Запуск и окружение

**Рекомендуемый вариант для разработки с данными** — настоящий локальный Supabase и синтетические аккаунты. Настройте выделенное правило Windows Firewall из [DEFENSE.md](DEFENSE.md) и запустите Docker Desktop, затем:

```powershell
pwsh -NoProfile -File scripts/defense.ps1 Prepare
pwsh -NoProfile -File scripts/defense.ps1 Start
```

Откройте [127.0.0.1:3000](http://127.0.0.1:3000). Скрипт создаёт локальные ключи окружения и пользовательские данные отдельно от облака. Сгенерированные логины и пароли лежат на вашем компьютере в `.defense/accounts.json`. Для сквозного теста откройте второй PowerShell и запустите `pwsh -NoProfile -File scripts/defense.ps1 Check`. Завершите Next через Ctrl+C и выполните `pwsh -NoProfile -File scripts/defense.ps1 Stop` для остановки базы с сохранением данных.

**Обычная разработка интерфейса** с согласованным тестовым Supabase:

```powershell
npm ci
Copy-Item .env.example .env.local
```

Перед запуском заполните файл `.env.local`:

| Переменная | Значение |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL согласованного тестового Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key этого проекта |
| `APP_ORIGIN` | `http://localhost:3000` |
| `AI_PROVIDER` | `mock` |
| `GOOGLE_OAUTH_ENABLED` | `false` до согласованной настройки |
| `REPORTING_TIME_ZONE` | `UTC` |

Выполните `npm run dev` и откройте [localhost:3000](http://localhost:3000). Для проверки защищённых экранов используйте выделенные тестовые аккаунты с вымышленными расходами. Доступ к облачной панели и тестовым аккаунтам согласуйте с владельцем отдельно. Для базового UI и модульных тестов Supabase можно оставить незаполненным.

Не добавляйте `.env.local`, содержимое `.defense`, фикстуры с паролями, пользовательские записи, токены или сертификаты в Git. Используйте публичный ключ Supabase для пользовательских запросов. Личные учётные данные GigaChat, AI runtime key и Supabase service-role key не требуются. Ключ Google OAuth хранится у Supabase Auth после настройки владельцем и не нужен разработчику.

## 3. Проверки и Git

Перед изменениями согласуйте одну задачу и базовую ветку с владельцем. Для работы от текущего согласованного `main`:

```powershell
git switch main
git pull --ff-only origin main
git switch -c codex/sf-XX-korotkoe-nazvanie
```

Если задача зависит от Checkpoint 07 до merge, владелец может согласовать отдельную ветку от опубликованной ветки ревью. Координируйте изменения общих компонентов, контрактов и особенно миграций. Историю чужой работы и `main` не переписывайте.

```powershell
npm run lint
npm run typecheck
npm test
npm run build
git status --short
git diff --check
```

Добавляйте в коммит конкретные файлы после проверки diff. Отправьте собственную ветку и откройте **черновой PR** в согласованную базовую ветку. В описании укажите задачу, фактические тесты, скриншоты для UI и известные ограничения. CI выполнит четыре проверки на Node.js 24 без внешнего AI и реальных секретов. Merge, публикацию публичного Git, миграции облака, настройки Vercel и Supabase согласовывает владелец. [Условия Vercel Hobby](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)

## 4. Первый совместный этап

Production доступен по адресу [split-flow-zeta.vercel.app](https://split-flow-zeta.vercel.app). Проверьте автономный стенд и экраны на компьютере и телефоне, зафиксируйте дефекты с шагами воспроизведения. Начните с [приоритетов и критериев в бэклоге](BACKLOG.md#передача-проекта--приоритеты) и [сценария пилота](TEST_PLAN.md#checkpoint-06b--production-and-pilot).

Google OAuth подготовлен локально и выключен до [настройки и согласования](GOOGLE_OAUTH.md). Доставка писем через hosted SMTP и живой многопользовательский GigaChat остаются открытыми задачами. Автономный режим проверялся с ограниченным исходящим HTTP(S) процесса приложения при работающем внешнем подключении компьютера.
