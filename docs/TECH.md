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
