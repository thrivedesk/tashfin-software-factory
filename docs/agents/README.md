# Tashfin for agents: the reference

Written for a coding agent that drives Tashfin for a person: what each command does, what it prints, its exit code,
and where every file is. The how-to for a whole build from an existing plan is the plugin's
[`operate` skill](../../plugin/skills/operate/SKILL.md); for a project with no plan yet, the
[`kickoff` skill](../../plugin/skills/kickoff/SKILL.md).

Run every command from inside the project's git checkout.

In this page, **`<state>`** is the project's state directory: `~/.tashfin/projects/<project name>/`, or the value of
`$TASHFIN_HOME` when it is set. The project name is `project.name` in `tashfin.yaml`.

## Commands

| Command | Does | Exit |
|---|---|---|
| `tashfin init [--preset rust\|node\|python\|none] [--name n]` | writes `tashfin.yaml`, `plan/tasks.yaml`, `plan/decisions.md`, `AGENTS.md`, `tashfin/prompts/tashfin.md` where missing; never overwrites; prints `wrote`/`kept` per file | 0 |
| `tashfin init --example <tutorial\|minimal\|rust-react\|sandbox>` | copies an example into the project file by file, keeping files already there; `tutorial` is a whole small project ([tutorial](../tutorial.md)) | 0, 1 unknown name |
| `tashfin doctor` | one line per probe (`ok`, `warn`, `fail`) with the fix under each failure: Bun, git, the agent CLI; inside a project `tashfin.yaml`, the plan, the default branch, landing (`gh` signed in for `pr`), the container runtime when needed, disk | 0 nothing fails, 1 something must be fixed |
| `tashfin plan check` | validates the plan against `schemas/tasks.schema.json`: ids, deps, cycles, milestones | 0 valid, 1 problems listed |
| `tashfin plan status` | milestones in order, each task `[x]` landed, `[>]` ready, `[ ]` waiting, `[-]` deferred or in a held milestone (the reason shown) | 0 |
| `tashfin plan next` | the next ready task's id | 0 a task is ready, 1 nothing is ready (prints an empty line) |
| `tashfin plan brief <ID>` | the exact brief the builder gets | 0 |
| `tashfin plan milestone [<ID>\|next\|clear]` | lets only one milestone's tasks start (an allow-list), the next one, or lifts it | 0 |
| `tashfin gate --list [--fast]` | which checks apply now, and why the others don't | 0 |
| `tashfin gate [--fast] [--only a,b]` | runs the checks; prints a JSON result | 0 green, or a `--fast` run with no failure (a fast run never counts as green: `green` stays `false`); 1 a check failed |
| `tashfin run <ID> [--land pr\|main\|none] [--guidance "…"] [--decide auto\|owner] [--plan-gate] [--approve-gate]` | builds one task now, in the foreground. `--land none` keeps it on its branch (only `run` accepts `none`; the queue always lands). `--decide` overrides `flow.decide`; `--plan-gate` stops after the plan, `--approve-gate` before landing | 0 `landed`, `ready`, `awaiting-plan` or `awaiting-approval`; 1 `stuck`, `blocked`, `refused` or an error |
| `tashfin runs [<ID>]` | one line per run: directory, outcome, minutes, the agent's cost estimate (`~$0.63`), where it landed | 0 |
| `tashfin start [--port 7777] [--lanes n] [--only A,B] [--land pr\|main] [--no-dashboard]` | the queue and the dashboard in the background; prints the link. Returns at once. Without the dashboard there is no watchdog | 0 started (or started and already finished), 1 did not start (its output is printed) |
| `tashfin status [--json]` | one line: headline, landed count, what each lane builds, what needs the owner | 0 completed, 10 running, 11 finished with tasks needing the owner, 12 stopped |
| `tashfin wait [--timeout min]` | blocks until the build stops running; prints a line on each change | as `status` |
| `tashfin queue --dry` | what would run first, lanes, disk, how tasks land | 0 |
| `tashfin queue [--land pr\|main]` | the queue in the foreground (prefer `tashfin start`). It refuses `--land none`: the queue lands what it builds | 0 every task it could start landed, 1 a task used both attempts |
| `tashfin queue --pause [--only A,B]` / `--resume` | nothing new starts (but the listed ids) / lift it; running tasks finish | 0 |
| `tashfin stop [--all]` | stops the queue and its running tasks (their branches keep the work); `--all` also the dashboard | 0 |
| `tashfin approve <ID> [--revise "…"]` | approves what a run stopped on: its plan (`awaiting-plan`, from `--plan-gate`) or its reviewed change (`awaiting-approval`, from `--approve-gate`), or sends it back with `--revise` | as `run` |
| `tashfin dashboard [--port 7777]` | the dashboard in the foreground, on `127.0.0.1` only; it also runs the queue's watchdog | runs until stopped |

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
| `final.json` | `outcome` (`landed`, `ready`, `refused`, `stuck`, `blocked`, `awaiting-plan`, `awaiting-approval`), `reason`, `head`, `branch`, `landed`, `minutes`, `cost_usd` (the agent CLI's estimate, when it reports one) |
| `result.json` | what the builder declared: `status` and `reason` |
| `report.md` | the builder's account of the task |
| `contract.md`, `plan.md`, `implementation.md` | what it agreed to build, its plan, what it did per round |
| `review/report.md`, `review/verdict.json` | the review and its verdict for the exact HEAD (`ready`, `counts`, `open`) |
| `gate-<n>.json`, `final-gate.json` | each check run; `final-gate.json` is the launcher's own on the commit that lands |
| `investigation-<n>.md` | the investigator's root cause after repeated red rounds |
| `decisions.md` | decisions the builder took on its own (`flow.decide: auto` or `--decide auto`) |
| `log.jsonl`, `session.jsonl` | the launcher's events; the agent session's stream |

## Outcomes and what to do

| Outcome | Meaning | Next |
|---|---|---|
| `landed` | squashed onto `main`, or a pull request opened (`land: pr`) | nothing; with `pr`, the owner merges the pull request (see exit 11 below) |
| `ready` | checked and reviewed, kept on its branch `feat/<id>` (`tashfin run <ID> --land none`) | the owner reviews and merges `feat/<id>` |
| `blocked` | a decision belongs to the owner (`flow.decide: owner`), or the docs don't settle it | ask the owner one question with the options; write the answer in `plan/decisions.md`; then [rearm](#rearm-a-task) it |
| `stuck` | the fix rounds ran out, or the session ended without a result | read `investigation-*.md` and the last `gate-*.json`; propose guidance, a split, or a plan change; then rearm it, or run it once by hand with `tashfin run <ID> --guidance "…"` |
| `refused` | the launcher's own check was red on the commit that would land, or `main` kept moving | read `final-gate.json`; as stuck |
| `awaiting-plan` | the builder stopped for plan approval (`--plan-gate`) | show the owner `plan.md`; `tashfin approve <ID>` or `--revise "…"` |
| `awaiting-approval` | checked and reviewed, stopped before landing (`--approve-gate`) | show the owner the diff and `review/report.md`; `tashfin approve <ID>` lands it, `--revise "…"` sends it back |

The queue tries each task at most twice; the second attempt gets the first one's reason as guidance. A task that
used both attempts waits for the owner, and `tashfin status` lists it under "needs you".

### Rearm a task

To give a task fresh attempts, after fixing what stopped it:

```bash
echo API-04 >> ~/.tashfin/projects/<project>/queue.rearm   # or $TASHFIN_HOME/queue.rearm
tashfin start                                               # needed when the queue has ended (status exit 11 or 12)
```

A running queue reads `queue.rearm` on its next turn (about a minute). A queue that has ended reads it only when it
starts again. Restarting without `queue.rearm` keeps the attempt count, so the task still does not start.

### Exit codes of `tashfin status` and `tashfin wait`

| Exit | State | Next |
|---|---|---|
| 0 | completed: every task of the plan landed | tell the owner; nothing to do |
| 10 | running | keep waiting (`tashfin wait` in the background) |
| 11 | finished: the queue ended with tasks it could not land or start (`needsYou`) | for each task, read its last run and act on its outcome above. With `land.mode: pr`, tasks may only be waiting for open pull requests: the owner merges them, then `tashfin start` and wait again |
| 12 | stopped: no queue runs and the build is not finished | `tashfin start` if the owner wants it running |

## Environment variables

| Variable | Effect |
|---|---|
| `TASHFIN_HOME` | replaces the project's state directory (use one per project) |
| `TASHFIN_MACHINE_DIR` | replaces `~/.tashfin/machine/` (machine-wide locks and port claims) |
| `TASHFIN_DASHBOARD_PORT` | the dashboard's port for `start` and `status` (default 7777) |
| `TASHFIN_PROGRESS_ISSUE` | a GitHub issue number: the queue keeps its body equal to `progress.md` (needs a remote and `gh`) |
| `TASHFIN_E2E=all` | every end-to-end spec on each gate, not only the ones related to the change |
| `TASHFIN_E2E_FULL_EVERY` | overrides `e2e.full_every`: a full end-to-end run after this many landings |
| `TASHFIN_QUIET` | the queue and the launcher stop echoing their JSON events to the terminal |
| `TASHFIN_WAIT_MS` | how often `tashfin wait` looks, in milliseconds (default 30000) |

Set by Tashfin inside a lane, for checks and the agent to read: `TASHFIN_PORT_BASE`, `TASHFIN_PORT_BLOCK`,
`TASHFIN_LANE`, `TASHFIN_LANE_DIR`, `TASHFIN_LANES`, `TASHFIN_TASK`, `TASHFIN_STATE`. For Tashfin's own tests only:
`TASHFIN_AGENT_CMD`, `TASHFIN_QUEUE_TICK_MS`, `TASHFIN_RETRY_PAUSE_MS`.

## Rules for agents

- Never edit `tashfin.yaml`, `tashfin/`, protected paths or the checks to get a task through; fix the code or the plan.
- Never commit to the default branch while the queue runs: pause first (`tashfin queue --pause`), then resume.
- Never decide money, legal commitments, credentials, the brand or scope: those are the owner's.
- Don't poll in the foreground: `tashfin wait` in the background, and act when it exits.
