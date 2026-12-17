# SplitFlow

Учебное веб-приложение для совместного учёта расходов. Начальный этап включает русскую стартовую страницу и расчёт долей, балансов и взаиморасчётов.

## Локальный запуск

Нужны Node.js 24 и npm. Установите зависимости по `package-lock.json` и запустите сервер разработки.

```powershell
npm ci
npm run dev
```

Откройте [http://localhost:3000](http://localhost:3000). Для стартовой страницы и финансовых тестов достаточно локального Node.js.

При подключении Supabase скопируйте `.env.example` в `.env.local` и заполните `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` из панели Connect. Используйте публичный ключ проекта. Подключение авторизации, обновление сессий и миграции базы запланированы в SF-03.

## Проверки перед pull request

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run test:watch` перезапускает модульные тесты при изменениях. После сборки выполните `npm start`, чтобы проверить production-сервер локально.

## Где работать

| Путь | Назначение |
|---|---|
| `app/` | Маршруты Next.js и общий макет |
| `lib/domain/` | Финансовые функции и модульные тесты |
| `lib/supabase/` | Клиенты Supabase для браузера и сервера |
| `docs/` | Требования, архитектура, решения, задачи и тест-план |

Перед изменениями прочитайте [инструкции репозитория](AGENTS.md), [требования](docs/PRD.md) и [архитектуру](docs/TECH.md). Порядок работ и ответственность разработчиков описаны в [бэклоге](docs/BACKLOG.md).

## Финансовые функции

Все суммы передаются в целых копейках. В примере A платит 100 ₽ за троих участников.

```ts
import { calculateBalances, splitEqually, suggestSettlements } from "@/lib/domain/finance";

const memberIds = ["A", "B", "C"];
const amountMinor = 10_000;
const splits = splitEqually(amountMinor, memberIds);
const balances = calculateBalances(memberIds, [
  { payerId: "A", amountMinor, splits },
]);
const transfers = suggestSettlements(balances);
```

`splitEqually` распределяет остаток в порядке идентификаторов. `calculateBalances` принимает уже записанные доли и возвраты, поэтому вступление нового участника сохраняет историю. Для диаграммы расходов можно взять `paidMinor` из балансов. `suggestSettlements` возвращает рекомендации в форме `{ fromUserId, toUserId, amountMinor }`.

Основа приложения собрана из [официального шаблона Next.js + Supabase](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs).
