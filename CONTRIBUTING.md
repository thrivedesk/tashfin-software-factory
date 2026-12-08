# Contributing to Tashfin Software Factory

Thank you for helping. This guide covers how we work: where to start, how to propose a change, and what a good pull
request looks like.

> **Right now:** the repository is private and pre-alpha: the core is extracted (milestone M1) and is being made
> portable and proven on a new project (M2, M3 in [ROADMAP.md](ROADMAP.md)). Contributions are by invitation until the public release. Everything
> below applies to invited contributors now and to everyone after the release.

## Ground rules

- Be kind and assume good intent. The [code of conduct](CODE_OF_CONDUCT.md) applies everywhere.
- Report security problems privately, never in a public issue. See [SECURITY.md](SECURITY.md).
- Small, focused changes get reviewed fastest.

## Where to start

- **Questions:** open a discussion or see [SUPPORT.md](SUPPORT.md).
- **Bugs:** open an issue with the bug template. Include the run directory's `final.json` and the relevant log lines
  (remove anything private).
- **Ideas:** open an issue with the feature template. Say what problem it solves before how.
- **Docs:** typo and clarity fixes can go straight to a pull request.
- **Good first issues** are labelled `good first issue`.

## Proposing a change

| Size | What to do |
|---|---|
| Typo, docs wording, a small bug fix | Open a pull request. |
| A new check, preset, lens or CLI flag | Open an issue first so we agree on the shape. |
| A change to the flow, the trust boundary, the guard or the config format | Open an issue, then add an architecture decision record in [docs/adr/](docs/adr/) with the pull request. |

Changes to the trust boundary ([ADR 3](docs/adr/0003-launcher-is-the-trust-boundary.md)) or the
[safety model](docs/safety-model.md) get a second reviewer.

## Development setup

Requirements: [Bun](https://bun.sh) 1.2 or later, git, and [Claude Code](https://claude.com/claude-code) for
end-to-end runs. Docker is needed only for projects that use compose.

```bash
git clone git@github.com:shamsbd71/tashfin-software-factory.git
cd tashfin-software-factory
bun install
bunx tsc --noEmit        # types
bun test                 # the factory's own tests (a fake agent; no network, no usage)
bun run ci               # both, from a frozen install: what CI runs
bun src/cli.ts --help    # the CLI from your checkout
```

While the repository is private, GitHub Actions are paused (both workflows run only when started by hand): run
`bun run ci` on macOS and on Linux before pushing. A release is cut locally: tag `v<version>`, then
`bun run release` (local CI and the tarball in `dist/`) and `bun run release --publish` (the GitHub release).

The suites are listed in [tests/README.md](tests/README.md). A run against a real agent session spends usage and is
done by hand on a scratch copy of an example.

## Coding standards

- **TypeScript, strict mode,** run by Bun. Node built-ins only in the core unless an issue agrees on a dependency;
  the factory runs unattended on people's machines and every dependency is risk.
- **No project knowledge in the core.** Names of tools, languages and products belong in presets, examples or a
  project's `tashfin.yaml` ([ADR 5](docs/adr/0005-core-and-project-config.md)).
- **Deterministic and bounded.** Every child process has a timeout; every loop has a limit; every wait can end.
- **Never weaken a check to pass it.** No skipped tests, no lint suppressions without a written reason, no loosened
  config. The factory enforces this on its users; we hold ourselves to it.
- **Write the record.** Anything a person may need to understand a run later goes into the run directory.
- **Plain error messages** that say what happened and what to do next.

## Tests

- Every bug fix comes with a test that fails without it.
- Every new check, guard pattern or preset comes with fixture repositories that show it passing and failing.
- Tests do not call live services or a real agent; use recorded sessions and fixture repositories. Real-agent runs
  live in the opt-in end-to-end suite.

## Documentation

- Write plainly: short sentences, everyday words, the reader's goal first.
- Update the docs in the same pull request as the behaviour they describe.
- New user-visible behaviour gets a line in [CHANGELOG.md](CHANGELOG.md) under "Unreleased".

## Commits and pull requests

- Branch from `main`: `fix/<short-name>`, `feat/<short-name>`, `docs/<short-name>`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat: …`, `fix: …`,
  `docs: …`, `refactor: …`, `test: …`, `chore: …`. Breaking changes say so with `!` and a `BREAKING CHANGE:` footer.
- Fill in the pull request template. Link the issue. Show the evidence: test output, a run's `final.json`, a
  dashboard screenshot.
- Keep the pull request to one concern. Refactors go separately from behaviour changes.
- A maintainer merges after review and green checks. We squash-merge.

## Using agents to contribute

Agent-written contributions are welcome, including ones built with Tashfin. The same bar applies: you are the
author, you have read every line, and the evidence in the pull request is real. [AGENTS.md](AGENTS.md) holds the
rules agents must follow in this repository.

## Releases

Maintainers cut releases from `main` with [Semantic Versioning](https://semver.org/). Until 1.0, minor versions may
break the config format; the changelog says how to migrate.

## Licence of contributions

Tashfin is [MIT licensed](LICENSE). By opening a pull request you agree that your contribution is licensed under
the same licence. No contributor licence agreement is needed.
