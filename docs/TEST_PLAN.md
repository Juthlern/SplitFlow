# Test plan
Automated: equal splits and rounding, settlements, edit/delete, invalid money, zero-sum balances, membership changes, group isolation, invite expiry, budget thresholds and missing data, AI provider failure. Run build and lint as well.

Real-user test: recruit 12–15 for 10 completed sessions; use fictional expenses only, obtain consent for anonymized notes; no real banking data. Each user: sign up, create/join group, add expense, inspect balance/chart, set/view budget, request AI insight/reminder, report friction. Pair or group participants to exercise multi-user behavior. Record participant ID, device, task success, time if useful, errors, 1–5 ease rating, comments, and defect/retest. Do not claim completion until real sessions happen. Public report anonymized and aggregated. Test URL from at least one network without VPN.

## SF-03 integration checks

Run `node --env-file=.env.local tests/integration/sf03.mjs <fixture.json>` on a test project. The local fixture JSON has keys `run`, `owner`, `member`, `expiredGroupId`, and `expiredCode`. Each account contains `id`, `email`, `password`, and `displayName`. Use dedicated confirmed accounts and prepare a group with an expired invite for the owner. Never commit the fixture. The script creates test groups, invites and an expense through user sessions. Clean up the dedicated records after the run.

For hosted self-registration, Supabase's built-in email service only reaches organization team members and allows two emails per hour per project. For a ten-person hosted pilot, configure an existing institutional SMTP service or a free transactional SMTP allowance with a verified sender/domain and test the redirect. Keep email confirmation enabled. For local email-flow testing, the Supabase CLI and Mailpit capture messages without an external sender or a paid subscription.

