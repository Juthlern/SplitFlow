# Backlog — initial sequence
| ID | Task | Owner | Acceptance |
|---|---|---|---|
| SF-01 | Bootstrap repository, Next/Supabase template, checks | Developer A | local app runs; lint/typecheck/test/build pass; env template; README |
| SF-02 | Pure financial domain + tests | A | PRD examples, rounding, settlement, invalid input, net sum zero |
| SF-03 | Auth, database migrations, group isolation | A | two sessions, cross-group access denied, create/join works |
| SF-04 | App shell, responsive dashboard, forms | B (on joining) | Russian UI, mocked typed data, desktop/mobile |
| SF-05 | Expenses and settlements integration | A | atomic writes, balances and edits correct, RLS checks |
| SF-06 | Dashboard integration and charts | B | real data matches expected finance results |
| SF-07 | Budget and forecast | A | deterministic tests; insufficient data and threshold states |
| SF-08 | AI recommendations and reminders | A | live provider demo with valid aggregates; graceful errors |
| SF-09 | UX for budget and AI | B | readable forecast, editable generated reminder, loading/errors |
| SF-10 | First public deployment | A/B | actual external URL; auth and group flow tested without VPN by a tester |
| SF-11 | User test recruitment and sessions | A/B | 10 distinct real participants; synthetic scenarios, consent, anonymized notes |
| SF-12 | Fix critical defects, regression | A/B | evidence and retests recorded |
| SF-13 | Public Git, tracker, presentation/screencast, demo | A/B | required materials, no secrets, rehearsed 7-min demo |

Start SF-01 and SF-02 while B is absent. Recruit testers immediately. B gets SF-04 using agreed contract, not overlapping files. Use GitHub Issues + Projects, status Todo/In progress/Review/Done. Dates: target deploy Dec 19, testing Dec 20–21, final prep Dec 22 only if deadline allows; confirm exact deadline.

## Bootstrap checkpoint — 2026-12-17

- [x] SF-01. Verified `npm ci`, lint, typecheck, unit tests and production build. The Russian landing page returned HTTP 200 on development and production servers.
- [x] SF-02. 27 unit tests passed for equal shares, recorded splits, group balances, settlements and invalid inputs.
- [x] Confirm the cloud test environment through Supabase MCP and start Checkpoint 02 on the owner's instruction.

Open owner decisions are tracked in [D03](DECISIONS.md).

## Checkpoint 02 — 2026-12-17

- [x] SF-03. Apply versioned schema and permission migrations. All eight public tables have RLS enabled, and warnings 0028/0029 cleared.
- [x] SF-03. Verify password authentication, group creation, membership, invitations, session isolation and direct API denials using two dedicated cloud accounts.
- [x] SF-03. Verify atomic expense creation, amount limits, cross-group foreign keys and automatic RLS on new public tables.
- [x] SF-03. Verify group cleanup after deferring membership checks. Remove the synthetic records and verify that the three local migrations match the cloud history by SHA-256.
- [ ] SF-03. Select an SMTP sender for the hosted pilot, configure the allowed confirmation redirect and complete a real registration with delivery to a controlled test inbox. Hosted Auth rejected the reserved synthetic email and later returned the email send rate limit.
- [ ] Recheck `auth_leaked_password_protection` with active pilot accounts. It appeared during the Auth tests and was absent from the final Advisor run after fixture cleanup. The Auth protection setting was left as configured.
- [x] Review the Checkpoint 02 migrations and access boundaries with the independent auditor.

## Checkpoint 03 — Core Product

- [x] Verify the three Checkpoint 02 migration filenames and SHA-256 checksums against cloud history. Apply and verify the fourth migration.
- [x] SF-04 foundation. Verify the group shell, navigation, group switching and core forms in desktop and mobile Chrome.
- [x] SF-05. Verify expense creation, selective splitting, immutable historical shares after joining, creator-only editing/deletion and return recording through the cloud Data API and browser.
- [x] SF-06 foundation. Verify real totals, balances, members, recent expenses and the payer chart in the overview.
- [ ] Hand off the SF-04/SF-06 interface for design review when developer B joins.
- [ ] Complete the hosted email confirmation test when the owner reopens the email setup.
- [x] SF-07. Monthly budget entry, progress and deterministic forecasts are verified in Checkpoint 04.
- [x] SF-08/SF-09. Select GigaChat and implement the analysis and reminder flows in Checkpoint 05.

