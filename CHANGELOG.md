# Changelog

All notable changes to this project are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). While the version is 0.x, a minor release (0.2.0) may change commands
or configuration; the changelog says how to move over. Patch releases (0.1.1) only fix.

## [Unreleased]

### Changed

- The plugin marketplace is now called `thrivedesk`, so the plugin installs with `/plugin install tashfin@thrivedesk`.
  If you added the marketplace under 0.1.0, remove it with `/plugin marketplace remove tashfin`, then add it again
  with `/plugin marketplace add thrivedesk/tashfin-software-factory`.
- The comparison, the README and "Why another software factory?" are checked again against each tool's own docs
  (2026-12-14): BMad Loop is added as one of the closest tools, and claims that other tools have since made untrue
  are corrected.

### Added

- `site/`: the project's website, a static page with no build step.

## [0.1.0] - 2026-12-13

The first public release.

### Added

- The `tashfin` CLI: `init` (detects the stack, writes a starting config and plan), `doctor` (checks the machine and
  the project and names the fix for each problem), `plan` (check, status, next, brief, milestones), `gate` (every
  check, by stage, fast or full), `run` (one task in its own worktree and agent session), `approve`, `runs`, `queue`
  (builds the plan unattended in parallel lanes, with retries, pause, resume and stop), `start`, `status`, `wait` and
  `stop` (the queue and the dashboard in the background, with exit codes an agent can wait on), and `dashboard`.
- The launcher re-runs every check on the exact commit that lands, after catching up with the base branch, and lands
  on `main` or as a pull request.
- The guard: protected paths, forbidden added patterns (skipped tests, silenced lints), config that only grows
  stricter, secrets files, and conflicts with the base. It fails closed when git cannot answer.
- Lanes with their own worktree, ports, environment and disk limits; waiting out Claude usage limits and resuming
  the same session.
- Presets for Node/TypeScript, Python and Rust; examples (`minimal`, `rust-react`, `tutorial`, `sandbox`).
- A Claude Code plugin: the `kickoff` skill (from an idea to a plan, with the product owner and CTO agents) and the
  `operate` skill (from an existing plan to a running build); the builder, reviewer and investigator agents.
- The container sandbox for agent sessions, **experimental** in this release (see `docs/sandbox.md`).
- Docs: quick start, tutorial, how-to pages, a reference for agents (`docs/agents/`), `llms.txt`, and a test that
  checks every doc link and command.
- macOS and Linux; Windows through WSL.

[Unreleased]: https://github.com/thrivedesk/tashfin-software-factory/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/thrivedesk/tashfin-software-factory/releases/tag/v0.1.0
