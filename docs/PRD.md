# SplitFlow — PRD v0.1

## Problem and audience
Families and friends sharing household expenses struggle to track who paid, who owes whom, and where the shared budget is going. Existing spreadsheets and messages require manual accounting.

## Teacher-confirmed requirements
- Functional responsive web MVP; all case features required.
- Shared dashboard (rather than chat): record amount, category, payer; automatically calculate balances and show a pie chart of spending by participant.
- AI identifies spending patterns and provides optimization suggestions, generates polite debt reminders, forecasts when the shared budget reaches a critical point. Ready-made LLM APIs and statistical methods permitted; synthetic financial data permitted for analytics validation.
- Hosted working service; at least 10 real user testers; presentation/screencast, task tracker, public Git repository; final demo 7 minutes and 3 questions.
- Stack and hosting chosen by team. Exact deadline and detailed evaluation rubric not specified in the reply.

## MVP proposed decisions
- One currency RUB; registered users, groups, join via revocable random invitation code/link, equal splits among selected members (default all current members). No bank integration or real payments.
- Expenses: amount, date, category, payer, selected members; creator can edit/delete own entries, owner can manage group; preserve historic allocations when new members join. Record manual settlements, not money transfers.
- Dashboard: total expenses, personal balance, group balances, pie chart by amount actually paid, budget progress, recent transactions.
- Budget: monthly positive limit; warning threshold 80% (configurable later); forecast based on current month daily burn rate; clear insufficient-data state. Do not promise savings without supporting data.
- AI: server-side provider adapter; aggregate category totals, frequencies, comparisons, and forecast; generated recommendations and editable polite reminder for a selected debt. No automatic messages. If provider unavailable, show explicitly labeled deterministic insights and unavailable AI state, not fake AI.
- UX: mobile and desktop, Russian language, clear errors and empty states, accessible labels. Synthetic demo group available through seed script, not publicly writable.

## Acceptance examples
- A pays 1200 RUB for A/B/C, B pays 600 RUB for B/C: balances A +800, B -100, C -700; net sum 0. Pie chart A 1200, B 600, C 0. C pays A 700: C 0, A +100, B -100.
- Adding a new member does not change historical splits. Non-member cannot read or modify group data even by direct API calls.
- An expense of 100 kopecks shared by 3 members allocates 34/33/33 in stable member-ID order.
- If monthly limit is 30000 and spending after 10 completed days is 10000, at 1000/day the 80% threshold is projected at day 24; clearly label as estimate, not guaranteed outcome.
- AI output grounded in supplied aggregates; no fabricated data. User can generate reminder about computed debt.

## Non-goals
Native mobile apps, banking/real money movement, multi-currency, complex split methods, chat, auto notifications, custom ML training, production-scale compliance. Reassess only if all required functionality is delivered.