Sources: [Supabase hosted and local Auth tests](https://supabase.com/docs/guides/auth/testing-auth-flows), [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

On the Checkpoint 02 cloud run, two administrator-provisioned synthetic accounts successfully signed in through the public Auth API. Browser tests covered protected routes, group and invite actions, sign-out and invalid confirmation links. The public signup probe returned `email_address_invalid` for the reserved synthetic email; a subsequent attempt surfaced the email-rate-limit message. Successful hosted email delivery and completion of the confirmation link remain open.

## Checkpoint 03 integration checks

Run `node --env-file=.env.local tests/integration/checkpoint03.mjs <fixture.json>` on a test project. The ignored fixture JSON needs a 12-character lowercase hexadecimal `run` and three confirmed synthetic accounts (`owner`, `member`, `late`), each with `id`, `email` and `password`. The test covers direct API isolation, invite joining, unchanged historical splits, subset splits, expense versioning and rollback, creator-only mutation, idempotent returns and recalculated balances. Clean up the fixtures afterwards. The browser checklist is in the README.

## Checkpoint 04 integration checks

Run `node --env-file=.env.local tests/integration/checkpoint04.mjs <fixture.json>` with confirmed synthetic `owner`, `member` and `outsider` accounts and a 12-character hexadecimal `run`. Each account has `id`, `email`, and `password`. The script covers owner upserts, period isolation, member reads, outsider and anonymous denial, protected table writes and validation. Clean up synthetic groups and users afterwards.

The Vitest suites cover the civil Gregorian calendar, timezone cutoffs, integer rounding, invalid data and overflow, comparison and forecasting, return exclusion, private context filtering, mock mode and a fake HTTP transport. Live AI calls are outside this checkpoint.

## Checkpoint 05 integration checks

Run `node --env-file=.env.local tests/integration/checkpoint05.mjs <fixture.json>` with confirmed synthetic `owner`, `member` and `outsider` accounts, a 12-character lowercase hexadecimal `run` and a provisioned AI runtime key. Each account needs `id`, `email` and `password`. Use a test project with unused daily AI quota. This checks missing session/key, group boundaries, cache and fingerprint isolation, lease ownership, busy responses and atomic application/user quota enforcement. It creates a synthetic group for browser testing and makes no live AI calls.

In Chrome, verify the live result once for that allowlisted group and then repeat to confirm a cache hit. Change the budget to verify cache invalidation. Test a request from an unauthenticated browser, a signed-in non-member, a payload with injected finance data, and all reminder tones. Check layouts at 1440 and 390 CSS pixels. Clean up synthetic groups, users and their quota reservations after the run.

Checkpoint results: 76 unit tests passed. Browser checks confirmed a real GigaChat result, the saved group result at both widths, rejection of forged amounts and prompt fields, all three reminder tones, exact debt formatting, editable clipboard and no-debt state. A separate browser pass confirmed cache invalidation after editing the budget and a statistical result under the shared quota limit. The direct and browser inference each reported 439 total tokens. A retry used separate Supabase connections after intermittent hosted API timeouts, without changing application transport or TLS validation.

After cleanup, there were no remaining fixture accounts, groups, expenses, budgets, memberships, invitations, AI cache entries, leases or user quota rows from the run. Security Advisor reported only five `rls_enabled_no_policy` informational findings for private AI tables intentionally inaccessible to client roles. `auth_leaked_password_protection` had been reported while test users were active and was absent after cleanup. The Auth protection setting was left as configured.

### AI reminder review correction

Unit tests exercise all three prompt tones, literal placeholder substitution, rejection of malformed drafts and invented amounts, shared request limits, lease release without caching and fallback to local templates. In the 390 px Chrome smoke, missing sessions, forged amounts and missing debts were rejected before inference. The first GigaChat response returned HTTP 200 and used 156 tokens, but the client showed the template. After making the draft parser accept validated plain text, the retry returned HTTP 200 and used 163 tokens. The browser displayed GigaChat as the source, inserted the synthetic recipient and exactly 54.01 RUB locally, and copied the edited draft successfully. The final greeting and direction normalization was checked locally against the captured live draft without another provider call.

## Checkpoint 06A — repository checks

[GitHub Actions](../.github/workflows/ci.yml) runs a clean `npm ci`, lint, typecheck, unit tests and the production build on Node.js 24 for changes to `main` and pull requests targeting it. It uses `AI_PROVIDER=mock` and read-only repository permissions. Supabase integration scripts and hosted Auth checks run separately with controlled fixtures. The deployment smoke after approval should check the external URL, registration with a controlled inbox, login, two isolated group sessions and the mock analysis and reminder flows. Use at least one network without a VPN for the external URL check.

## Checkpoint 06B — Production and pilot

Observed at [Production](https://split-flow-zeta.vercel.app) on 2026-12-19: landing, registration and login returned HTTP 200; anonymous `/groups` returned 307 to `/login`; anonymous POST to `/api/insights` returned 401. Browser console showed no warnings or errors on public pages. The invalid confirmation callback returned 307 to the wrong origin (`https://split-flow.vercel.app/login?notice=confirmation`), whose login page returned 404. Correct the Production environment and redeploy before testing real email. Public Supabase Auth settings report email and registration enabled, automatic confirmation disabled. Database checks found zero user/group records and 13 RLS-enabled tables. Authenticated Production and mobile group testing are pending.

Recheck: Production `/auth/confirm` now returns 307 to the correct origin. For the closed ten-user pilot, email confirmation is temporarily disabled because SMTP is not configured; registration should return a session and must not claim that a confirmation email was sent. Re-enable confirmation before public use and test delivery through a configured SMTP provider.

### Closed pilot auth mode

For the controlled ten-user pilot, Supabase Email **Confirm email** is disabled. This avoids collecting participant email-delivery data while SMTP is unavailable and is acceptable for the MVP pilot because email confirmation is not a teacher-required feature. Participants use separate email addresses and strong passwords; the URL and credentials are not published. This mode is temporary: enable confirmation again before public access, configure SMTP, and remove pilot accounts and data after testing. Supabase treats email addresses as confirmed when this setting is disabled, so this mode must not be used for open registration.

### Сценарий пилота

Набрать 12–15 добровольцев для не менее 10 завершённых индивидуальных сессий. Получить согласие на обезличенные записи результатов. Разделить участников на пары или тройки. Использовать только вымышленные расходы. Один участник проверяет внешний адрес без VPN. Ведущий фиксирует время и помогает только после самостоятельной попытки.

| Задание | Проверяемый результат | Целевое время |
|---|---|---|
| Регистрация и вход | Вход через Google успешен, callback открывает нужный домен и страницу групп, профиль создан | 5 мин |
| Создание/вступление | Владелец создаёт группу, участник вступает, видны оба | 3 мин |
| Расход | 300 ₽ на двоих, доли по 150 ₽; затем изменить сумму на 400 ₽, отдельно создать и удалить второй расход | 4 мин |
| Долг и возврат | Долг 200 ₽, после учёта 50 ₽ остаток 150 ₽ | 2 мин |
| Бюджет и графики | Владелец устанавливает 1000 ₽, потрачено 400 ₽ (40%). Внесены расходы минимум за два завершённых дня для проверки прогноза | 3 мин |
| AI | Видна маркировка mock, подготовлено и скопировано редактируемое напоминание | 3 мин |
| Изоляция | Посторонний участник не видит чужую группу даже по прямой ссылке | 1 мин |

Целевые критерии пилота: не менее 10 завершённых сессий, не менее 90% успешно выполненных заданий без подсказки, 100% верных контрольных денежных расчётов и отказов в чужом доступе. Успех Google OAuth оценивается по фактическому созданию сессии и открытию защищённой страницы. Доставку и подтверждение email/password проверить отдельно после настройки SMTP. Прогноз проверяется при достаточной истории; иначе ожидается сообщение о недостатке данных. Любой дефект изоляции блокирует дальнейший пилот.

### Форма обратной связи

Код участника (P01–P15), устройство/браузер, тип сети (без VPN/с VPN), по каждому заданию — результат (самостоятельно/с подсказкой/неуспех), длительность, описание затруднения. Итоговые вопросы:

1. Насколько легко было начать работу? (1–5)
2. Насколько понятны расходы, долги и возвраты? (1–5)
3. Насколько понятен бюджет и прогноз? (1–5)
4. Насколько полезны AI-подсказка и напоминание? (1–5)
5. Что оказалось непонятным или мешало? Что хотелось бы улучшить?

Хранить результаты по кодам участников, исключить email и реальные расходы из отчёта. Зафиксировать дефект, шаги воспроизведения, серьёзность и итог повторного теста. Это план пилота, фактические пользовательские сессии ещё не проводились.

### Google OAuth verification

Automated tests use the real installed SSR client's PKCE challenge and cookie handling with a mocked HTTP transport. They verify the code/verifier match, persisted Supabase session, removal of Google provider tokens, missing verifier on replay, fixed callback destinations, cancellation, invalid parameters, expired codes and transport failures. A disposable PostgreSQL 18 instance with minimal Supabase Auth role/function fixtures successfully applied the seven existing migrations and the new profile migration. Synthetic users exercised Google name selection, fallback and length, unchanged existing email profile, creation/joining of a group and cross-group RLS denial. This is a local SQL test with synthetic identities, not a live Google signup.

Verification results: lint, typecheck, 119 unit tests and production build passed. Local production HTTP smoke verified both Google and password forms on `/login` and `/register` (200), missing/cancelled/unverifiable OAuth callback redirects (307 to the configured origin with no-store and no-referrer) and protected `/groups` redirect (307 to login).

After the owner configures Google, apply the migration with approval, deploy the reviewed app and run the live browser checklist in [GOOGLE_OAUTH.md](GOOGLE_OAUTH.md#3-развёртывание-и-проверка). Verify a controlled account first, then two independent identities and a mobile session. Record actual results before SF-03/SF-10 acceptance.

## Checkpoint 07 — autonomous defense

Run `pwsh -NoProfile -File scripts/defense.ps1 Rehearse` on the prepared Windows machine. The integration check posts actual HTML server-action forms to the local Next production server, keeps three independent browser-equivalent cookie jars, and validates the persistent database through each user's publishable-key session. It creates a separate synthetic test group per run.

Verified with official local Supabase CLI 3.7.0 / PostgreSQL 17.12: eight applied migrations, 13 RLS-enabled app tables, confirmed synthetic identities, real password login, protected redirect, group creation/invitation/join, outsider rejection, expense creation and 50.50/50.51 allocation (101.01 RUB total), creator-only edit/delete, budget owner check, forecast and dashboard, settlement accounting, mock AI analysis + editable template, forbidden cross-origin AI request and independent sign-out. The private AI daily usage count remained zero. Lint, typecheck, 121 unit tests and production build passed.

A cold stop/start rehearsal passed using cached Docker images and installed npm dependencies with Node external HTTP(S) explicitly blocked. The final run also checked rendered page resource URLs for external browser assets. An independent host and PostgreSQL-container network probe still reached the internet during that run. The owner chose to defer physical network disconnection and use the process-isolated rehearsal for this checkpoint. Local Auth confirms email verification remains enabled; public hosted email delivery and real Google OAuth remain separate open tests.

## Handoff review checks

Google OAuth is opt-in. Unit tests cover the disabled action and callback, explicit enablement, defense override and unchanged email/password sign-in and confirmation-based signup. Local production HTTP smoke with defense mode off and Google disabled confirmed `/login` and `/register` returned 200 with password forms and no Google button. Disabled OAuth and empty confirmation callbacks redirected to their respective login notices, and anonymous `/groups` redirected to login. Lint, typecheck, 125 unit tests and production build passed. The local Supabase cold rehearsal passed again with real email/password sessions, group/finance flows, mock AI, isolation and process-scoped external HTTP(S) restriction. Hosted email delivery and real Google OAuth are still pending owner configuration.

## Production release verification — main after 34ca12a

The incoming main history includes the merged defense PR #14 (`465e3e2`) and developer B's `34ca12a`, which adds the invitation copy control. Review resolved invalid nested paragraph/div markup in the invitation status, reset copy feedback on a new code, cleaned up the feedback timer and added a visible manual-copy fallback on clipboard failure. The integration check asserts the invitation markup and non-submit copy control and joins the group using the issued code. The bundled reference screenshot is unreferenced by the application and was inspected for credentials.

- Local lint, typecheck, 125 unit tests, normal production build and complete local Supabase defense regression passed. The regression included real password sessions, creation and joining of a group, invitation code rendering, expenses, rounding/edit/delete, budget, settlements, forecast, mock AI and RLS isolation. The browser system clipboard itself was not exercised; the clipboard error path retains selectable text. External HTTP(S) was restricted only at the app process, as in Checkpoint 07.
- Hosted Supabase read-only verification found the seven expected applied migration versions and 13 application tables with RLS enabled. All 13 public RPC signatures required by the app exist with authenticated execution and anonymous denial. All 11 Auth accounts have profiles; authenticated clients cannot read the invite hash, and anonymous clients cannot read groups. The eighth repository migration (`20261219010000_checkpoint06b_google_profile.sql`) only changes the profile display-name trigger for future Google users and is pending owner approval. It is not required for the currently enabled email/password flow. No hosted migrations or data writes were performed.
- Security Advisor returned the five existing intentional private-table informational findings and one warning for leaked password protection. Settings were left as configured.
- The prior GitHub CI for `34ca12a` succeeded, while Vercel reported that deployment was blocked. The owner release commit preserves the incoming commit and merge authorship; it records this verification and triggers the configured main-branch Production integration. Final CI and deployment results are tracked on the release commit in GitHub/Vercel. Hosted SMTP, real Google OAuth and no-VPN user acceptance remain open.

## Checkpoint 09 — Production GigaChat preparation

- Reviewed `543c349` and `22272b1`. The all-groups switch requires an explicit
  true value and a runtime key. Password Auth retains confirmation-based signup,
  generic unknown-error feedback and identical guidance for new and existing
  email addresses. Additional tests cover the allowlist, key requirement and Auth failures.
- Local lint, typecheck, 132 tests in 12 files and production build passed in mock mode.
  TLS tests cover scoped trust, official HTTPS origin checks, redirect refusal and malformed CA.
- Read-only hosted Supabase inspection confirmed seven migrations, all 13 tables
  with RLS and anonymous reads denied, and the authenticated-only AI RPCs.
  The five internal tables are closed to authenticated SELECT. There is one runtime
  key slot, zero active leases and zero AI reservations today at inspection time.
  Advisor: five expected private-table INFO and one existing leaked-password WARN.
- Local Node HTTPS probe with the official CA bundle returned OAuth 405 and
  API 401. No Authorization header, OAuth issuance or inference was used.
  Production key and matching digest SQL prepared locally and ignored by Git.
- Official root downloaded again over verified HTTPS matches the local fingerprint.
  The root and intermediate are currently valid, their signatures and issuer match.
  The four hosted private AI function bodies match the local applied SQL by checksum.
  Gitleaks found no leaks in the four incoming/release/Preview commits inspected;
  a separate exact-value comparison excluded the prepared and local keys and digest.
- Owner-approved temporary Preview branch `codex/checkpoint-09-gigachat-probe`
  (`dbf2c00`) received Vercel success. With the existing Vercel Preview
  authentication, the owner opened
  [the diagnostic route](https://split-flow-git-codex-checkpoint-09-giga-f8920f-igoshinjohn-5801.vercel.app/api/gigachat-tls-probe).
  Verified the browser's JSON response: environment preview, Node v24.24.0,
  region iad1, OAuth HTTP 405 and API HTTP 401. Both official endpoints
  responded with certificate validation enabled and without credentials.
  Preview protection remains active. The diagnostic route is absent from the
  local release branch. The real OAuth exchange and model use await approval.
- Initial preparation kept Production unchanged. Subsequent owner approval selected
  one controlled synthetic group and personally entered the two server secrets.
  The eighth Google profile migration remains pending.

### Restricted Production activation and smoke, 2026-12-19

- Owner release `08d2131` published by fast-forward to main. GitHub CI passed;
  final restricted Production redeploy was Ready (47 seconds). The owner
  confirmed `GIGACHAT_API_PERS`. Set `AI_ALLOW_ALL_GROUPS=false`, one
  approved synthetic group and explicit 40/5/1 limits. TLS CA bundle retained.
- Atomically rotated the single remote runtime digest, confirmed the new match
  and previous revocation via booleans. While the group mode was statistics,
  both statistical analysis and template reminder worked and counters stayed
  at zero. Re-entering the runtime key and redeploying resolved group activation.
- Real analysis returned GigaChat with a cache entry and 395 tokens. Repeat
  returned the saved result and left usage at 1. Two reminder requests (one
  friendly and one additionally approved neutral) reserved slots and returned
  the correct local template. Remote reminder success remains open; the fallback
  reason is unavailable without safe diagnostic status. No raw model output
  or credentials were retained in logs.
- Final read-only counters: app used 3/40, user used 3/5, active leases 0,
  one analysis cache entry. Re-ran 23 AI tests; all passed. Security Advisor
  remains five intentional INFO and one existing WARN. The cloud schema,
  RLS and Auth settings were unchanged. Hosted cross-group smoke remains open.
- See [the configuration and acceptance plan](PRODUCTION_GIGACHAT.md).

### Reminder diagnostics release

- Regression coverage includes malformed JSON/envelope, oversized responses,
  incomplete completions, short/long templates, missing/duplicate/wrong-case
  placeholders, unknown placeholders, markup, extra digits, currency words,
  emoji, HTTP/provider errors and quota reservation/release failures.
- Tests verify exact sanitized JSON log events and exclusion of synthetic model
  text, names, amounts, runtime keys and group/lease IDs. Valid output keeps
  the GigaChat source, local substitution, quota release with a null result
  and existing cache behavior. Failed release also falls back to the template.
- Full local lint, typecheck, 156 tests in 12 files and production build passed
  with mock provider configuration during preparation. See
  [diagnostic codes](PRODUCTION_GIGACHAT.md#7-диагностика-напоминаний).
- Owner-authorized release `527c8fc` was fast-forwarded to main and deployed
  to the canonical Production domain. GitHub CI and Vercel Ready/Current passed.
  Exactly one neutral reminder was requested through the authenticated synthetic
  creditor session. The response was HTTP 200, source template, with the correct
  local name and debt amount. The one server warning was
  `{"event":"splitflow.ai.reminder.fallback","reason":"placeholder_count","nameCount":0,"amountCount":1}`.
  This confirms an omitted exact name placeholder for this completion. Earlier
  fallback causes remain unknown. No source model text or sensitive values
  appear in that message. Read-only Supabase checks before and after the
  approved request showed usage 3 → 4 (4/40 app, 4/5 user), zero active leases,
  one unchanged analysis cache entry (395 reported tokens). No further live
  requests were made. Successful live reminder validation remains open.

### Server-owned reminder template regression

- Valid model wording without placeholders is accepted in all three tones.
  Plain text and strict JSON wording wrappers receive the server-owned
  greeting and debt statement. Final server-template validation requires
  one exact name placeholder and one exact amount placeholder before
  substitution. Current synthetic values, exact kopecks and literal recipient
  text are preserved; placeholder-like text in a recipient value is not
  interpreted a second time.
- Tests cover missing/duplicate/wrong-case server placeholders, unexpected
  provider placeholders (including the previous Production case with only
  an amount placeholder), unsafe wording, length limits and malformed format.
  The original local fallback strings, source labels, privacy-preserving
  diagnostics, shared reservation/release path and analysis cache remain covered.
- Lint, typecheck, all 166 tests in 12 files and production build passed
  locally in mock mode. No live GigaChat request or Production change was made.
  Read-only Supabase verification on the same UTC day confirmed usage remains
  4/40 and 4/5, zero active leases and one cached analysis.
- Owner authorized publishing `f736f23` and the final daily request on
  2026-12-19 UTC. Main was fast-forwarded, GitHub CI passed and Vercel
  Production was Ready/Current (18 seconds). Independent read-only ledger
  calculation for the agreed synthetic group showed Pilot 02 owes Pilot 01
  45,000 kopecks. Exactly one neutral reminder was prepared in the authenticated
  creditor session. The browser displayed source GigaChat, Pilot 02 and
  450.00 RUB, matching the ledger. The draft remained editable and copyable.
  Final counters were 5/40 app and 5/5 user (4 → 5), active leases 0,
  one unchanged analysis cache entry with 395 reported tokens. No additional
  GigaChat calls were made; limits, Auth, RLS and schema were preserved.
  Restricted live reminder acceptance passed; hosted cross-group testing
  remains pending.

## Checkpoint 10 — MVP freeze verification

The functional baseline is `f736f23` with actual Production reminder
acceptance documented by `9c00be7`. Fresh local lint, typecheck, all 166 tests
and production build passed in mock configuration. The functional baseline's
GitHub CI and Vercel deployment were verified as successful.

The Git history audit covered all available refs. Gitleaks reported no leaks.
The supplementary audit of the 478 local Git objects (25 commits and 286
blobs before the freeze documentation commit) found no exact matches to 12
known local credential or digest values and no forbidden paths. An initial
dotenv-parser match was traced to an SQL expression in a local SQL file and
excluded after separating SQL digest extraction. Git author metadata remains
intact, and the sole tracked binary matches the previously reviewed image.
Only `.env.example` is tracked among environment files.

Read-only hosted verification confirmed seven applied migrations and RLS on
all 13 application tables, with anonymous SELECT denied. Advisor still reports
five intentional private-table INFO and one existing leaked-password WARN.
No migrations, settings or GigaChat requests were performed for the freeze.
See the [canonical freeze checklist](BACKLOG.md#checkpoint-10--mvp-feature-freeze)
for completed functionality and pending pilot/defense acceptance.

## SF-12 — debt breakdown pilot follow-up

- Unit regression: payer inside/outside splits, exact kopeck reconciliation, partial settlement and correct sign, new member/empty ledger, offsetting large returns, malformed membership/allocations.
- Local lint, typecheck, 172 unit tests and production build in mock mode passed.
- Pending UX acceptance: expand each member’s breakdown on desktop and a narrow phone, compare all four subtotal signs and individual entries with the existing ledger, record a return and edit/delete an expense, confirm the totals and suggestions update; repeat in an isolated second group. No hosted database changes or live AI requests made by this branch.


## SF-12: приглашения по ссылке (21.12.2026)

- Автоматические тесты: 180/180, включая формирование ссылки и нормализацию кода, срок хранения намерения, проверку аутентификации, отклонение неверного формата и ошибки RPC.
- Ручная приёмка (ещё не выполнена): создать приглашение владельцем; открыть ссылку в той же вкладке после входа и без входа; пройти вход/регистрацию и проверить предзаполнение; явно подтвердить вступление; проверить отклонение невалидного, отозванного и просроченного приглашения, RLS между группами, а также ручное копирование при недоступном Clipboard API. Повторить на мобильном устройстве.
- Локальная сквозная проверка с Supabase ожидает запуска Docker Desktop. Production не изменён на этапе подготовки PR.


## SF-12: интеграционная проверка до выпуска (21.12.2026)

- Объединены детализация баланса, приглашения по ссылке, категории расходов и быстрый переход к AI-напоминаниям из задолженностей. Якорь `#reminder` перенесён с рекомендаций на форму напоминания.
- Локально: lint, typecheck, 180/180 модульных тестов и production build успешно завершены. Миграции и настройки AI не менялись.
- Ручная приёмка с двумя изолированными сессиями и проверка мобильного интерфейса остаются открытыми: локальный Docker недоступен. Не считать успешную сборку подтверждением пользовательского сценария.


## SF-12 — Checkpoint 13: остаток долга и UX (22.12.2026)

- Регрессия: покупка 2050 ₽ на двоих, долг 1025 ₽, возврат 1000 ₽, остаток 25 ₽. UI получает фактическую запись по UUID из уже авторизованного ledger и заново рассчитанные предложения взаимозачёта.
- Структура анализа: три раздела сохраняют все исходные факты и порядок выбранного акцента; никаких новых обращений к модели.
- Ручная приёмка перед выпуском: открыть карточку группы кликом по пустой области; нажать личный баланс; записать частичный возврат (увидеть 25 ₽); раскрыть расшифровку и открыть строку расхода; переключить месяц без скачка в начало страницы; изменить цвет, перезагрузить, сбросить; проверить видимость управления бюджетом владельцем и обычным участником; проверить обзор, расходы, долги и AI на узком экране. Не считать модульные тесты полноценной сквозной проверкой.
- Миграции и настройки Production не менялись. Проверка полного сценария с двумя локальными пользователями ожидает доступного локального Supabase.


## SF-12 — повторная приёмка после обратной связи

- Регрессия: участник оплатил только собственную долю 10 000 ₽, отправил 5 000 ₽ и получил 7 000 ₽. Разница по покупкам 0 ₽, превышение полученных возвратов 2 000 ₽, итог к возврату 2 000 ₽. Обратная сторона получает ровно 2 000 ₽.
- На локальной временной странице с синтетическими данными Chromium проверил 320/390/1280 px: поля месяца/года и кнопка в пределах панели, документ без горизонтального переполнения; «Учесть возврат» раскрывает форму с правильными участниками и 2 000 ₽; история и объяснение видны после раскрытия. Проверены отправка в тестовый обработчик (не Supabase) и GET-переход на выбранный месяц. Временная страница и процессы удалены.
- Lint, typecheck, 183/183 теста и production build прошли. Верификация на реальном iPhone Safari и авторизованная запись в облачный ledger требуют повторного пользовательского прохода. Миграции и вызовы AI отсутствуют.


## Checkpoint 14 — регрессия отзывов преподавателя

Локальные автоматические проверки: lint, typecheck, 207/207 модульных тестов, production build. Новый набор проверяет различение доступа к видимому расходу, будущие/прошлые/некорректные даты, нормализацию периода (включая повторяющиеся параметры), объяснение среднего за завершённые дни, исключение будущих расходов из статистики, состояние приглашения на границе срока и отозванного кода, возврат сверх долга с обратным направлением и выход с обработкой сетевых ошибок.

Дополнительные приёмочные сценарии:
- Участник открывает URL чужого расхода в своей группе — пояснение; неучастник и отсутствующий расход — 404. RPC-отказ при прямой мутации должен сохраниться.
- Два авторизованных запроса одного автора с совпадающей ревизией одновременно; ровно один сохраняется, второй получает 40001. Запрос другого участника получает 42501. Сценарий добавлен в integration/checkpoint03.mjs.
- Один действующий код допускает двух разных участников и не дублирует членство при повторном вступлении того же пользователя. Истёкший/отозванный код запрещает новое вступление.
- Расход в будущую дату виден в общем журнале с предупреждением, но не в текущих фактических месячных суммах; после наступления даты включается как обычно.
- Выбор будущего месяца блокируется в форме, прямой URL нормализуется, статус объясняет замену; в первый день среднего ещё нет, при расходах только сегодня среднее завершённых дней нулевое с объяснением.
- Повторить выход из аккаунта на настоящем телефоне и в двух независимых hosted-сессиях, убедиться, что защищённый URL перенаправляет на вход.
- Отдельно запланировать холодные/тёплые замеры на устройствах без VPN; не менять облачную базу и рабочие группы в тестах без согласования.

Интеграционный скрипт расширен, но в рамках этого изменения не запускался против облачной базы. Не расходовать запросы GigaChat для UI-регрессии.

Браузерная регрессия в отдельной временной копии приложения с синтетическим журналом и имитацией серверной Supabase/Auth-сессии: Chromium 320/390/1280 px. Подтверждены предупреждение о будущей дате на реальной странице редактирования, экран отказа члену группы, 404 для неизвестного расхода и группы, активное/истёкшее/отозванное приглашение, отсутствие кнопки отзыва у неактивных кодов, канонический URL и статус для будущего месяца, пояснение нулевого среднего, метка в списке, режим статистики AI и реальный pointer click на выход с переходом на вход. Проверенные страницы не переполняются по горизонтали. Это UI-проверка с заглушкой, не повторная проверка облачных RLS/RPC и не iOS Safari. Тестовая копия удалена.
