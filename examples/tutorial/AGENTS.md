# Rules for coding agents

textkit is a tiny text library and command line, the Tashfin tutorial's project. Read this file before changing
anything.

- Bun and TypeScript only. No dependencies: use what Bun and the standard library give you.
- The library lives in `src/index.ts` (one exported function per helper); the command line in `src/cli.ts`.
- Tests live in `tests/*.test.ts` and use `bun:test`. `bun test` must pass.
- Never weaken a check to pass it: no skipped or focused tests.
- One task per run.
