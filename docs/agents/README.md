# Tashfin for agents: the reference

Written for a coding agent that drives Tashfin for a person: what each command does, what it prints, its exit code,
and where every file is. The how-to for a whole build from an existing plan is the plugin's
[`operate` skill](../../plugin/skills/operate/SKILL.md); for a project with no plan yet, the
[`kickoff` skill](../../plugin/skills/kickoff/SKILL.md).

Run every command from inside the project's git checkout.

## Commands

| Command | Does | Exit |
|---|---|---|
| `tashfin init [--preset rust\|node\|python\|none] [--name n]` | writes `tashfin.yaml`, `plan/tasks.yaml`, `plan/decisions.md`, `AGENTS.md`, `tashfin/prompts/tashfin.md` where missing; never overwrites; prints `wrote`/`kept` per file | 0 |
| `tashfin init --example <tutorial\|minimal\|rust-react\|sandbox>` | copies an example into the project file by file, keeping files already there; `tutorial` is a whole small project ([tutorial](../tutorial.md)) | 0, 1 unknown name |
| `tashfin doctor` | one line per probe (`ok`, `warn`, `fail`) with the fix under each failure: Bun, git, the agent CLI; inside a project `tashfin.yaml`, the plan, the default branch, landing (`gh` signed in for `pr`), the container runtime when needed, disk | 0 nothing fails, 1 something must be fixed |
| `tashfin plan check` | validates the plan against `schemas/tasks.schema.json`: ids, deps, cycles, milestones | 0 valid, 1 problems listed |
| `tashfin plan status` | milestones in order, each task `[x]` landed, `[>]` ready, `[ ]` waiting, `[-]` deferred | 0 |
| `tashfin plan next` | the next ready task | 0 |
| `tashfin plan brief <ID>` | the exact brief the builder gets | 0 |
| `tashfin plan milestone [<ID>\|next\|clear]` | lets only one milestone's tasks start (an allow-list), the next one, or lifts it | 0 |
| `tashfin gate --list [--fast]` | which checks apply now, and why the others don't | 0 |
| `tashfin gate [--fast] [--only a,b]` | runs the checks; prints a JSON result | 0 green, 1 red |
| `tashfin run <ID> [--land pr\|main] [--guidance "…"]` | builds one task now, in the foreground | 0 landed (or waiting for an approval), 1 otherwise |
| `tashfin runs [<ID>]` | one line per run: directory, outcome, minutes, the agent's cost estimate (`~$0.63`), where it landed | 0 |
| `tashfin start [--port 7777] [--lanes n] [--only A,B]` | the queue and the dashboard in the background; prints the link | 0 started (or already finished), 1 did not start (its output is printed) |
| `tashfin status [--json]` | one line: headline, landed count, what each lane builds, what needs the owner | 0 completed, 10 running, 11 finished with tasks needing the owner, 12 stopped |
| `tashfin wait [--timeout min]` | blocks until the build stops running; prints a line on each change | as `status` |
| `tashfin queue --dry` | what would run first, lanes, disk | 0 |
| `tashfin queue --pause [--only A,B]` / `--resume` | nothing new starts (but the listed ids) / lift it; running tasks finish | 0 |
| `tashfin stop [--all]` | stops the queue and its running tasks (their branches keep the work); `--all` also the dashboard | 0 |
| `tashfin approve <ID> [--revise "…"]` | approves a plan the builder stopped on (`--plan-gate`), or sends it back | 0 |
| `tashfin dashboard [--port 7777]` | the dashboard in the foreground | runs until stopped |

`tashfin status --json` gives:

```json
{ "state": "completed|running|finished|stopped", "headline": "Completed · all 12 tasks landed",
  "done": 12, "total": 12, "running": [{ "id": "API-04", "title": "…", "step": "Checks" }],
  "needsYou": ["API-07"], "dashboard": "http://127.0.0.1:7777" }
```

## Where things are

State lives outside the repository: `~/.tashfin/projects/<project name>/`. `TASHFIN_HOME` replaces that whole folder (so use one per project); machine-wide locks and port claims are in `~/.tashfin/machine/` (`TASHFIN_MACHINE_DIR` replaces it). Git registers the task worktrees and the `land` worktree kept there (`git worktree list`).

| Path | What |
|---|---|
| `queue.json` | the ledger: per task `status` (`landed`, `failed`, `running`), `attempts`, `reason`, `landed`, `minutes`, `run` |
| `queue.log` | the queue's events, one JSON object a line (`task.start`, `task.end`, `wait.disk`, `queue.end`, …) |
| `queue.out` | the queue's own output (read it when `start` or the queue fails) |
| `progress.md`, `report.md` | the plan's progress, and the last report: what landed, what needs the owner |
| `queue.pause`, `allow`, `queue.rearm` | pause list, milestone allow-list, task ids to give fresh attempts (read and deleted each loop) |
| `runs/<ID>_<time>/` | one directory per run, below |
| `worktrees/<ID>/` | the task's checkout while it runs |
| `lanes/<lane>/` | the lane's build caches, kept between tasks |

A run directory:

| File | What |
|---|---|
| `final.json` | `outcome` (`landed`, `refused`, `stuck`, `blocked`, `awaiting-plan`, `awaiting-approval`), `reason`, `head`, `branch`, `landed`, `minutes`, `cost_usd` (the agent CLI's estimate, when it reports one) |
| `result.json` | what the builder declared: `status` and `reason` |
| `report.md` | the builder's account of the task |
| `contract.md`, `plan.md`, `implementation.md` | what it agreed to build, its plan, what it did per round |
| `review/report.md`, `review/verdict.json` | the review and its verdict for the exact HEAD (`ready`, `counts`, `open`) |
| `gate-<n>.json`, `final-gate.json` | each check run; `final-gate.json` is the launcher's own on the commit that lands |
| `investigation-<n>.md` | the investigator's root cause after repeated red rounds |
| `decisions.md` | decisions the builder took on its own (`--decide auto`) |
| `log.jsonl`, `session.jsonl` | the launcher's events; the agent session's stream |

## Outcomes and what to do

| Outcome | Meaning | Next |
|---|---|---|
| `landed` | merged to `main`, or a pull request opened (`land: pr`) | nothing; with `pr`, dependents start once the owner merges |
| `blocked` | a decision belongs to the owner, or the docs don't settle it | ask the owner one question with the options; write the answer in `plan/decisions.md`; `echo <ID> >> <state>/queue.rearm` |
| `stuck` | the fix rounds ran out, or the session ended without a result | read `investigation-*.md` and the last `gate-*.json`; propose guidance (`tashfin run <ID> --guidance "…"`), a split, or a plan change |
| `refused` | the launcher's own check was red on the commit that would land, or `main` kept moving | read `final-gate.json`; as stuck |
| `awaiting-plan` | the builder stopped for plan approval (`--plan-gate`) | show the owner `plan.md`; `tashfin approve <ID>` or `--revise "…"` |

A task that failed twice is not retried by the queue: it waits for the owner. `tashfin status` lists it under
"needs you".

## Rules for agents

- Never edit `tashfin.yaml`, `tashfin/`, protected paths or the checks to get a task through; fix the code or the plan.
- Never commit to the default branch while the queue runs: pause first (`tashfin queue --pause`), then resume.
- Never decide money, legal commitments, credentials, the brand or scope: those are the owner's.
- Don't poll in the foreground: `tashfin wait` in the background, and act when it exits.
