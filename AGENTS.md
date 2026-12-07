# Instructions for coding agents

This file is for coding agents (Claude Code, Codex, Cursor, Gemini CLI and others) working on this repository. Read
it in full before changing anything. People: see [CONTRIBUTING.md](CONTRIBUTING.md).

## What this repository is

Tashfin Software Factory: a tool that builds a written plan of tasks into landed, checked and reviewed code with
coding agents. The core is TypeScript run by Bun; the Claude Code plugin (agents and the kickoff skill) is in
`plugin/`. Start with [README.md](README.md) and [docs/how-it-works.md](docs/how-it-works.md).

## Rules

- **Never weaken a check to pass it.** No skipped or focused tests, no lint or type suppressions without a written
  reason, no loosened config. Fix the code.
- **No project knowledge in the core** (`src/`). Tool, language and product names belong in `presets/`,
  `examples/` or a project's `tashfin.yaml` ([ADR 5](docs/adr/0005-core-and-project-config.md)).
- **Don't change the trust boundary or the guard casually.** Changes to how landing is decided, to the guard, or to
  the [safety model](docs/safety-model.md) need an issue and an ADR.
- **Bounded and deterministic:** a timeout on every child process, a limit on every loop.
- **No secrets, personal paths or emails** in code, docs, tests or fixtures.
- **Node built-ins only in the core** unless an issue agreed on a dependency.
- Tests use fixture repositories and recorded sessions, never a live agent or network.
- Docs change in the same change as the behaviour they describe; plain language.
- Commits follow Conventional Commits.

## Layout

See the "Repository layout" section of [README.md](README.md).