## Checkpoint 04 — Budget & Analytics

- [x] Match the four baseline migrations and apply the fifth budget migration. Verify owner upserts, period isolation, member reads, outsider denial and integer constraints in cloud Supabase.
- [x] Verify budget and trend on desktop and mobile, threshold and exceeded states, historical periods, comparisons and exclusion of recorded returns.
- [x] Verify day boundaries and time zones, leap years, rounding, overflow and insufficient data in unit tests. Verify the aggregate AI contract, offline mock and server adapter with a fake transport.
## Checkpoint 05 — AI Assistant

- [x] SF-08. Verify real GigaChat-2 OAuth, model discovery and inference on synthetic data. The direct smoke and browser request each used 439 tokens.
- [x] SF-08. Verify the group boundary, server transport key, atomic quota exhaustion, shared concurrency, cache isolation and statistical fallback.
- [x] SF-09. Verify the budget explanation, recommendations, three editable reminder tones, exact local debt amount and clipboard on desktop and mobile Chrome.
- [x] Checkpoint 05 review correction. Verify GigaChat reminder wording in a synthetic group, exact local personalization, shared quotas, template fallback and visible source.
- [x] Verify the seven versioned migrations against the cloud history. Keep direct access to private AI tables denied and RLS enabled.
- [x] Remove the three synthetic accounts and their test records. Final checks passed with 76 unit tests. Security Advisor reported five informational private-table notices and no warnings after cleanup.
- [ ] Confirm institutional provider access, applicable quota and data terms before any public multi-user use.
- [ ] Hand off the AI screens for design review when developer B joins.
- [ ] Keep the existing hosted email confirmation checkpoint open until the owner reopens email setup.
- [x] Obtain approval for the restricted hosted deployment used for controlled synthetic tests. Wider live AI access requires separate approval.

## Checkpoint 06A — GitHub and deployment preparation

