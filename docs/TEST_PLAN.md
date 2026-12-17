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
