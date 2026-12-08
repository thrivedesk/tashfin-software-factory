# Roadmap

Tashfin works today inside the project it was built for. This roadmap takes it from there to a public release any
team can install. Each milestone has exit criteria; a milestone is done when they hold, not when its tasks are
written.

## M0: docs, design and layout (done)

- README, problem and solution, benefits, why another factory, how it works, comparison, safety model, glossary.
- Contribution guide, code of conduct, security policy, support, governance, issue and pull request templates.
- Design drafts: [configuration](docs/design/configuration.md), [task format](docs/design/task-format.md), JSON
  Schemas, a minimal example. Decision records in [docs/adr/](docs/adr/).
- Getting started with one prompt, the team, the lifecycle (SDLC), the dashboard, licensing options.
- The plugin's first drafts: the kickoff skill and the product owner and CTO agents.

**Exit:** a reader can explain what Tashfin does, why, and how a project would configure it, without seeing code.

## M1: extract the core (done 2026-12-08)

1. **Core and project split** ([ADR 5](docs/adr/0005-core-and-project-config.md)): move the queue, lanes, port claims,
   worktrees, CPU and disk rules, launcher, ladder, final check, landing, usage-limit waits, dashboard, timing
   reports, end-to-end selection, guard engine and rule engine into `src/`. Everything project-specific moves to
   `tashfin.yaml` + `tashfin/`.
2. **Task format** with a JSON Schema; keep the planner's status, next, brief and milestone commands.
3. **Prompts as templates**: builder, reviewer (all lenses), investigator, with slots for project rules, stack notes
   and extra lenses. The first project's prompts become the Rust + React example.
4. **Presets**: Node/TypeScript and Rust (default checks, caches, fast-mode package selection, guard patterns).
5. **One CLI**: `tashfin init`, `plan`, `run`, `queue`, `gate`, `dashboard`; the kickoff calls it.
6. **The plugin complete** ([ADR 8](docs/adr/0008-claude-code-plugin-and-cli.md)): builder, reviewer and
   investigator agents next to the planning team; the kickoff tested on recorded sessions.
7. **Safe defaults**: land as pull request, protected paths on, secrets files never read.
8. **Clean history**: new code only; scanned for secrets, personal paths, emails and the first project's details.

**Exit:** the core has no reference to the first project; the first project runs on the extracted core with only
its own config.

**Met:** a privacy scan of the code, the plugin and the history finds no name, path, address or rule of the first
projects. On a copy of the second project, with only a `tashfin.yaml` of its own and its plan in the task format,
`tashfin plan check` accepts its 255 tasks in 41 milestones, `plan status` finds the 167 landed from git history,
`gate --list` applies its 17 checks, `queue --dry` picks the same next task, and the end-to-end selection equals the
old tool's on its last 8 landings. The Python preset came early (it was planned for M2).

## M2: portable and tested (done 2026-12-08)

- **Linux** alongside macOS: no APFS-only copies, no `caffeinate`, memory from `/proc/meminfo`.
- **Docker optional**: projects without compose work.
- **A test suite for the factory** in CI on both systems (the suites exist: [tests/README.md](tests/README.md)).
- **Optional container sandbox** for a lane's agent.

**Exit:** the suite runs green on macOS and Linux in CI.

**Met:** 88 tests green on `ubuntu-latest` and `macos-latest` in CI (and on Linux arm64 in a container); every suite
runs without Docker or a compose file. CI found one real Linux bug on the way (keep-awake that refused on servers
stopped the queue from starting). Also in M2, for the people and agents who will use it: `tashfin start`, `status`,
`wait` and `stop`, the dashboard's Completed state, the `operate` skill, the reference for agents and `llms.txt`.
The sandbox was hardened twice after automated security reviews (read-only git, private env file, the final check in
the container, admin files checked after every sandboxed command).

## M3: proof on the extracted core (set aside 2026-12-09)

The plan was to build a new, unrelated project end to end on the extracted core and publish its numbers. The owner
set it aside: the factory has already built several complete products, which is the proof M3 was meant to give.

## M4: ready to announce (in progress)

- Install (`bun add -g tashfin` or a single binary), quick start, a tutorial project.
- Docs: writing good tasks, configuring checks, reading the dashboard, costs and usage limits, troubleshooting.
- Everything on the [launch checklist](docs/launch-checklist.md) done.

**Exit:** someone outside the project installs it and lands a task by following the docs alone.

**Done so far:** the package installs with `bun add -g` from its packed tarball (a test installs it and runs it from
there), and a `release` workflow attaches the tarball to a GitHub release on a version tag (paused with CI while the
repository is private: `bun run ci` and `bun run release` run the same steps locally). A single binary is left
for later: Tashfin needs Bun at run time anyway (the queue, presets and checks run on it). `tashfin doctor` checks the
machine and the project and names the fix for each failure. `tashfin init --example tutorial` copies a tiny Bun
project whose three tasks landed with the real agent in about four minutes (about $1.50 at API prices). New pages:
[quick start](docs/quick-start.md), [tutorial](docs/tutorial.md), [writing tasks](docs/writing-tasks.md),
[configuring checks](docs/configuring-checks.md), [costs and usage limits](docs/costs-and-usage-limits.md),
[troubleshooting](docs/troubleshooting.md) and reading the dashboard; a test keeps every doc link, anchor and command
honest. Each run records the agent's cost estimate. A full-history secret scan is clean.

**Exit trial (2026-12-09):** an agent session with no knowledge of the project, given only the release tarball,
followed the README and the quick start, installed Tashfin and landed the tutorial's first task in about two and a
half minutes (the run itself 73 s, about $0.46). Its findings were fixed the same day: the install command needs the
tarball's absolute path, Bun's bin follows `BUN_INSTALL`, where `TASHFIN_HOME` puts state, the worktrees git lists,
and files the README linked that the package did not ship. A trial by a person outside the project is still worth
doing before M5.

**Left:** the owner's items on the launch checklist (name, ported-code ownership, vendor terms, business model,
contacts) and the repository settings (labels, branch protection, topics).

## M5: public release

- Repository public, licence in place, first tagged release, announcement.

## Later (not committed)

- Other agent CLIs behind the adapter ([ADR 6](docs/adr/0006-claude-code-first.md)).
- Chat and GitHub triggers; approvals from the dashboard.
- Running Tashfin's flow on top of other workflow engines.
- Planning agents (product and architecture) that write the plan the queue builds.
- Multi-machine lanes.
