# Architecture v0.1
Next.js App Router, TypeScript, Tailwind, shadcn/ui as needed, Recharts, Supabase PostgreSQL/Auth (cookie-based SSR, RLS), Zod validation, Vitest, optional Playwright for critical flows. One repository, npm lockfile. Vercel candidate for noncommercial hosting; verify actual access, deployment rights and free plan conditions. Provider for LLM not selected; verify legal access and limits, no paid purchase assumed.

## Suggested boundaries
- `app/`: pages, route handlers or server actions; `components/`: UI; `lib/domain/`: pure finance and forecast; `lib/supabase/`: clients; `lib/ai/`: provider and prompts; `supabase/migrations/`: versioned SQL; `tests/`: integration/e2e.
- Supabase authenticated user context for data access. RLS on all group tables; safe membership predicate (avoid recursive policies), atomic RPC/transaction for multi-row writes; check permissions inside RPC and restrict grants. Store invite token hash and validate expiry/revocation; joining must not rely on arbitrary group ID. Never expose a privileged key.

## Proposed data model
profiles(id references auth.users, display_name); groups(id, name, owner_id, created_at); group_members(group_id, user_id, joined_at); invites(id, group_id, token_hash, expires_at, revoked_at); budgets(group_id, month, limit_minor); expenses(id, group_id, payer_id, created_by, amount_minor, category, description, spent_on, created_at); expense_splits(expense_id, user_id, amount_minor); settlements(id, group_id, from_user_id, to_user_id, amount_minor, created_by, settled_on).
Constraints: positive expense/settlement amounts, nonnegative allocated shares, group member consistency, unique membership and split, positive budget; enforce sum of splits equals expense via atomic write. Historical membership cannot be deleted while referenced; membership removal is out of MVP. Use UTC timestamps and explicit date-only expense dates. No personal data in public seeds.

## Shared contracts (proposed)
MoneyMinor = integer number within safe bounds. Balance = {userId, paidMinor, shareMinor, netMinor}; net = paid - share + settlementsSent - settlementsReceived. Positive means creditor, negative debtor. Transfer suggestion = {fromUserId,toUserId,amountMinor}; match debtors and creditors deterministically, no real transfers. Pie chart = {userId,paidMinor}[]; expenses by payer, excludes settlements.
Expense input = {groupId,payerId,amountMinor,category,spentOn,memberIds,description?}; validate IDs belong to group; stable rounding by sorted IDs. Do not accept client-supplied split values for equal split. Forecast returns {status, dailyRateMinor, thresholdDate, limitDate}; only meaningful when data and monthly limit exist. Forecast basis: completed days in month; use spending during those days to estimate rate, count actual total toward remaining threshold, label any already crossed threshold. Test boundary days.

## Environment
Copy `.env.example` to `.env.local` after bootstrap; actual variable names follow template. Supabase URL and publishable key are client-safe; AI key server-only. Configure auth redirects, email delivery/limits, and test 2 independent sessions. Never disable RLS to fix errors.

## References
https://supabase.com/docs/guides/auth/quickstarts/nextjs
https://supabase.com/docs/guides/auth/server-side
https://nextjs.org/docs/app/getting-started/installation
https://vercel.com/docs/plans/hobby

## Checkpoint 02 — implemented access model

| Table | Data | Authenticated read policy |
|---|---|---|
| `profiles` | Auth user ID, display name | Self and participants in shared groups |
| `groups` | Group name and owner | Group members |
| `group_members` | Membership and join date | Group members |
| `invites` | Hashed code, expiry and revocation | Owner, metadata columns only |
| `budgets` | Monthly limit | Group members |
| `expenses` | Amount, payer, creator, category and date | Group members |
| `expense_splits` | Historical allocations; includes `group_id` for integrity and RLS | Group members |
| `settlements` | Recorded transfers between group members | Group members |

Direct Data API access is read-only for authenticated users. Anonymous users have no grants on these tables. `splitflow_private` is outside the exposed schemas. Its policy functions use the current `auth.uid()` and index-backed membership lookups. Keep the schema out of the Data API schema list. Public RPCs run as invokers and delegate to narrowly scoped helpers with an empty `search_path`. The app uses user sessions and a publishable key.

`create_group(p_name)` creates the group and the owner's membership in a single transaction. A deferred foreign key requires an owner membership at transaction commit. The profile trigger on `auth.users` creates an identity-linked display name for each account.

`create_invite(p_group_id)`, `revoke_invite(p_group_id, p_invite_id)` and `join_group(p_code)` govern invitations. An owner receives the 256-bit code once. The database stores its SHA-256 hash, and the code expires after seven days. Joining locks the invitation row to serialize with revocation and treats repeat joins as idempotent while the code remains active. Revocation prevents future joins with that code.

