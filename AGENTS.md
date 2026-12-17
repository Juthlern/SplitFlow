# SplitFlow — shared agent instructions
Read docs/PRD.md, docs/TECH.md and docs/BACKLOG.md before changing code. Requirements from the teacher are marked required; all other scope decisions are provisional. Update docs/DECISIONS.md when changing a contract. Keep UI in Russian, code identifiers in English.

- Work on one issue at a time; use feature branches and PRs after the initial bootstrap. Never force-push or overwrite another developer's work. Coordinate shared files and migrations.
- Prefer simple, maintainable TypeScript; no unnecessary services or dependencies. Explain what you changed, why, how it works, and show important code snippets to the developer.
- All money is integer kopecks, never floating-point rubles. Validate amounts, group membership, and authorization server-side. Group membership must also be enforced by database RLS; deny by default. Write expense and splits atomically. No service-role key in client code. Never commit secrets, real user records, or access tokens. Use synthetic data for public fixtures.
- Financial calculations and forecast must be deterministic and tested; AI only interprets aggregate results and writes reminder text. Never invent savings percentages or send reminders automatically. Do not send personal names or raw transaction descriptions to model providers.
- Use npm and commit lockfile. Run lint, typecheck, unit tests and build before PR; report actual results and failures honestly. Do not fabricate user testing or AI outputs. Do not deploy or create paid services without developer approval.
- Keep README current. At the end of each task state files changed, checks run, blockers, and the next recommended issue.
