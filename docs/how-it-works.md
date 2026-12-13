# How it works

Before the first task, the **kickoff** turns your goal into the plan and the config: an interview, research, the
product owner's PRD, the CTO's architecture, SDLC docs, plan and `tashfin.yaml`, with your approval after the PRD and
after the plan ([getting started](getting-started.md), [the lifecycle](sdlc.md)). This page follows one task from
the plan to `main`, then explains the parts around it. Words in **bold** are defined
in the [glossary](glossary.md).

## The parts

| Part | Job |
|---|---|
| **Kickoff** | Interviews you and coordinates the planning team until the plan and config are approved. |
| **Product owner, CTO** | Planning agents: they write the product and engineering docs, the plan and `tashfin.yaml`, and answer your questions between runs. During a run the builder decides by what they wrote. |
| **Plan** | The task file: ids, titles, dependencies, milestones, risk, acceptance criteria. |
| **Planner** (`tashfin plan`) | Reads the plan: status, what is next, the brief for a task, milestones, the guard. |
| **Queue** (`tashfin queue`) | Picks ready tasks, starts lanes, retries once, moves on, writes the report. |
| **Launcher** (`tashfin run`) | Runs one task: worktree, ports, environment, the agent session, the final check, landing. |
| **Checks** (`tashfin gate`) | The project's deterministic checks, in stages, with a fast mode and a full mode. |
| **Guard** | A built-in check that blocks protected-path edits and check-weakening changes. |
| **Builder agent** | One session per task: plans, builds, fixes, answers review. |
| **Reviewers** | Read-only, fresh-context agents that judge a diff through one or more lenses. |
| **Investigator** | A read-only agent that traces the root cause after repeated red rounds. |
| **Dashboard** | Live view of lanes and runs, time per phase and per check, review and check evidence. |
| **Watchdog** | Runs inside the dashboard. Restarts a stalled queue; the new queue adopts running lanes. |

## One task, start to finish

### 1. The queue picks a task

The queue reads the plan and the ledger of past runs. A task is **ready** when every dependency is on the base
branch (with `land.mode: pr`, its pull request is merged) and nothing is running it. The queue starts a **lane** only
when there is free disk for one; it never starts more than the configured maximum. There is no CPU gate; the Rust
preset caps each lane's build jobs at an even share of the CPUs.

### 2. The launcher prepares a lane

- a **worktree** on branch `feat/<id>` from the latest `main`;
- a **port block** claimed atomically, so two lanes never get the same ports;
- a compose project named after the task, when the project uses one;
- the lane's **warm build cache**, reused by every task on that lane;
- a **run directory** outside the repository, where every artifact of the run goes.

### 3. The builder agent plans and builds

The launcher starts one agent session with the **brief** (problem, outcome, invariants, acceptance, checks), the
**flow** (lean or thorough, review tier, round limits) and the project's rules. The agent:

1. reads only what the brief points to;
2. writes a short **plan** (with `--plan-gate`, it waits for your approval or revision);
3. builds, running the **fast checks** (only what the change touches) as it goes;
4. commits, then runs the full checks without end-to-end tests **in the background while the review round starts**
   on the same commit.

### 4. Review

Which reviewers run is set by the **tier**:

- **normal:** one `combined` reviewer that writes the verdict;
- **high:** a `code` reviewer and two specialist lenses, then a `synthesize` reviewer that writes one verdict;
- **thorough mode:** every lens that applies, then the synthesizer.

Reviewers are read-only and see the diff fresh. A verdict names the commit it judged.

### 5. The fix ladder

If checks or review come back red, the agent fixes and goes again, within limits:

```
fix rounds → investigate (read-only root cause) → last fix round → stuck
```

With the default `flow.fix_rounds: 3`, that is two fix rounds, the investigation, then the third round. Thorough mode
gets one more round and may restart once after the investigation.

`stuck` is an honest outcome with a reason, not a failure to hide. A task whose last round ends right after it
committed the requested correction gets one verification round before it counts as stuck.

### 6. The launcher's final check (the trust boundary)

When the agent says `ready`, the launcher, not the agent:

1. merges the latest `main` into the branch (a conflict goes back to the agent, with a new review round);
2. runs the **full checks** on that commit, including the end-to-end specs related to the change (every spec at a
   milestone's closing task, or after a set number of landings without a full run);
3. requires a review verdict for **that exact commit**;
4. if another lane landed meanwhile, catches up and checks again, under a landing lock.

### 7. Landing

One lane lands at a time. Modes:

- `pr`: push the branch and open a pull request (`tashfin init` writes this when the project has a remote);
- `main`: squash onto `main` with the commit message `<ID>: <title>`, pushed when there is a remote;
- `none`: keep the branch (`tashfin run` only; the queue always lands).

The queue marks the task landed. With `main`, tasks that depended on it become ready at once. With `pr`, they become
ready once you merge the pull request. If nothing else can start meanwhile, the queue ends; merge, then run
`tashfin start` again.

### 8. If it doesn't land

The task gets **one retry** on its existing branch, with the reason as guidance (and, when the last attempt ended
right after a correction, a review of that correction first). After that the queue goes on with tasks that do not
depend on it, and the report lists it under "needs you". To try it again after fixing the cause, rearm it
([troubleshooting](troubleshooting.md#give-a-task-fresh-attempts)).

## Around the task

### Decisions

`flow.decide` in `tashfin.yaml` sets this for every run, the queue's included; `tashfin run --decide` overrides it
for one run. With `owner` (the default) a run stops as `blocked` when it needs a decision nobody wrote down. With
`auto` it takes the decision the way the project's written rules say, cheapest to reverse first, and records it in
the run's decisions file and the report. Money, credentials, legal commitments, the brand and changing what a task
delivers are never decided automatically. This boundary is a rule the builder follows, not a check in code.

### Usage limits

When the agent CLI hits a usage limit, the launcher reads the reset time, waits, and resumes the **same session**.

### Stalls and sleep

Every child process has a timeout, so the queue loop cannot hang. The queue writes a heartbeat; when it goes stale,
the dashboard's watchdog restarts the queue, at most once per interval, and the new queue adopts running lanes. The
watchdog runs only while the dashboard runs, and only while the queue's `queue.pid` file exists: a queue that ended
or that you stopped stays stopped. The
factory never changes your machine's power settings.

### Disk

Each lane reserves its expected footprint. Below a floor no lane starts; below a higher line, finished lanes' build
caches are removed at once; idle caches over a size cap are trimmed. The factory deletes only its own files.

### Records

Each run directory holds: the input and brief, the plan, decisions, an implementation summary, the ladder, every
check result with its logs, every review round's reports and verdict, investigations, the agent's claimed result,
the launcher's final check and verified outcome, and the session and event logs.

## Configuration

Everything project-specific lives in `tashfin.yaml` and a `tashfin/` folder: checks, the end-to-end map, guard rules,
rule packs, the task file location, prompt fragments, ports, the compose file and the landing mode. The reference:
[design/configuration.md](design/configuration.md).