`create_expense` accepts selected member IDs and computes equal allocations in the database, ordered by canonical UUID. Expense and split inserts share one transaction. Composite foreign keys tie payer, creator, splits and settlement participants to the correct group. Positive amounts and nonnegative splits fit a JavaScript safe integer. SF-05 will cover expense edits/deletions and settlement recording. Budget writing remains in SF-07. Membership removal stays outside the MVP.

Financial foreign keys referencing group memberships are checked at transaction commit so administrative deletion of a whole group can cascade through both memberships and financial records. The API grants include no group or membership deletion.

`ensure_rls` remains enabled. The follow-up migration removes inherited and explicit `EXECUTE` access to the matching event-trigger function for API clients while preserving its body and trigger.

## Checkpoint 03 — ledger and product shell

Group routes render a shared sidebar or mobile tab bar. The group selector preserves the active section. Protected server components load group data with the current user's session. The overview, expenses and debts use `group_ledger`, a security-invoker RPC that returns members, expenses, historical splits and returns from one SQL snapshot under RLS. The dashboard uses actual paid amounts and excludes returns from the chart. The complete ledger is loaded for calculations; plan aggregation and pagination before large groups.

Expense creation calls the original `create_expense` RPC. Creation and editing share the SQL allocation function. `update_expense` checks the creator and revision while holding the expense row lock, replaces the expense and its splits in one transaction, and increments the revision. `delete_expense` uses the same authorization and revision check; the foreign key cascades deletion to the splits. The browser previews allocation with the SF-02 helper. Form amounts are parsed from decimal text into integer kopecks.

`record_settlement` accepts records from the sender or recipient, verifies group membership, and uses a request UUID to make repeats idempotent. Return records are accounting facts. They remain in history even if a separate expense is later changed. SF-02 computes balances and suggestions from expenses, recorded splits, and returns.

## Checkpoint 04 — budget and analytics

`public.set_budget(group, month, limit)` is an invoker wrapper for the private owner-checked RPC. It upserts a canonical month-start date using the existing primary key and positive safe-integer limit. The current owner is checked inside the transaction. Existing budget reads remain subject to group membership under RLS, and direct Data API writes remain denied.

The analytics module treats stored expense dates as civil days. `REPORTING_TIME_ZONE` controls the report cutoff, UTC by default. Historical periods include the whole calendar month. The active month includes expenses recorded up to today. UTC day arithmetic works with date-only values, including leap days and DST transitions. Returns are excluded from spending statistics. Internal arithmetic uses integer kopecks and `bigint`, with explicit range checks before converting to numeric results.

For the active month, `S` is spending on `n` completed calendar days, including days with no expenses. The rate is `S/n`. Predict spending on day `d` as `d × S/n + max(0, today's expenses − S/n)`. The adjustment preserves any overspend already observed today. The model requires at least three completed days with expenses recorded on at least two of them. Threshold and exhaustion dates are the first calendar days crossing 80% and 100%, with known actual dates taking priority. Forecasts round to the nearest kopeck; the daily safe allowance rounds down after dividing the remaining actual balance by days left including today. Period comparisons use equal-length completed prefixes with enough data in both months.

### Future AI adapter

`buildAnalyticsContext` produces a versioned aggregate contract for SF-08. Only recognised expense categories retain a canonical label; other labels are consolidated into «Прочее». Participant names and identifiers, invitation codes, raw descriptions, emails and secrets are excluded. The dashboard renders deterministic text.

`AIProvider.summarize(context)` returns a marked mock or remote answer, or a typed unavailable, timeout, invalid-context, unauthorized or rate-limited result. Checkpoint 05 adds the shared runtime described below.

## Checkpoint 05 — AI assistant

`POST /api/insights` accepts a strict JSON command and group ID. The server verifies the user session and reads the group ledger under RLS before constructing an insight or a reminder. The byte limit is 1 KiB for the command, 8 KiB for a provider request and 16 KiB for a provider response. Completion tokens are capped at 300 for analysis and 180 for a reminder. The request to the provider has no tools or function calls. The browser never supplies amounts, prompts, model IDs or provider URLs.

Version 2 of `AnalyticsContext` extends the budget data with projected or actual threshold dates and a computed daily allowance. Unrecognised category labels are collapsed into «Прочее». The provider selects an analysis focus and up to three recommendation IDs from an eligible set. A strict schema rejects malformed, unexpected or inapplicable output. The app renders plain-text explanations and reasons independently from the verified financial calculations.

