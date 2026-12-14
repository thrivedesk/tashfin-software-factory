<p align="center">
  <img src="docs/assets/logo.svg" width="112" alt="Tashfin logo">
</p>

<h1 align="center">Tashfin Software Factory</h1>

<p align="center">
  <strong>Tell your agent what you want. Tashfin plans it, builds it, checks it, reviews it and lands it:<br>
  one task after another, unattended, on your own machine.</strong>
</p>

<p align="center">
  <a href="https://github.com/thrivedesk/tashfin-software-factory/releases"><img alt="Release" src="https://img.shields.io/github/v/release/thrivedesk/tashfin-software-factory?display_name=tag&include_prereleases&label=release&color=14b8a6"></a>
  <a href="https://github.com/thrivedesk/tashfin-software-factory/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/thrivedesk/tashfin-software-factory/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
  <img alt="macOS, Linux, WSL" src="https://img.shields.io/badge/runs%20on-macOS%20%7C%20Linux%20%7C%20WSL-lightgrey">
  <br>
  <a href="https://claude.com/claude-code"><img alt="Built for Claude Code" src="https://img.shields.io/badge/built%20for-Claude%20Code-D97757?logo=claude&logoColor=white"></a>
  <a href="https://bun.sh"><img alt="Bun 1.3+" src="https://img.shields.io/badge/Bun-1.3%2B-000000?logo=bun&logoColor=white"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20dependencies-0-brightgreen">
</p>

<table align="center">
  <tr>
    <td align="center"><strong>170+</strong><br><sub>tasks landed on one product</sub></td>
    <td align="center"><strong>5</strong><br><sub>agents</sub></td>
    <td align="center"><strong>3</strong><br><sub>stack presets, 2 more coming</sub></td>
    <td align="center"><strong>0</strong><br><sub>runtime dependencies</sub></td>
    <td align="center"><strong>100+</strong><br><sub>tests on real git repositories</sub></td>
  </tr>
</table>