- [x] Verify checkpoint ancestry and audit existing Git history for secrets, environmental files and personal data. Git author metadata is retained.
- [x] Document the Vercel Node.js setup, Supabase Auth redirects, requirements for GigaChat TLS, and the second developer's workflow.
- [x] Verify lint, typecheck, all 94 unit tests and the build from a clean checkout without local environment files. Use the same checks in [GitHub Actions](https://github.com/Juthlern/SplitFlow/actions/workflows/ci.yml) for `main` and pull requests.
- [x] Invite developer B to the private repository and confirm Write access and shared work. Final visual review remains SF-12.
- [x] Obtain approval for the Vercel import, verify owner deployment on Hobby, canonical URL and exact Auth callback.
- [ ] Verify delivery to a controlled test inbox before opening hosted registration for the pilot.
- [x] Verify TLS and provider egress from Vercel and the approved controlled one-group smoke using personal scope.
- [ ] Confirm institutional access and terms before extending live AI to a wider pilot.

## Checkpoint 06B — Production and authentication

- [x] Confirm Vercel deployment succeeded for baseline `8a4317d`. Owner confirmed the production URL; public landing, login and signup return HTTP 200, guest groups redirect to login and guest insights return 401.
- [x] Verify Supabase Auth email enabled, signup enabled and automatic email confirmation disabled. All 13 application tables have RLS; Advisor reports five informational private-table notices.
- [x] Correct Production `APP_ORIGIN` to `https://split-flow-zeta.vercel.app` and redeploy. Verified 307 redirect from the existing confirmation callback to the correct production origin.
- [ ] SMTP deferred by owner. Configure an approved sender later and verify actual email signup delivery and confirmation.
- [ ] Run authenticated Production flows with disposable synthetic groups and accounts, including mock AI, isolation and mobile screens. Verify external access from a network without VPN.
- [x] Prepare the ten-participant pilot protocol and feedback form in [TEST_PLAN.md](TEST_PLAN.md#checkpoint-06b--production-and-pilot).
- [x] Verify TLS, runtime egress and live GigaChat in one approved synthetic Production group (Checkpoint 09).
- [ ] Obtain institutional live AI credentials and confirm broader access terms before extending to real users.

SF-03 and SF-10 remain open pending their acceptance checks.

### Google OAuth — pilot authorization

- [x] Implement the server OAuth action and callback on both Auth pages, fixed redirect origin, generic errors and removal of Google provider tokens before session persistence.
- [x] Test profile trigger migration locally with the prior seven migrations, Google and email profiles, group membership and RLS across isolated users in a disposable PostgreSQL cluster.
- [x] Pass 119 unit tests, lint, typecheck and production build. Smoke-test both Auth forms and the fixed OAuth failure redirect on a local production server.
- [ ] Owner creates Google Cloud OAuth client in Testing, configures Supabase Google provider and registers exact OAuth callback URLs using [the setup guide](GOOGLE_OAUTH.md).
- [ ] Obtain approval to apply migration and deploy the reviewed feature.
- [ ] Verify real Google sign-in, cancellation, repeat login, two isolated sessions and mobile Production flow; then begin the ten-participant pilot.

## Checkpoint 07 — Defense readiness

- [x] Prepare the dedicated local Supabase stack and apply all eight repository migrations. Verify 13 RLS-enabled app tables and real synthetic Auth sessions.
- [x] Seed the demonstration using authenticated financial RPCs, and verify group, invite, expense, balance, settlement, budget, forecast, mock AI, template reminder and isolation via actual local Next production forms/API.
- [x] Fix AI Origin validation for the local canonical address. Pass lint, typecheck, 121 unit tests and production build.
- [x] Verify cold stop/start rehearsal with cached images and dependencies, and blocked external HTTP(S) in the Node app process. Owner configured and verified dedicated Windows Firewall protection for published ports.
- [x] Document the [defense setup and Cloud.ru feasibility](DEFENSE.md). Registration/grant or balance, Artifact Registry pricing and cloud-to-Supabase connectivity block further Cloud.ru evaluation without owner approval.
- [ ] Optional final hardware check, deferred by owner: complete a physical no-internet/no-VPN cold rehearsal using `Rehearse`.
- [ ] Complete actual pilot sessions and prepare presentation and demo evidence. Hosted email confirmation and real OAuth still await their respective settings.

## Передача проекта — приоритеты

Предлагаемое распределение между разработчиком A (владелец) и B (Lizaswer). Владельцы задач подтверждаются в команде. Состояние [GitHub Issues](https://github.com/Juthlern/SplitFlow/issues) актуализировано при Checkpoint 10 без изменения ответственных.

| Приоритет | Задача | Предложенный ответственный | Критерий готовности |
|---|---|---|---|
| P0 | Ревью Checkpoint 07 и доступ B | A + B | Приглашение Write принято, ветка клонирована, CI зелёный, B самостоятельно запустил локальный стенд, замечания PR обработаны, merge согласован. |
| P0 | SF-03 — авторизация для пилота | A | Настроены Google OAuth, точные callbacks и тестовый доступ; новая миграция применена после согласования; вход, выход, повторный вход и изоляция двух сессий проверены. Отдельно остаётся доставка hosted email при доступном SMTP. |
| P0 | SF-10 — доступный Production | A | После согласованного merge и развёртывания успешно проверены канонический URL, регистрация/вход, группы и mock AI из сети тестировщика без VPN. |
| P1 | SF-04/SF-06/SF-09, UX-ревью | B | Согласованы дизайн и ответственность за компоненты; на телефоне/ПК проверены формы, навигация, бюджет, диаграммы, состояния ошибок и AI. Критичные дефекты заведены в SF-12. |
| P1 | SF-11 — пилот | B, A помогает | Не менее 10 реальных участников прошли сценарии, собраны согласие, обезличенная обратная связь, доля успешных заданий и список дефектов. Синтетические аккаунты сами по себе не считаются участниками. |
| P1 | SF-12 — регрессия | A + B | Исправлены блокирующие дефекты пилота, повторены сценарии и четыре проверки CI, записаны доказательства. |
| P1 | SF-13 — защита и материалы | B — оформление; A — техническое демо | Готовы презентация, скринкаст, трекер, инструкция автономного стенда и 7-минутная репетиция. Публичность Git согласуется отдельно после финального аудита. |
| P2 | Живой AI в Production | A | Получен разрешённый учебный доступ GigaChat, проверены TLS, квоты и обезличенный контекст. Есть подтверждённая реальная демонстрация; mock остаётся для защиты. |
| P2 | Дополнительный Cloud.ru | A | Только после согласования регистрации, квот и Registry подтверждены стоимость и серверный доступ к Supabase. Для текущей защиты используется локальный стенд. |

Ближайшие действия: B проверяет UI и готовит материалы пилота; A координирует Google/Supabase и deployment после одобрения; затем совместно выполняются SF-11 и SF-12. SMTP, учебный AI и Cloud.ru не блокируют работу с автономным стендом.

- [x] Prepare onboarding and proposed responsibilities with explicit acceptance criteria.
- [x] Make Google OAuth opt-in and verify the ordinary email/password and protected route behavior locally (125 unit tests and production build).
- [x] Publish and review Checkpoint 07; PR #14 merged in `465e3e2`. Developer B has confirmed Write access.
- [x] Review incoming invitation copy change `34ca12a`, fix status markup and fallback feedback, verify release code, cloud schema compatibility and local regression. Record the owner release verification in [TEST_PLAN.md](TEST_PLAN.md#production-release-verification--main-after-34ca12a).
- [ ] Complete external Production acceptance (SF-10), including sign-in and group flow from a tester's no-VPN network.

## Checkpoint 09 — Production GigaChat

- [x] Review incoming commits `543c349` and `22272b1`, preserve their authorship and confirm compatibility with the deployed AI RPC and RLS.
- [x] Prepare the isolated GigaChat TLS adapter, a separate local Production key and matching SQL. Document [configuration, approval and rollback](PRODUCTION_GIGACHAT.md).
- [x] Confirm Vercel runtime connectivity to both endpoints using a credential-free Preview (Node 24.24.0, iad1; OAuth 405 and API 401 with verified TLS).
- [x] Owner selects one synthetic group, confirms the personal scope for controlled tests and authorizes Production deployment and key rotation. Restricted configuration and rotation verified.
- [x] Verify live Production GigaChat analysis, cache hit without quota increment, shared usage counters and reserve-mode analysis/template reminder on synthetic data.
- [x] Implement privacy-preserving reminder fallback diagnostics and align the prompt with the strict validator. Verify the release locally without model requests.
- [x] Deploy the diagnostics release and run one separately approved live reminder. The safe Production event confirms a missing exact name placeholder (`nameCount=0`, `amountCount=1`); the validator returned the template. The shared counter increased exactly once (3 → 4), with no active leases.
- [x] Implement the owner-approved server-owned template. Validate anonymous model wording without placeholders, construct a tone-specific template with both required fields, validate the full template and substitute locally. Pass 166 unit tests and all release checks.
- [x] Publish the server-template release `f736f23` and perform one separately approved live neutral reminder. Production displayed GigaChat as the source, the synthetic debtor and exact amount matched the independent ledger calculation, counters increased 4 → 5 and the analysis cache was preserved.
- [ ] Complete hosted cross-group isolation and public pilot acceptance. Keep email/Google acceptance open.

## Checkpoint 10 — MVP Feature Freeze

Проверенный функциональный коммит — `f736f23`. Коммит `9c00be7` фиксирует
успешный Production smoke. Тег выпуска — `v0.1.0-mvp`, снимок текущего кода и
документации. После заморозки допускаются согласованные блокирующие исправления,
регрессия, настройка доступов и подготовка материалов защиты.

### Реализованные функции

| Задачи | Результат |
|---|---|
| [SF-01](https://github.com/Juthlern/SplitFlow/issues/1), [SF-02](https://github.com/Juthlern/SplitFlow/issues/2) | Next.js/TypeScript, Supabase, npm, GitHub CI, детерминированное финансовое ядро в целых копейках, равные доли, округление, балансы и предложения по возвратам. |
| [SF-03](https://github.com/Juthlern/SplitFlow/issues/3) (частично) | Email/password, сессии, профили, защищённые маршруты, группы, принадлежность, приглашения с истечением и отзывом, RLS. Google OAuth реализован с опциональным включением. Hosted подтверждение почты, настройка OAuth и внешняя приёмка остаются открыты. |
| [SF-04](https://github.com/Juthlern/SplitFlow/issues/4)–[SF-06](https://github.com/Juthlern/SplitFlow/issues/6) | Русский адаптивный интерфейс, переключение групп, журнал, атомарное добавление/изменение/удаление расходов, участники разделения, учёт возвратов, дашборд, балансы, диаграммы и история. |
| [SF-07](https://github.com/Juthlern/SplitFlow/issues/7) | Месячный бюджет с правом владельца, остаток, пороги, категории и периоды, накопленный график, дневной лимит и объяснимый прогноз с обработкой недостаточных данных. |
| [SF-08](https://github.com/Juthlern/SplitFlow/issues/8), [SF-09](https://github.com/Juthlern/SplitFlow/issues/9) | Обезличенный AI-анализ, кеш, реальные GigaChat-анализ и напоминание в согласованной синтетической группе, три тона, серверная подстановка точной суммы, редактирование и копирование, резервные статистика/шаблоны, безопасная диагностика. |
| [SF-10](https://github.com/Juthlern/SplitFlow/issues/10) (частично), Checkpoint 07 | Vercel Hobby по HTTPS, рабочий Production, локальный Supabase/Docker-стенд для защиты, синтетические данные, mock AI, Windows-инструкция. Полная внешняя приёмка ещё открыта. |

### Подтверждённое состояние

- Локально повторно прошли lint, typecheck, 166 модульных тестов и production build в mock-режиме. GitHub CI и Vercel успешно приняли функциональный коммит `f736f23`. Действующий Production — [SplitFlow](https://split-flow-zeta.vercel.app).
- Supabase — 7 применённых миграций, 13/13 таблиц с RLS, анонимное чтение закрыто. Восьмая профильная миграция Google OAuth остаётся в репозитории до согласования. Security Advisor — 5 ожидаемых INFO закрытых AI-таблиц, 1 WARN защиты от утёкших паролей.
- Живой анализ, кеширование и живое нейтральное напоминание подтверждены на Production в одной синтетической группе. Квоты 40/5/1 сохраняются. Новые обращения к модели при заморозке не выполнялись.
- Аудит всех Git-ссылок и локальных объектов не обнаружил секретов и запрещённых путей. Приватные локальные файлы окружения, ключи и данные `.defense` исключены. Авторские метаданные Git сохранены. Единственное бинарное изображение соответствует ранее проверенному хэшу.
- GitHub Issues: 8 закрытых (SF-01, SF-02, SF-04–SF-09), 5 открытых (SF-03, SF-10–SF-13). Обновлены критерии и доказательства восьми задач. Доступ API к GitHub Projects требует дополнительного scope `read:project`; наличие отдельной доски не подтверждено.

### Ограничения

- Email: SMTP отложен, отправка и подтверждение письма новым hosted-пользователем не проверены. Google OAuth выключен до согласованной настройки.
- GigaChat: личный доступ разрешён для одной контролируемой синтетической группы. Для других групп доступны статистика и шаблоны; учебные условия широкого многопользовательского использования требуют согласования.
- Полная hosted-регрессия с двумя изолированными сессиями и устройством тестировщика без VPN ещё не подтверждена.
- Автономный стенд проверен при ограничении внешних HTTP(S) в Node и после холодного старта с локальными зависимостями. Физическое отключение интернета остаётся непроверенным.
- Финансовое приложение учитывает факты расходов и возвратов в RUB; реальных переводов и банковской интеграции нет. Прогноз является статистической оценкой.
- Приватность репозитория сохранена. Публичный Git — отдельное согласование владельца после проверки прав на материалы и персональных метаданных.

### До защиты

| Приоритет | Задача | Критерий готовности |
|---|---|---|
| P0 | SF-03 — доступ для тестировщиков | Согласованный способ входа для пилота; проверить реальную регистрацию/подтверждение email либо Google OAuth, если владелец выберет его; не отключать подтверждение email; проверить две сессии. |
| P0 | SF-10 — внешняя приёмка | Реальный тестировщик проходит вход, группу, расходы, долги и AI/fallback с устройства без VPN; записать результат. Сохранить ограниченный текущий AI-доступ до утверждения учебных условий. |
| P0 | SF-11 — пилот | Не менее 10 разных реальных участников с согласием проходят сценарий; сохранить обезличенные метрики, анкеты и дефекты. Синтетические аккаунты сами по себе не считаются участниками. |
| P1 | SF-12 — регрессия | B завершает визуальное ревью, команда устраняет только блокирующие дефекты пилота; повторяет CI и актуальные сквозные проверки на ПК и телефоне. |
| P1 | SF-13 — материалы | Согласовать срок и формат, подтвердить трекер, подготовить презентацию, скринкаст и 7-минутную репетицию с ответами на вопросы; выполнить финальную репетицию автономного стенда по возможности и отдельно согласовать публичность Git. |

Дальнейшие действия выполняются по этому списку. Новый функционал выносится в
последующий этап после защиты.


## Checkpoint 13 — уточнения по результатам личного прохода

- SF-12: полный кликабельный блок группы, кнопки навигации и действий, открываемый личный баланс с остатками, переход к исходным расходам, явные права на бюджет, сохранение цветов диаграммы в браузере, структурированные секции анализа и выделенные финансовые показатели. Ручная приёмка и выпуск остаются отдельным шагом.
- SF-04 (расширение): неравные доли в процентах и суммах, серверное распределение целых копеек и проверка точной суммы, сохранение исторических долей. Требует отдельного изменения RPC и интеграционной проверки.
- После защиты: позиции чека по участникам и опциональная привязка фактического возврата к покупке. Текущий возврат является записью общего взаиморасчёта, а не платежом по конкретному расходу.


### Checkpoint 13 — повторная приёмка по замечаниям второго разработчика (22.12.2026)

- SF-12: заменён переход к скрытой форме возврата на раскрывающийся непосредственно в строке долга блок, с фиксированными отправителем и получателем, предзаполненной редактируемой суммой и подтверждением. Ручная универсальная форма сохранена. Сценарий не переводит деньги и не меняет RPC.
- Расшифровка разделяет оплату покупок, долю, отправленные и полученные возвраты; история показывает реальные суммы без непонятных знаков. Итог соответствует прежнему взаимозачёту, а не долгу по отдельной покупке.
- Поле месяца заменено на компактный выбор месяца и года без нативного month input, который выходил за границы карточки на мобильном. Сохранены допустимые исторические периоды и запрет будущих дат.
- Ретест: 183 модульных теста; lint/typecheck/build; локальный Chromium с синтетическим UI на 320/390/1280 px, раскрытие и предзаполнение формы, отправка в тестовый обработчик, отсутствие горизонтального переполнения, переключение месяца. Реальный iOS Safari и hosted-RPC остаются ручной приёмкой. Облачные данные и AI не изменялись.


## Checkpoint 14 — исправления инженерного ревью (23.12.2026)

- [x] P2: сообщение о недостатке прав для участника, открывшего редактирование чужого видимого расхода; 404 для отсутствующего расхода/неучастника.
- [x] P2: предупреждение о будущей дате при создании/редактировании и метка в списке, пояснение исторического месяца без изменения финансового ядра.
- [x] P2: отображение срока, статуса и многоразовости приглашений; одноразовый режим отложен как изменение контракта.
- [x] P2: явная кнопка отправки формы выхода, защита от ошибок серверного запроса; не считать исходную проблему оверлея воспроизведённой без браузерного подтверждения.
- [x] P3: нормализация URL будущего/некорректного месяца и сообщение, пояснение среднего по завершённым дням.
- [x] P3: явная маркировка статистики и опциональной внешней модели, обновлён текст сценария защиты.
- [x] 207 модульных тестов (24 добавлены), lint/typecheck/build. Расширены сценарии интеграционных тестов для повторного вступления, конкурирующих правок и будущей даты; запуск с реальной БД требует отдельного тестового окружения.
- [ ] P1 (отдельный этап): инфраструктура, доступность из РФ без VPN, замеры задержек и, при необходимости, перенос на VPS. Производительность не заявлять исправленной без измерений.
- [ ] Перед защитой согласовать очистку выделенных ревью-аккаунтов и группы, актуализировать файл слайдов и выполнить ручную внешнюю регрессию. Не публиковать отчёт с данными доступа в открытом Git.
