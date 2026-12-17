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
- [ ] Review the SF-01/SF-02 checkpoint before starting SF-03.
- [ ] Confirm the Supabase test environment. The Docker executable is installed on the bootstrap machine, but its local engine was unreachable during the environment check.
- [ ] SF-03. Add the group schema and membership policies, then verify registration, group creation and joining.
- [ ] SF-03. Verify isolation between two independent authenticated sessions, including direct API requests.
- [ ] SF-04. Hand the dashboard contract to developer B when they join.

Open owner decisions are tracked in [D03](DECISIONS.md).
