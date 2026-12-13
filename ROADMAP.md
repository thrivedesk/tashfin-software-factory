# Roadmap

What is in each release, what is planned next, and how Tashfin got here. Plans can change; the
[changelog](CHANGELOG.md) records what actually shipped.

## 0.1.0: the first public release

- The `tashfin` CLI: `init`, `doctor`, `plan`, `gate`, `run`, `queue`, `start`, `status`, `wait`, `stop`,
  `dashboard`.
- The queue, the launcher's final check, the guard, lanes with their own ports, compose project and warm build cache.
- The dashboard with its health panel, task reports and the queue's watchdog.
- The Claude Code plugin: the kickoff and operate skills, the planning team (product owner, CTO), the builder, the
  reviewers and the investigator.
- Presets for Node/TypeScript, Python and Rust.
- An optional container sandbox, **experimental** in this release ([the safety model](docs/safety-model.md)).
- Runs on macOS and Linux; Windows only through WSL.
- Installs from the GitHub release tarball or a checkout. Not on npm yet.

## Planned

Weekly updates after the first release:

| Release | What |
|---|---|
| **0.2.0** | Sandbox hardening, so the container sandbox can be a real security boundary. In pull-request mode, the queue waits for your merges instead of ending when only tasks waiting on open pull requests are left. |
| **0.3.0** | A WordPress preset: checks and guard patterns for WordPress plugins and themes. |
| **0.4.0** | A Shopify preset: checks and guard patterns for Shopify apps and themes. |

## Later (not committed)

- Other agent CLIs behind the adapter ([ADR 6](docs/adr/0006-claude-code-first.md)).
- Issue intake (GitHub issues, labels) and notifications; approvals from the dashboard.
- A spending cap per task and per queue.
- Passing chosen MCP servers to the agent.
- Native Windows.
- Running the queue on a server or in CI; lanes on more than one machine.

## How we got here

Tashfin was first built inside the projects it built, then extracted into this standalone core:

1. **Docs and design.** The problem, the design, the configuration format and the decision records
   ([docs/adr/](docs/adr/)) were written first.
2. **The core extracted** (done 2026-12-08). The queue, lanes, launcher, checks, guard, dashboard and prompts moved
   into a core with no project's names or rules. Each project supplies its own `tashfin.yaml` and plan. A product
   built before the extraction now loads on the core from its own config alone.
3. **Portable and tested** (done 2026-12-08). Linux alongside macOS, Docker optional, a test suite for the factory
   itself in CI on both systems, the optional container sandbox, and the commands for people and agents who drive it
   (`start`, `status`, `wait`, `stop`, the `operate` skill, the agent reference and `llms.txt`).
4. **A separate proof project** (set aside 2026-12-09). The plan was to build a new, unrelated project on the
   extracted core. It was set aside: the factory has already built several complete products, which is the proof
   that step was meant to give.
5. **Ready to announce.** Install from the release tarball, `tashfin doctor`, the quick start, the tutorial and the
   how-to docs. An agent session with no knowledge of the project, given only the release tarball, followed the README
   and the quick start and landed the tutorial's first task. A test keeps every doc link, anchor and command honest.