The reminder endpoint resolves a current debt owed to the caller before reserving quota. In an allowlisted GigaChat group, the provider receives only a fixed task about shared expenses and the selected tone and returns a short anonymous closing phrase (20–180 characters). The app checks its length, contents and absence of placeholders. The server combines that phrase with a tone-specific greeting and debt statement containing exactly one `[[NAME]]` and one `[[AMOUNT]]`. It validates the complete template (20–320 characters), rejects unrecognised placeholders, markup, links and extra amounts, and substitutes the real name and integer amount locally. A rejected or unavailable completion uses the existing local tone template, which follows the same final-template validation. The editable result is labelled GigaChat or template, and the requester controls copying or sending it.

`GigaChatProvider` exchanges the server-only Basic authorization key for a Bearer token and caches it in memory. Refresh starts one minute early and overlapping requests share the same promise. A rejected bearer is discarded for a subsequent request; inference itself is not automatically retried. TLS uses the official trust chain and Node's validation. GigaChat is the chosen provider, with configurable endpoints, scope and model. The same interface supports a local MockProvider, an OpenAI-compatible adapter for DeepSeek, and a loopback-only Ollama endpoint. [DeepSeek API](https://api-docs.deepseek.com/) · [GigaChat access tokens](https://developers.sber.ru/docs/ru/gigachat/api/reference/rest/post-token)

### Shared limits and cache

The application only calls a provider for server-allowlisted groups. AI state lives in private RLS-enabled tables. The server attaches a dedicated transport key to AI RPCs through Supabase; only its SHA-256 digest is stored in the database. RPCs require the current user's group membership and the valid transport key. This flow uses the user's JWT and public Supabase key. There is no service-role bypass.

Reservation atomically increments UTC-day counters for the application and caller under a short PostgreSQL advisory lock. SplitFlow defaults to 40/day globally and 5/day per user. Personal GigaChat is capped at one active provider lease globally; other providers use the configured parallel limit. Each group can hold at most one lease. An attempted inference consumes a reservation; authorization calls and manual model discovery are separate. A 90-second lease expires if the process disappears. Failures release the lease when the server can reach the database. The per-process limiter is an extra safeguard; all deployed instances need the same shared key and limit settings.

The cache holds one validated plan per group for six hours. The key hashes the report day, provider/model, verified aggregate context, expense versions, return IDs and member IDs. A changed ledger or budget yields a different key. Cache reads and reservations use that key and group, and completion publishes the result under the same lock used for reservation. Cache hits do not consume quota. Timeouts, quota exhaustion and malformed or unavailable responses show explicitly labelled statistical analysis.

Reminder drafts share the AI request counters and concurrency limit with analysis. Their reservations use a separate fingerprint namespace and release with a null result, leaving the analysis cache untouched. Neither the generated reminder nor the locally substituted name and amount are persisted in the AI store.

Reminder diagnostics emit a server-side `splitflow.ai.reminder.fallback` JSON event with fixed reason codes, an optional provider status/response issue, or numeric text-length and placeholder-count metadata. The transport distinguishes malformed, oversized and incomplete completion responses for reminders. Analysis retains the existing result contract. A provider-supplied exact placeholder produces `unexpected_placeholders`; a violation of the final server template's required count produces `placeholder_count`. The prompt includes a valid anonymous closing phrase and explicitly prohibits placeholders, emoji and Markdown. A failed quota reservation or unsuccessful lease release uses the local template. No raw text, exceptions, amounts, names, credentials or group/user/lease IDs are logged.

Actual smoke test: OAuth and model discovery returned HTTP 200 using the official certificate chain. The direct smoke and the first browser request each returned the same checked GigaChat-2 plan, with `budget` as focus and `slow_down` / `review_category` as recommendations. Each used 411 prompt + 28 completion tokens, for 878 reported tokens in total. The repeat browser request used the cache. After the budget changed, the page showed fresh statistics and the quota-limited refresh stayed in statistical mode.

## Checkpoint 06A — Vercel readiness

Import the private repository as its owner after deployment approval. Use the Next.js preset, repository root, Node.js 24.x and `main` as the production branch. On Hobby, the commit Git integration deploys from this private repository must be attributed to the Vercel Hobby owner. A collaborator can use GitHub Actions and pull requests while the owner handles deployments. Verify that the intended use satisfies Hobby's personal, non-commercial terms. [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [GitHub integration](https://vercel.com/docs/git/vercel-for-github) · [Private repository collaboration](https://vercel.com/docs/deployments/troubleshoot-project-collaboration) · [Hobby terms](https://vercel.com/docs/plans/hobby)

