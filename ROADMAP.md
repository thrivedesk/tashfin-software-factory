# Roadmap

Tashfin works today inside the project it was built for. This roadmap takes it from there to a public release any
team can install. Each milestone has exit criteria; a milestone is done when they hold, not when its tasks are
written.

## M0: docs, design and layout (current)

- README, problem and solution, benefits, why another factory, how it works, comparison, safety model, glossary.
- Contribution guide, code of conduct, security policy, support, governance, issue and pull request templates.
- Design drafts: [configuration](docs/design/configuration.md), [task format](docs/design/task-format.md), JSON
  Schemas, a minimal example. Decision records in [docs/adr/](docs/adr/).

**Exit:** a reader can explain what Tashfin does, why, and how a project would configure it, without seeing code.

## M1: extract the core

1. **Core and project split** ([ADR 5](docs/adr/0005-core-and-project-config.md)): move the queue, lanes, port claims,
   worktrees, CPU and disk rules, launcher, ladder, final check, landing, usage-limit waits, dashboard, timing
   reports, end-to-end selection, guard engine and rule engine into `src/`. Everything project-specific moves to
   `tashfin.yaml` + `tashfin/`.
2. **Task format** with a JSON Schema; keep the planner's status, next, brief and milestone commands.
3. **Prompts as templates**: builder, reviewer (all lenses), investigator, with slots for project rules, stack notes
   and extra lenses. The first project's prompts become the Rust + React example.
4. **Presets**: Node/TypeScript and Rust (default checks, caches, fast-mode package selection, guard patterns).
5. **One CLI**: `tashfin init | plan | run | queue | gate | dashboard`.
6. **Safe defaults**: land as pull request, protected paths on, secrets files never read.
7. **Clean history**: new code only; scanned for secrets, personal paths, emails and the first project's details.

**Exit:** the core has no reference to the first project; the first project runs on the extracted core with only
its own config.

## M2: portable and tested

- **Linux** alongside macOS: no APFS-only copies, no `caffeinate`, memory from `/proc/meminfo`.
- **Docker optional**: projects without compose work.
- **A test suite for the factory**: check runner and guard on fixture repos, the port-claim race, the queue's ready
  logic, end-to-end selection over recorded histories, landing under the lock.
- **Optional container sandbox** for a lane's agent.
- **Python preset.**

**Exit:** the suite runs green on macOS and Linux in CI.

## M3: proof on a second project

- Build a second, unrelated project end to end with the extracted core and no project code in it.
- Publish the numbers: tasks landed, stuck, time per phase.

**Exit:** a second project's plan lands through the factory with no change to `src/` made for that project.

## M4: ready to announce

- Install (`bun add -g tashfin` or a single binary), quick start, a tutorial project.
- Docs: writing good tasks, configuring checks, reading the dashboard, costs and usage limits, troubleshooting.
- Everything on the [launch checklist](docs/launch-checklist.md) done.

**Exit:** someone outside the project installs it and lands a task by following the docs alone.

## M5: public release

- Repository public, licence in place, first tagged release, announcement.

## Later (not committed)

- Other agent CLIs behind the adapter ([ADR 6](docs/adr/0006-claude-code-first.md)).
- Chat and GitHub triggers; approvals from the dashboard.
- Running Tashfin's flow on top of other workflow engines.
- Planning agents (product and architecture) that write the plan the queue builds.
- Multi-machine lanes.