Tashfin is an open-source software factory for [Claude Code](https://claude.com/claude-code). You start with one prompt to your
agent. A planning team of agents (a product owner and a CTO) interviews you, writes the product and engineering docs,
and turns them into a plan: tasks with dependencies and acceptance criteria, grouped in milestones. You approve twice.
Then the factory works through the plan in parallel lanes. Each task gets its own
worktree, ports and build cache, and one agent session that keeps its context from the first line of code to the
last review round. A task lands on `main` (or as a pull request) only when the factory itself, not the agent, has
re-run every check on the exact commit that lands and an independent reviewer has passed that commit.

## Copy, paste, build

Open Claude Code in an empty folder (or your repository), paste this, and fill in the three lines:

```text
Install Tashfin Software Factory and use it to build my product.

1. Install the CLI (needs Bun 1.3+ and git; macOS or Linux, Windows only through WSL): git clone
   https://github.com/thrivedesk/tashfin-software-factory.git ~/tashfin-software-factory, then in that folder run
   bun install and bun link. Run tashfin doctor and fix what it reports.
2. Read ~/tashfin-software-factory/llms.txt, then follow the kickoff skill
   (~/tashfin-software-factory/plugin/skills/kickoff/SKILL.md) in this folder. Its agents are in
   ~/tashfin-software-factory/plugin/agents/: where it says to spawn one, spawn a subagent with that file's
   instructions.

What I want: <the product, who it is for, the problem it solves>
Must be in the first release: <three to seven things>
Constraints: <preferred stack, hosting, budget, deadline, things to avoid>

Decisions I keep: money, legal, credentials, the brand name. Decide everything else as the product owner and CTO.
Interview me, write the PRD and stop for my approval; then the architecture, tashfin.yaml and the build plan, and
stop for my approval again. Then get the checks green, run tashfin start and give me the dashboard link.
```

Already have a plan (a spec, a superpowers plan, an issue list)? Replace step 2 and the lines after it with:
*"Follow ~/tashfin-software-factory/plugin/skills/operate/SKILL.md to build the plan in `<path>`."* With the
[plugin](#start-with-one-prompt) installed, Claude finds the skills and agents itself. Want to see it work
first? The [quick start](docs/quick-start.md) lands a tutorial task in a few minutes.

> **Status: 0.1.0, pre-alpha.** It runs on macOS and Linux (Windows only through WSL): the `tashfin` CLI, the queue,
> the launcher, the checks, the dashboard and the plugin's agents. Issues and pull requests are welcome. See
> [ROADMAP.md](ROADMAP.md). Not on npm yet: install it from the GitHub release tarball or run it from a checkout.
> What you need: [prerequisites](docs/quick-start.md#what-you-need).

**New here?** The [quick start](docs/quick-start.md) takes about ten minutes and ends with a task landed by an
agent; [the tutorial](docs/tutorial.md) builds a whole small plan.

---

## Contents

- [Copy, paste, build](#copy-paste-build)
- [The problem](#the-problem)
- [What Tashfin does about it](#what-tashfin-does-about-it)
- [How it works](#how-it-works)
- [Benefits](#benefits)
- [Why another software factory?](#why-another-software-factory)
- [Stacks](#stacks)
- [Start with one prompt](#start-with-one-prompt)
- [Already have a plan?](#already-have-a-plan)
- [The team and the lifecycle](#the-team-and-the-lifecycle)
- [The dashboard](#the-dashboard)
- [Where it comes from](#where-it-comes-from)
- [Repository layout](#repository-layout)
- [Safety](#safety)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Licence](#licence)

## The problem

Coding agents can now write most of a feature. Running them on a whole project is where it breaks down:

0. **Nobody wrote the plan.** An agent can build a task; deciding what the tasks are, in what order, with what
   acceptance and under which rules, is a product and architecture job that usually stays in someone's head.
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
| Nobody wrote the plan | A **planning team** (product owner and CTO agents) turns your goal into a PRD, an architecture and a plan, with two approvals from you. |
| You are the loop | A **queue** reads the plan, picks the next task whose dependencies have landed, and runs it. You read one report. |
| "Done" is the agent's word | The **launcher is the trust boundary.** It re-runs the full set of checks itself on the commit that lands, and a **guard** rejects changes that weaken a check (skipped tests, silenced lints, edited CI or protected files). |
| Every fix starts cold | **One agent session per task**, kept from plan to final review. A fix round costs minutes. |
| Review is missing or self-graded | **Independent reviewers** with fresh context read the diff, tiered by risk: one combined reviewer for normal tasks, specialist lenses and a synthesizer for risky ones. |
| Parallel runs collide | **Lanes** with atomic port claims, their own worktree and compose project, a warm build cache per lane, and disk rules that decide when another lane may start (the Rust preset also caps each lane's build jobs at an even share of the CPUs). |
| Long runs die quietly | The launcher **waits out usage limits and resumes the same session**; a **watchdog** restarts a stalled queue; every run leaves a full record on disk. |

## How it works

```
your prompt ──▶ KICKOFF: interview → research → PRD (✔ you) → architecture, SDLC → plan + tashfin.yaml (✔ you)
                                                                                       │
   ┌───────────────────────────────────────────────────────────────────────────────────┘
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

"Software factory" is already a crowded name (Factory AI, Mastra Factory, Warp Factories, Archon Software Factory)
and a crowded space: workflow engines such as Archon, planning frameworks such as BMAD and Spec Kit, agent platforms
such as OpenHands, parallel-session managers, and the vendors' own cloud agents. Several of them now cover parts of
what Tashfin does: dependencies between tasks, running a plan unattended, merge gates, waiting out usage limits, and
(BMad Loop) re-running your checks on the caught-up branch before landing.

Tashfin's focus is one question: **how do I get a whole written plan to `main`, unattended, on my own machine,
without trusting the agent's word?** The parts that answer it, together in one open-source tool:

1. a planning team that writes the PRD and the plan, then a queue that builds it without a person in the loop;
2. the launcher re-runs every check itself on the caught-up commit that lands, with no hosted CI needed;
3. a guard that fails a change that weakens a check (skipped tests, silenced lints, edited CI);
4. one session per task, so fixes keep their context, and it waits out usage limits in headless runs;
5. lanes with their own ports, compose project and warm build cache on one machine.

It is not a general workflow engine, not a hosted platform and not a chat front end, and it has real limits (Claude
Code only, one machine, no issue intake). [The comparison](docs/comparison.md) says which tools fit other needs. The
full argument is in [Why another software factory?](docs/why-another-factory.md).

## Stacks

A preset gives a project its checks and guard rules in one line of `tashfin.yaml`; `tashfin init` picks it for you.
Any other stack works with `preset: none` and your own checks.

| Stack | Preset | Checks out of the box | Status |
|---|---|---|---|
| <img src="https://cdn.simpleicons.org/typescript" width="16" alt=""> Node / TypeScript | `node` | `npm ci`, lint, typecheck, unit tests, build | ✅ available |
| <img src="https://cdn.simpleicons.org/python" width="16" alt=""> Python | `python` | `ruff check`, `ruff format --check`, `pytest` | ✅ available |
| <img src="https://cdn.simpleicons.org/rust/000000" width="16" alt=""> Rust | `rust` | `cargo fmt`, `clippy -D warnings`, `cargo nextest`, `cargo deny` | ✅ available |
| <img src="https://cdn.simpleicons.org/wordpress" width="16" alt=""> WordPress plugins | `wordpress` | PHPCS with WordPress standards, PHPStan, PHPUnit on wp-env, Plugin Check | 🗓️ v0.3.0 |
| <img src="https://cdn.simpleicons.org/shopify" width="16" alt=""> Shopify apps and themes | `shopify-app`, `shopify-theme` | app config validation, app security check, Theme Check | 🗓️ v0.4.0 |
| Anything else | `none` | the checks you list in `tashfin.yaml` | ✅ available |

Works with Docker Compose services, Playwright end-to-end tests, git worktrees and GitHub pull requests.

## Start with one prompt

Install the plugin, open Claude Code in an empty folder or your repository, and tell it what you want:

```text
Use Tashfin to build this product from scratch.

What I want: <the product, who it is for, the problem it solves>
Must be in the first release: <three to seven things>
Constraints: <preferred stack, hosting, budget, deadline, things to avoid>
Decisions I keep: money, legal, credentials, the brand name. Decide everything else as the product owner and CTO.

Run the Tashfin kickoff: interview me, research, write the PRD and stop for my approval, then the architecture,
SDLC docs, tashfin.yaml and the build plan, and stop for my approval again. Then get the checks green, start the
queue and give me the dashboard link.
```

Nobody writes `tashfin.yaml` or the plan by hand: the CTO agent writes both from your approved PRD and the code that
exists. There are prompts for an existing codebase and for adding work to a running project in
[Getting started](docs/getting-started.md).

```bash
# Claude Code
/plugin marketplace add thrivedesk/tashfin-software-factory
/plugin install tashfin@thrivedesk

# the CLI the queue runs on (Bun 1.3+): the GitHub release tarball, or a checkout with bun install && bun link
bun add -g https://github.com/thrivedesk/tashfin-software-factory/releases/download/v0.1.0/tashfin-0.1.0.tgz
cd <your project> && tashfin init
tashfin doctor             # the machine and the project are ready, or what to fix
tashfin queue --dry        # what runs first
tashfin start              # the queue and the dashboard, http://127.0.0.1:7777
tashfin status             # one line: what it is doing, what needs you
```

## Already have a plan?

Tell Claude: *"Use Tashfin to build this plan."* It converts your plan (a superpowers plan, a spec, an issue list) into
Tashfin's tasks, shows you the milestones, runs `tashfin start`, and waits in the background while the dashboard shows
the build live, until it says **Completed**. [The walkthrough](docs/walkthrough.md). Agents driving Tashfin read
[docs/agents/](docs/agents/README.md) (or [`llms.txt`](llms.txt)).

## The team and the lifecycle

Tashfin brings a full SDLC, not just a build loop. Each role has one job, writes to known files, and knows what it
may decide and what it must escalate. During a run the builder does not call the planning agents: it decides by what
they wrote (the PRD, the architecture, `plan/decisions.md`), or stops as `blocked` with `flow.decide: owner`.

| Role | Who | Does |
|---|---|---|
| Owner | you | the goal, two approvals before the build, the decisions you keep (money, legal, credentials, brand) |
| Product owner | agent | vision, personas, the PRD with testable acceptance, the release plan; answers product questions when you ask it between runs |
| CTO | agent | architecture, ADRs, coding standards, testing strategy, `AGENTS.md`, the plan and `tashfin.yaml`; answers technical questions between runs |
| Builder | agent, one session per task | plans, builds, fixes and answers review for one task |
| Reviewers | read-only agents | judge each commit through lenses tiered by risk |
| Investigator | read-only agent | traces the root cause after repeated red rounds |
| Launcher and queue | programs | decide green on the commit that lands; order the work |

```
discover ─▶ define (PRD ✔) ─▶ design ─▶ plan (✔) ─▶ build, task by task ─▶ verify (milestone journey ✔) ─▶ release (✔)
```

Milestones are vertical slices: a clickable prototype first for products with a UI, then one user path at a time made
real, each closed by an end-to-end journey test. Details: [the lifecycle](docs/sdlc.md) and [the team](docs/team.md).

## The dashboard

A live view on `http://127.0.0.1:7777`:

- **Is it really working?** The queue's heartbeat, Docker, disk, memory and pauses, and for each lane whether it is
  building, running checks, waiting for a usage limit to reset, or has gone quiet. All in plain words.
- **Now building:** each lane's task, its six steps (plan, build, checks, review, final check, land), what it is doing
  now, its check runs and review findings, the decisions it made on its own, and links to every document of the run.
- **All tasks** by milestone with a progress bar, and the recent events.
- **Reports:** average time per step and per check across runs, and a page per task showing where its time went,
  whether review caught problems and fixes were verified, and what the final check really ran on the landed commit.

[The dashboard, panel by panel](docs/dashboard.md).

## Where it comes from

Tashfin has already built **two products**, with the planning team writing the plan and the queue building it. On one of them, a Rust + TypeScript SaaS with a web app, background workers, two databases
and end-to-end tests on Docker Compose, it landed **more than 170 tasks between 2026-11-13 and 2026-12-07**, most of
them unattended, each through the full check-and-review flow. Measured over those runs, time splits roughly **54%
building, 34% review and fixes, 11% the launcher's final check**.

That history is why the design is opinionated: every rule here comes from a run that went wrong without it. The code
was then extracted from those products: the core holds no project's names or rules, and that product's own plan and
checks load on the core from its own config alone.

Configuration is one file, `tashfin.yaml`, plus a `tashfin/` folder, written by the CTO agent (or started by
`tashfin init`): [docs/design/configuration.md](docs/design/configuration.md); the plan format:
[docs/design/task-format.md](docs/design/task-format.md); a full example: [examples/rust-react/](examples/rust-react/).

## Repository layout

The repository. The release tarball ships the parts a user needs: `src/`, `presets/`, `plugin/`, `.claude-plugin/`,
`schemas/`, `examples/`, `docs/` and the top-level documents.

```
README.md              this file
ROADMAP.md             what is done and what is planned
CHANGELOG.md           what changed, per release
CONTRIBUTING.md        how to work on Tashfin
CODE_OF_CONDUCT.md     how we treat each other
SECURITY.md            how to report a vulnerability
SUPPORT.md             where to ask for help
GOVERNANCE.md          who decides what
AGENTS.md, CLAUDE.md   rules for coding agents working on this repository
docs/                  getting started, the problem and solution, how it works, the team, the lifecycle,
                       the dashboard, comparison, safety, licensing, design drafts, ADRs
plugin/                the Claude Code plugin: the kickoff and operate skills and the agents (product owner,
                       CTO, builder, reviewer, investigator)
.claude-plugin/        the marketplace entry that installs the plugin
src/                   the CLI and core: init, plan, queue, run, gate, guard, rules, lanes, e2e, dashboard
presets/               default checks per stack: Rust, Node/TypeScript, Python
schemas/               JSON Schemas for tashfin.yaml and the task file
examples/              the tutorial project and sample configs: a small Node service, a Rust + React app, the sandbox
tests/                 tests of the factory itself
.github/               issue and pull request templates, code owners
```

## Safety

Tashfin runs coding agents **with your user's permissions on your machine** and can land code on your main branch.
The guard, the launcher's final check and the review protect against an agent's mistakes and shortcuts. They do not
protect against an agent that sets out to do harm. Read [the safety model](docs/safety-model.md) before you point it
at anything you care about. The defaults: `tashfin init` writes `land.mode: pr` when the repository has a remote
(else `main`), protected paths are on, and the agent is told never to read secrets files. The
[container sandbox](docs/sandbox.md) is optional and **experimental** in 0.1.0: it narrows what the agent can reach,
but it is not yet a hard security boundary.

Tashfin runs the unmodified Claude Code CLI with your own login or API key. For unattended, team or commercial use,
use an Anthropic API key; see [costs and usage limits](docs/costs-and-usage-limits.md#your-account-and-anthropics-terms).

## Roadmap

| Release | What |
|---|---|
| **0.1.0** | The first public release: the CLI, the queue, the launcher, the checks, the dashboard, the plugin; Node/TypeScript, Rust and Python presets |
| **0.2.0** (planned) | Sandbox hardening; in pull-request mode, the queue waits for merges instead of ending |
| **0.3.0** (planned) | A WordPress preset |
| **0.4.0** (planned) | A Shopify preset |

Details and exit criteria: [ROADMAP.md](ROADMAP.md).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how we work, and the
[code of conduct](CODE_OF_CONDUCT.md) applies to everyone.

## Licence

[MIT](LICENSE), copyright [ThriveDesk](https://github.com/thrivedesk). Free for any use, commercial included. The licence
covers the code, not the Tashfin name.
