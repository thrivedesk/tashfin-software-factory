---
name: operate
description: Build a project with Tashfin from a plan that already exists, then run and watch the build. Use when the user asks to "use Tashfin", "build this with Tashfin", "start Tashfin", "hand this plan to Tashfin", "how is the build going", or has a written plan (a superpowers implementation plan, a spec with tasks, an issue list) they want built. Converts the plan to plan/tasks.yaml, gets the checks green, shows the owner the plan, starts the queue and the dashboard, waits in the background, and reports when it is completed or needs the owner. For a project with no plan yet, use the kickoff skill instead.
---

# Operating Tashfin

You turn a plan into Tashfin's task file, start the build, and watch it for the owner. Tashfin does the building:
each task runs in its own worktree with its own agent session, checks and review, and lands only when the launcher
re-ran every check on the commit that lands. You do not write the tasks' code yourself while the queue runs.

Reference for every command, file and exit code: `docs/agents/README.md` in the Tashfin package. It sits two folders
above this skill (`plugin/skills/operate/SKILL.md` → the package root), or find it from the installed CLI:
`dirname "$(dirname "$(readlink -f "$(command -v tashfin)")")"`.

**The state directory** (`<state>` below) is `~/.tashfin/projects/<project name>/`, where the project name is
`project.name` in `tashfin.yaml`; when `$TASHFIN_HOME` is set, it is that folder instead.

## 0. Preconditions

- A git repository with a clean working tree on the default branch. Commit or stash what is there, with the owner's OK.
- `tashfin --version` answers. If not: the owner installs it (`bun add -g` of the GitHub release tarball, or
  `bun install && bun link` in a checkout; `docs/quick-start.md`).
- `tashfin doctor` has no `fail` line. Each failure names its fix; the ones that need the owner (installing Claude
  Code or the GitHub CLI, signing in) you ask for, the rest (for example `land.mode` for a repository with no remote)
  you fix.
- No `tashfin.yaml` yet: run `tashfin init`. It detects the stack, writes `tashfin.yaml`, `plan/tasks.yaml`,
  `plan/decisions.md`, `AGENTS.md` and `tashfin/prompts/tashfin.md` where missing, and never overwrites.

## 1. Convert the plan

Read the whole plan first, and the spec it argues from. Then write `plan/tasks.yaml`
(format: `docs/design/task-format.md`; schema: `schemas/tasks.schema.json`).

| In the plan | In Tashfin |
|---|---|
| Goal, architecture, tech stack, global constraints | `AGENTS.md` (rules every session reads) or `tashfin/prompts/tashfin.md` (stack notes); never repeated per task |
| The spec or design doc | each task's `docs`, with the section when useful |
| One task (superpowers: `### Task N: …`) | one task, id `<PREFIX>-<n>` (`^[A-Z][A-Z0-9]*-[0-9]+$`) |
| Its name | `title` |
| Why it exists | `problem` (one or two sentences) |
| Its deliverable | `outcome`: what is true when it is done, one sentence |
| Its tests and their assertions, "Expected: PASS" commands, Review Focus lines it owns | `acceptance`: each a checkable sentence with the exact values |
| Files: Create / Modify / Test | `files` |
| Interfaces: Consumes | `deps` on the tasks that produce them; no other edges (extra edges serialise the queue) |
| Must not touch, constraints that apply to this task | `invariants` |
| Auth, payments, deletion, migrations, secrets | `risk: high` (three review lenses and a synthesizer) |

Do **not** copy the plan's step-by-step instructions or code bodies: the builder plans the how from the outcome and
acceptance. Fold setup or scaffolding-only tasks into the task that needs them; split a task that is more than one
reviewable change. Group tasks into milestones (`milestones:` with `id`, `title`, `closer`), each a slice a person
could try; for anything with a UI or an API, end each milestone with a journey task that walks the path end to end.

Then:

