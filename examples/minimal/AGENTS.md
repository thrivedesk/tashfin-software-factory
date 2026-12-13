# Rules for coding agents

A small Node/TypeScript HTTP service. Read this file before changing anything.

- TypeScript in strict mode. Source in `src/`, tests next to the code as `*.test.ts`.
- `npm run lint`, `npm run typecheck` and `npm test` must pass.
- Never weaken a check to pass it: no skipped or focused tests, no `@ts-ignore`, no loosened config.
- No secrets in code, logs or tests. Never read `.env` files.
- One task per run.
