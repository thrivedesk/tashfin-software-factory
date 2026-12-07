# src: the core

> Empty until milestone M1 ([ROADMAP.md](../ROADMAP.md)). This is the planned module map.

| Module | Job |
|---|---|
| `cli/` | `tashfin` commands: init, plan, run, queue, gate, dashboard |
| `config/` | Load and validate `tashfin.yaml` and the plan against `schemas/` |
| `plan/` | Status, next ready task, briefs, milestones |
| `queue/` | Pick ready tasks, start lanes, retry once, write the report and ledger |
| `lanes/` | Worktrees, atomic port claims, per-lane caches, CPU share, disk rules |
| `run/` | The launcher: environment, the agent session, usage-limit waits, final check, landing |
| `agent/` | The agent CLI adapter: start, resume, spawn reviewers, read usage limits ([ADR 6](../docs/adr/0006-claude-code-first.md)) |
| `gate/` | Run checks by stage, fast and full modes, timings, JSON results |
| `guard/` | Protected paths, forbidden added patterns, config that may only get stricter |
| `rules/` | The rule engine that runs a project's rule packs |
| `e2e/` | Select end-to-end specs by change; decide full runs |
| `dashboard/` | Live view, timing reports, the watchdog |

Rule for this folder: no tool, language or product names ([ADR 5](../docs/adr/0005-core-and-project-config.md)).