```bash
tashfin plan check        # fix every problem it names
tashfin plan status       # milestones in order, what is ready
tashfin gate --list       # which checks apply now; does the test command match the plan's stack?
```

If the plan's stack needs checks the preset lacks (a second language, a formatter, end-to-end tests), add them to
`checks_extra` in `tashfin.yaml`. If `main` has no code yet, the first task must be the scaffold that makes the checks
run; say so in its acceptance.

## 2. Show the owner, then start

Show: the number of tasks and milestones, the milestones in order with their closers, the high-risk tasks, how tasks
land (`land.mode`: `pr` opens pull requests the owner merges, and a task that depends on one starts only after it is
merged; `main` squashes onto main, pushed when there is a remote), how open questions are handled (`flow.decide`:
`owner` stops the task as `blocked`, `auto` decides and writes it down), and the checks. Wait for an OK.
Commit `tashfin.yaml`, `tashfin/`, `plan/` and `AGENTS.md` (with the owner's OK), then:

```bash
tashfin queue --dry       # what runs first, lanes, disk
tashfin start             # queue + dashboard in the background; prints http://127.0.0.1:7777
```

Give the owner the dashboard link and say what they will see: each lane's task and step, checks, review, and
"Completed" when every task has landed.

## 3. Wait without polling in the foreground

Run `tashfin wait` in the background (Claude Code: Bash with `run_in_background: true`) and end your turn; you are
woken when it exits. It prints a line whenever the headline or the landed count changes. Its exit code:

| Code | State | What you do |
|---|---|---|
| 0 | completed: every task landed | tell the owner; offer the reports (`/reports` on the dashboard) |
| 11 | finished: nothing more can start; some tasks need the owner (did not land, or wait for a pull request to be merged) | step 4 |
| 12 | stopped: the queue is not running (stopped, crashed, or never started) | `tashfin status`, then `queue.out` in the state directory; restart with `tashfin start` once the cause is clear |
| 10 | still running (only with `--timeout`) | wait again |

When the owner asks how it is going: `tashfin status` (one line per running task) and the dashboard link.

## 4. When tasks need the owner

`tashfin status` lists them; `tashfin runs <ID>` shows each run's outcome and directory. In the run directory,
`final.json` has the outcome and reason, `report.md` the builder's account, `review/report.md` the review.

- **Waiting for a merge** (`land.mode: pr`): the task has no failed run; a dependency's pull request is still open.
  List the open pull requests (`gh pr list`) and ask the owner to merge them. Once merged, run `tashfin start` and
  wait again (step 3).
- **blocked**: a decision the owner keeps, or one the docs don't settle. Put the question to the owner in one
  sentence with the options. Write the answer in `plan/decisions.md`, then rearm the task (below).
- **stuck**: the fix rounds ran out. Read the investigator's notes (`investigation-*.md`) and the last gate's failing
  check. Propose to the owner: guidance (in the task or `plan/decisions.md`), a split of the task, or a change of
  plan. Then rearm it. For one run by hand instead: `tashfin run <ID> --guidance "…"`.
- **refused**: the launcher's own check was red on the commit that would land. Same as stuck: read `final-gate.json`.

**Rearm** gives a task fresh attempts (the queue tries each task twice, and a plain restart keeps that count):

```bash
echo <ID> >> <state>/queue.rearm   # one id per task, for example ~/.tashfin/projects/my-app/queue.rearm
tashfin start                       # the queue has ended at exit 11; it reads queue.rearm when it starts
```

Then wait again (step 3). A running queue reads `queue.rearm` on its next turn without a restart.

## Rules

- Never change `tashfin.yaml` checks, `tashfin/` or the guard to get a task through. A red check is fixed in the code.
- Never commit to the default branch while the queue runs; ask the owner to pause first (`tashfin queue --pause`).
- Never decide what the owner keeps (money, legal, credentials, the brand, scope). Ask.
- Plain words with the owner: which task, what happened, what you need from them.
