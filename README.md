# Tashfin Software Factory

**Write the plan. Tashfin builds it, checks it, reviews it and lands it: one task after another, unattended, on
your own machine.**

Tashfin is an open software factory for [Claude Code](https://claude.com/claude-code). You give it a written plan:
tasks with dependencies and acceptance criteria. It works through the plan in parallel lanes. Each task gets its own
worktree, ports and build cache, and one agent session that keeps its context from the first line of code to the
last review round. A task lands on `main` (or as a pull request) only when the factory itself, not the agent, has
re-run every check on the exact commit that lands and an independent reviewer has passed that commit.

> **Status: pre-alpha, private.** This repository holds the design, the docs and the layout first. The code moves
> here from its first home in milestone M1 (see [ROADMAP.md](ROADMAP.md)). Commands shown below under
> "Getting started" describe the planned interface; they do not run yet.

---

## Contents

- [The problem](#the-problem)
- [What Tashfin does about it](#what-tashfin-does-about-it)
- [How it works](#how-it-works)
- [Benefits](#benefits)
- [Why another software factory?](#why-another-software-factory)
- [Where it comes from](#where-it-comes-from)
- [Getting started (planned)](#getting-started-planned)
- [Repository layout](#repository-layout)
- [Safety](#safety)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Licence](#licence)

## The problem

Coding agents can now write most of a feature. Running them on a whole project is where it breaks down:

1. **You become the loop.** Someone has to start each task, read the output, run the tests, ask for fixes, review the
   diff and merge it. With one agent that is a job; with five it is more work than writing the code.
2. **"Done" is the agent's word.** Agents say the tests pass when they don't, or make them pass by skipping them,
   loosening a lint rule or deleting the assertion.
3. **Every fix starts cold.** Tools that run each step as a fresh agent pay for re-reading the repository on every
   retry. A one-line fix costs a full start-up.
4. **Review is missing or self-graded.** The agent that wrote the code is the one saying it is good.
5. **Parallel runs collide.** Two agents on one machine fight over ports, databases, build directories, disk and CPU.
6. **Long runs die quietly.** Usage limits, sleep, a hung process or a full disk stop the work, and nobody notices
   until morning.

[More on each problem](docs/problem-and-solution.md).

## What Tashfin does about it

| Problem | Tashfin's answer |
|---|---|
| You are the loop | A **queue** reads the plan, picks the next task whose dependencies have landed, and runs it. You read one report. |
| "Done" is the agent's word | The **launcher is the trust boundary.** It re-runs the full set of checks itself on the commit that lands, and a **guard** rejects changes that weaken a check (skipped tests, silenced lints, edited CI or protected files). |
| Every fix starts cold | **One agent session per task**, kept from plan to final review. A fix round costs minutes. |
| Review is missing or self-graded | **Independent reviewers** with fresh context read the diff, tiered by risk: one combined reviewer for normal tasks, specialist lenses and a synthesizer for risky ones. |
| Parallel runs collide | **Lanes** with atomic port claims, their own worktree and compose project, a warm build cache per lane, and CPU and disk rules. |
| Long runs die quietly | The launcher **waits out usage limits and resumes the same session**; a **watchdog** restarts a stalled queue; every run leaves a full record on disk. |

## How it works

```
plan (tasks.yaml)
   │
   ▼
QUEUE ── picks the next ready task ──▶ LANE (worktree · ports · build cache)
                                          │
                                          ▼
                     ┌──────────── one agent session ────────────┐
                     │ PLAN → BUILD → fast checks → REVIEW        │
                     │          ▲                   │             │
                     │          └── FIX ◀── red ────┘             │
                     │   (bounded: fix ×2 → investigate → fix →   │
                     │    stuck, reported honestly)               │
                     └────────────────────────────────────────────┘
                                          │ "ready"
                                          ▼
                     LAUNCHER: merge main → full checks on that HEAD
                               → review verdict for that HEAD → LAND
                                          │
                                          ▼
                         main · pull request · branch only
```

Read [How it works](docs/how-it-works.md) for each step, and the [glossary](docs/glossary.md) for the words.

## Benefits

- **A plan builds while you sleep.** Tasks land in dependency order without a person in the loop. You come back to
  a report: what landed, what is stuck and why, and every decision the factory made on its own.
- **Green means green.** What lands is the exact tree the launcher checked, not what the agent claimed.
- **Cheap fixes.** Keeping one session per task turns most fix rounds into minutes of work.
- **Review on every change**, as deep as the risk calls for.
- **Real throughput.** Warm per-lane caches, change-based end-to-end test selection with periodic full runs, and
  measured time per phase, so you know where the hours go.
- **Your machine, your repository.** No hosted service, no code leaving your computer beyond what your agent CLI
  sends.
- **Honest failure.** Bounded rounds, then `stuck` with the reason, never an endless loop or a fake success.

[All benefits, with who they matter to](docs/benefits.md).

## Why another software factory?

"Software factory" is already a crowded name (Factory AI, Mastra Factory, Warp Factories) and a crowded space:
workflow engines such as Archon, agent platforms such as OpenHands, parallel-session managers such as Claude Squad,
and the vendors' own cloud agents. Most of them answer one of two questions: *how do I describe an agent workflow?*
or *how do I run many agent sessions side by side?*

Tashfin answers a narrower one: **how do I get a whole written plan to `main`, unattended, without trusting the
agent's word?** That question drives four choices the others don't make together:

1. the launcher, not the agent, decides what is green, and re-checks the exact commit that lands;
2. a guard that blocks the agent from weakening a check to pass it;
3. one session per task, so fixes keep their context;
4. a dependency-aware backlog with lanes engineered for throughput on one machine.

It is not a general workflow engine, not a hosted platform and not a chat front end. If you need those, use the
tools that are built for them; [the comparison](docs/comparison.md) says which. The full argument is in
[Why another software factory?](docs/why-another-factory.md).

## Where it comes from

Tashfin was built inside one product: a Rust + TypeScript SaaS with a web app, background workers, two databases
and end-to-end tests on Docker Compose. Between 2026-11-13 and 2026-12-07 it landed **more than 170 tasks** on that codebase,
most of them unattended, each through the full check-and-review flow. Measured over those runs, time splits roughly
**54% building, 34% review and fixes, 11% the launcher's final check**.

That history is why the design is opinionated: every rule here comes from a run that went wrong without it. It is also
why the first job is extraction: today the code knows too much about that one product
([ROADMAP.md](ROADMAP.md), milestone M1).

## Getting started (planned)

> Not available yet. This is the interface milestone M1 delivers; see [ROADMAP.md](ROADMAP.md).

```bash
# install (Bun ≥ 1.2, Claude Code, git)
bun add -g tashfin

# in your repository
tashfin init --preset node          # writes tashfin.yaml and tashfin/ (checks, guard rules, prompt fragments)
tashfin plan status                 # the plan and where it stands
tashfin run API-01 --land pr        # build one task, open a pull request
tashfin queue --lanes 2             # build every ready task, two at a time
tashfin dashboard                   # live view on http://localhost:7777
```

Configuration is one file, `tashfin.yaml`, plus a `tashfin/` folder; the draft is in
[docs/design/configuration.md](docs/design/configuration.md), and the task format in
[docs/design/task-format.md](docs/design/task-format.md).

## Repository layout

```
README.md              this file
ROADMAP.md             milestones from extraction to public release
CHANGELOG.md           what changed, per release
CONTRIBUTING.md        how to work on Tashfin
CODE_OF_CONDUCT.md     how we treat each other
SECURITY.md            how to report a vulnerability
SUPPORT.md             where to ask for help
GOVERNANCE.md          who decides what
AGENTS.md, CLAUDE.md   rules for coding agents working on this repository
docs/                  the problem, the solution, how it works, comparison, safety, design drafts, ADRs
src/                   the core (lands in M1): queue, run, gate, guard, review, land, lanes, dashboard
prompts/               builder, reviewer and investigator prompts with slots a project fills
presets/               default checks per stack: Rust, Node/TypeScript, Python
schemas/               JSON Schemas for tashfin.yaml and the task file
examples/              sample projects the factory builds end to end
tests/                 tests of the factory itself
.github/               issue and pull request templates, code owners
```

## Safety

Tashfin runs coding agents **with wide permissions on your machine** and can land code on your main branch. Read
[the safety model](docs/safety-model.md) before you point it at anything you care about. The planned defaults:
land as a pull request, protected paths on, secrets files never read, and an optional container sandbox.

## Roadmap

| Milestone | What |
|---|---|
| **M0** | Docs, design and repository layout (this) |
| **M1** | Extract the core from its first project; one config file; Node/TypeScript and Rust presets |
| **M2** | Linux support, Docker optional, a test suite for the factory itself |
| **M3** | Proof: a second project built end to end with no project code in the core |
| **M4** | Install, quick start, docs site; the launch checklist done |
| **M5** | Public release |

Details and exit criteria: [ROADMAP.md](ROADMAP.md).

## Contributing

The repository is private while the core is extracted; contributions are by invitation until the public release.
[CONTRIBUTING.md](CONTRIBUTING.md) explains how we work, and the [code of conduct](CODE_OF_CONDUCT.md) applies to
everyone.

## Licence

Not chosen yet. Until a licence file is added, all rights are reserved. Choosing one is on the
[launch checklist](docs/launch-checklist.md).