| Variables | Configuration for a first deployment |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Use the target project's URL and publishable key. Set them in the matching Vercel environment before building. |
| `APP_ORIGIN` | Set the exact canonical HTTPS origin for each environment that exercises auth, for example `https://splitflow-example.vercel.app`. Local development uses `http://localhost:3000`. |
| `REPORTING_TIME_ZONE` | Optional IANA zone for report boundaries. Defaults to UTC. |
| `AI_PROVIDER` | Set `mock` explicitly. Analysis runs in the app and reminders use editable templates. Supabase authentication and data still need the project configuration. |
| `GIGACHAT_AUTHORIZATION_KEY`, `AI_API_KEY`, `AI_RUNTIME_KEY`, `AI_ALLOWED_GROUP_IDS` | Leave unset for the first deployment. For an approved live test, store applicable keys as server environment variables and provision the transport-key hash in the target database. Use the same key and limits across instances and allowlist dedicated synthetic groups. |

Set Supabase Auth **Site URL** to the canonical production origin. Add the exact `/auth/confirm` URL for production and any trusted preview with its own matching `APP_ORIGIN`. Retain the local callback for approved development. Keep **Confirm email** enabled. Verify email delivery, callback, session creation and sign-out at the selected origin. Built-in hosted SMTP delivers only to organization team addresses and is limited to two messages per hour. Use controlled, confirmed accounts for early demos and verify an approved sender before hosted pilot sign-ups. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP restrictions](https://supabase.com/docs/guides/auth/auth-smtp)

The GigaChat adapter runs on the Node.js server using built-in `fetch`, TLS and crypto. The local certificate path is ignored by Git and has no deployment equivalent until a trust bundle is provisioned. Before enabling live GigaChat on Vercel, confirm institutional credentials and test trust and egress to both the OAuth host on port 9443 and the completion host from the deployed runtime. If the official CA chain is needed, validate that a verified bundle is available to the process at startup. Node only reads `NODE_EXTRA_CA_CERTS` at process launch. Keep TLS verification enabled. [GigaChat certificates](https://developers.sber.ru/docs/ru/gigachat/certificates) · [Node.js CA configuration](https://nodejs.org/docs/latest-v24.x/api/cli.html#node_extra_ca_certsfile)

## Checkpoint 06B — Google OAuth for the pilot

Email/password and its `/auth/confirm` callback retain their existing contract. The separate Google server action calls `signInWithOAuth` with identity-only scopes, a configured `APP_ORIGIN/auth/callback` and online access. The existing SSR client generates the PKCE challenge and writes the verifier cookies. Supabase validates Google's response and redirects with a single-use code. The GET `/auth/callback` exchanges that code through the same SSR client, requires a returned session and uses fixed same-origin destinations. It ignores arbitrary redirect targets and forwarded hosts, prevents caching, suppresses referrer details and renders a generic error.

The server Auth transport strips third-party `provider_token` and `provider_refresh_token` fields from successful Supabase Auth token responses before the SDK persists session cookies. The existing Supabase session and RLS-based authorization still drive group access. Google secrets are configured in Supabase's provider settings.

The new versioned migration extends the existing profile insertion trigger to use Google name metadata as display text when no explicit display name is supplied, trimming to 80 characters with the existing default. Existing profile IDs, memberships, policies and grants are preserved; provider metadata is never used to authorize group access. The migration is prepared locally and awaits approval for cloud application. [Provider setup](GOOGLE_OAUTH.md)

## Checkpoint 07 — offline defense

The Windows defense script stages the eight repository migrations and `supabase/config.jsonc` in an ignored, dedicated CLI workdir. It runs official PostgreSQL 17, GoTrue, PostgREST, Kong and Mailpit containers. The seed provisions synthetic Auth accounts using the local-only Admin API, then creates all group/finance records with the same publishable-key authenticated RPCs used in the app. No hosted database records are used. Local email confirmation and existing RLS are enabled.

The script explicitly overrides hosted configuration with loopback URLs, mock AI and disabled live AI credentials. A process-scoped Node proxy rejects external HTTP(S) while permitting loopback. Google sign-in is hidden when `SPLITFLOW_DEFENSE=1`. The AI endpoint validates the Origin header against the configured canonical APP_ORIGIN, since Next can expose an internal hostname different from the browser's loopback address. Windows Firewall limits access to the three dedicated Supabase ports because Docker Desktop exposed wildcard mappings despite the requested bridge bind address. Cloud.ru feasibility and setup are in [DEFENSE.md](DEFENSE.md).

At handoff, Google is opt-in via server environment `GOOGLE_OAUTH_ENABLED=true` after provider setup. Both login/register buttons and the server action/callback share this gate. Defense mode overrides it. The email/password flow and `/auth/confirm` are independent of this flag.
