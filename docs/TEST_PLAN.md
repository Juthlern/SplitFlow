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
