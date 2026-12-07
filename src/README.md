# src: the core

The `tashfin` CLI and everything it runs. Bun and TypeScript, Node built-ins only.

| Module | Job |
|---|---|
| `cli.ts` | `tashfin` commands: init, plan, gate, run, approve, runs, queue, dashboard |
| `config/` | Load `tashfin.yaml`, apply the preset and defaults, validate against `schemas/` |
| `plan/` | Check the plan, status, the next ready task, briefs, milestone allow-lists |
| `init/` | `tashfin init`: detect the stack, write a starting config, plan, rules and prompt file, never overwrite |
| `queue/` | Pick ready tasks, start lanes within disk and the lane cap, retry once, pause and stop, the report and ledger; the watchdog |
| `lanes/` | Worktrees, atomic port claims, per-lane environment and CPU share, disk sweeps |
| `run/` | The launcher: worktree, brief, agent session, usage-limit waits, the final check on the HEAD that lands, landing |
| `agent/` | The agent CLI adapter: the builder, reviewer and investigator from `plugin/` plus the project's prompt files ([ADR 6](../docs/adr/0006-claude-code-first.md)) |
| `gate/` | Run checks by stage, fast and full modes, timings, JSON results, machine-wide locks |
| `guard/` | Protected paths, forbidden added patterns, config that may only get stricter, secrets files |
| `rules/` | The rule engine that runs a project's rule packs (`tashfin/rules/*.yaml`) |
| `e2e/` | Select end-to-end specs by change from the project's map; decide full runs |
| `dashboard/` | Live view, per-task timing reports, the watchdog's host |
| `core/` | Shell, git, paths, the ledger, small file helpers |

Rule for this folder: no project, product or person names ([ADR 5](../docs/adr/0005-core-and-project-config.md)).
Stack names appear only in `presets/` and in `init/`'s stack detection.
