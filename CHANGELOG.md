# Changelog

All notable changes to this project are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Milestone M0: README, docs (problem and solution, benefits, why another factory, how it works, comparison, safety
  model, glossary), design drafts for `tashfin.yaml` and the plan with JSON Schemas, a minimal example, architecture
  decision records 1 to 6, roadmap, launch checklist, and community files (contributing, code of conduct, security,
  support, governance, issue and pull request templates).
- Getting started with one kickoff prompt; the team; the lifecycle (SDLC); the dashboard; licensing options;
  ADRs 7 to 9.
- The Claude Code plugin's first drafts: the `kickoff` skill and the `product-owner` and `cto` agents, with a
  marketplace entry.
- MIT licence (ADR 9).
- Milestone M1, the core: the `tashfin` CLI (`init`, `plan`, `gate`, `run`, `approve`, `runs`, `queue`, `dashboard`);
  the plan format with milestones, checks and briefs; checks by stage with fast and full modes, caches, locks and
  required tools; the guard (protected paths, forbidden added patterns, config that only grows stricter, secrets
  files) and rule packs; lanes with worktrees, atomic port claims, per-lane environment and disk sweeps; the launcher
  (one agent session per task, usage-limit waits, the final check on the commit that lands, landing on `main` or as a
  pull request, the plan gate); the queue (ready tasks, retries, adoption after a restart, pause, resume, stop,
  milestone allow-lists) and its watchdog; end-to-end spec selection from a map; the dashboard with per-task reports.
- Milestone M2: Linux alongside macOS (disk, swap and keep-awake per system) and CI on both; `tashfin start`,
  `status`, `wait` and `stop` (the queue and the dashboard in one command, one-line status with exit codes an agent
  can wait on), and the dashboard's Completed and Finished states; the optional container sandbox for agent sessions
  and the final check (read-only git directory, a private env file, git admin files checked after each session); the
  plugin's `operate` skill, the reference for agents (`docs/agents/`), `llms.txt` and the walkthrough from a plan to
  Completed.
- Milestone M4 (in progress): the CLI installs with `bun add -g` from its packed tarball and runs itself through the
  Bun that runs it; `tashfin doctor` (the machine and the project, with the fix for each failure);
  `tashfin init --example <name>` and the tutorial project; each run's cost estimate in `final.json` and
  `tashfin runs`; the quick start, the tutorial and how-to pages (writing tasks, configuring checks, reading the
  dashboard, costs and usage limits, troubleshooting) with a test that checks every doc link and command; a release
  workflow that attaches the tarball to a GitHub release on a version tag; `bun run ci` and `bun run release`, the
  same steps run locally, while GitHub Actions are paused for the private repository.
- Presets for Rust, Node/TypeScript and Python; the `rust-react` example; the builder, reviewer and investigator
  agents with project prompt files and extra lenses; tests for every module on temporary repositories with a fake
  agent.

### Fixed

- `tashfin gate --list` reported a check whose `when_contains` did not match as applying.
