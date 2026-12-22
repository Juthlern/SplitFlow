# SF-04 — Flexible expense allocation (Checkpoint 13)

## Contract

- Existing equal allocation remains the default. The optional switch enables equal, percentage (0–100%, maximum two decimal places) and exact ruble amounts. Selected members must be unique. Shares may be zero; totals must exactly equal the purchase.
- The server parses fixed decimal inputs into integer hundredths. Percentage allocation uses BigInt and largest remainder with ascending user ID tie-breaking. The database atomically validates and stores integer kopeck allocations. No floating-point money is persisted.
- Only allocation amounts are stored, not the selected form mode or original percentages. Reopening historical unequal allocations defaults to exact amounts and preserves them unless the editor deliberately changes them. Equal allocations retain the old rounding rule.
- The two new public RPCs are invoker wrappers; elevated code remains in the private schema with group/creator and revision checks. The legacy update refuses to flatten historical unequal allocations, allowing a safe frontend rollback.
- Transfers remain group-wide netting, not a payment attached to a purchase. Receipt lines, per-purchase settlement accounting and money transfer integrations are outside this change.

## Verification

- Lint, typecheck, 190/190 unit tests and production build passed locally. Server-action tests verify explicit allocations and the disabled feature gate.

- Isolated PostgreSQL 18.1 cluster on loopback with **simulated Auth identities**: all nine repository migrations applied from scratch and `scripts/test-flexible-splits.sql` passed (custom create/update, equal legacy create/update, mismatch/negative/fractional/length/member checks, stale revision, atomic rollback, creator-only update, anonymous execute denied, RLS visibility and private helper not directly callable). The test transaction rolled back.
- This is not a full Supabase/PostgREST or hosted test; Docker was unavailable. Before rollout, run the same SQL checks against a disposable Supabase instance (never production test data), verify the RPC schema cache, and manually exercise the UI with synthetic participants including 75/25 and 750/250 RUB, change description and confirm persisted shares, change to equal intentionally, test small and invalid sums, then record a partial return.
- No production settings, migrations, data, AI provider calls or quotas were changed.

## Deployment gate

1. Keep `FLEXIBLE_SPLITS_ENABLED=false` (default). The Preview can still use equal-split RPCs on the existing schema, and custom allocation actions are rejected while disabled.
2. With explicit owner approval, reconcile the hosted migration history and apply **only the intended, reviewed migration**. Do not silently apply the earlier pending Google OAuth profile migration with it. Verify the new RPCs and grants/read policies and use a controlled test group in Preview.
3. Enable the server-only feature switch in the environment after migration and integration verification. Deploy and confirm the three modes and preservation of old expenses. The previous UI-only release can be shipped separately.
4. To suspend new custom usage, turn the flag off and redeploy. Keep the migration and recorded shares; do not roll back financial data. Legacy edit guards and display of accurate balances continue to protect historical custom allocations.
