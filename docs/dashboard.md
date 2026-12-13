# The dashboard

A live web view of the factory, served on your machine. It answers three questions at a glance: **is it really
working, what is it doing right now, and where does the time go?**

```bash
tashfin dashboard            # http://127.0.0.1:7777 (tashfin start runs it in the background)
```

It reads the factory's own files (the ledger, run directories, heartbeats), so it never slows the queue, and it also
runs the [watchdog](how-it-works.md#stalls-and-sleep) that restarts a stalled queue. The watchdog runs only while the
dashboard runs: with `tashfin start --no-dashboard`, nothing restarts a stalled queue.

## Live view (`/`)

```
┌ Tashfin · live build  my-app ─────── ● Working ── ▓▓▓▓▓▓▓▓░░░░ 42 of 67 tasks on main ── Task reports ─┐
│ ┌ Is it really working? ──────────────────────────┐  ┌ All tasks ───────────────┐                      │
│ │ ● Queue process  running 9 h, 2 lanes, loop 4 s  │  │ CORE  ✓ API-01 ✓ API-02  │                      │
│ │ ● Docker  answering    ● Disk  61 GB free        │  │ AUTH  ✓ AU-01 ◐ AU-02    │                      │
│ │ ● AU-02: running browser tests, 6 min so far     │  │       ○ AU-03 ○ AU-04    │                      │
│ └──────────────────────────────────────────────────┘  │ BILL  ○ BL-01 …          │                      │
│ ┌ Now building AU-02 ── Sign-in with email code ───┐  └──────────────────────────┘                      │
│ │ Started 10:42 · 38 min so far · tasks take ~55   │                                                    │
│ │ Doing now: running the full checks               │                                                    │
│ │ Steps  ✓ plan  ✓ build  ✓ checks  ◐ review  ○ final check  ○ land                                     │
│ │ Time per step so far · Documents · Check runs · Review: 1 round, 2 important findings                 │
│ │ Decisions it made on its own · Work saved so far · Helpers called                                     │
│ └──────────────────────────────────────────────────┘                                                    │
│ ┌ Recent ── 10:41 AU-01 landed · 10:42 AU-02 started · … ┐                                              │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Panel | What it shows |
|---|---|
| Header | the project, a health pill (working, waiting, stopped), a progress bar of tasks on `main`, and whether it lands on a remote or local `main` |
| **Is it really working?** | plain-language health checks: the queue process and its heartbeat, Docker, free disk against the start threshold, memory pressure, an owner pause, why new starts wait; and per lane: running checks, browser tests waiting for the shared end-to-end lock, waiting out a usage limit (with the resume time), a hung command, a launcher gone, or no activity for a long time |
| **Now building** (one per lane) | the task and title, time so far against the average task, what it is doing now and the agent's last words, the six steps (plan, build, checks, review, final check, land) with progress, time per step so far and the slowest operations, links to the run's documents (brief, plan, done criteria, what was built, decisions, fix rounds, review report, research notes), each check run with failures and seconds per check, review rounds with the verdict and finding counts, decisions taken on its own, commits so far, helper agents called |
| **Recent** | the latest events: started, landed, retried, stuck, waited |
| **All tasks** | every task grouped by milestone, with its status |

## Reading it

The pill in the header is the one thing to look at; its colour says whether you need to.

| Pill | Means | Do |
|---|---|---|
| ● **Working** (green) | at least one lane is busy and writing; `· 2 warnings` names health checks worth a look | nothing |
| ● **Completed · all N tasks landed** (green, with a banner) | every task of the plan is on the base branch | review what landed; add more to the plan |
| ● **Finished · N of M landed, K need you** (amber) | the queue ended with tasks it could not land or start: tasks that used both attempts, or (with `land.mode: pr`) tasks waiting for a pull request you have not merged yet | open each one under **Recent** or `tashfin runs <ID>`; [troubleshooting](troubleshooting.md#a-task-that-did-not-land). Waiting on pull requests: merge them, then `tashfin start` again |
| ● **Paused**, **Between tasks**, or a lane's state (amber) | nothing is building right now: your pause, or the reason new starts wait (disk, a usage limit, the end-to-end lock) | resume, or wait; the reason is in **Is it really working?** |
| ● **No activity — may be stuck (TASK)** or another red line (red) | a lane wrote nothing for 45 minutes with no check running, a command hangs, or a launcher is gone | open that lane; the watchdog restarts a dead queue on its own, a hung task you can `tashfin stop` and `tashfin start` again |
| ● **Queue stopped** (red) | no queue process | `tashfin start` |

In a lane, the six steps tell you where a task is: **plan** (it wrote its plan and contract), **build**, **checks**
(its own gate runs), **review** (the reviewer's rounds; findings and fixes are counted under it), **final check**
(Tashfin's own gate on the last commit) and **land**. A task that loops between review and checks is fixing findings;
the round count shows how many of `flow.review_rounds` it used.

`tashfin status` prints the same headline in the terminal, and its exit code tells a script the state: 0 completed,
10 running, 11 finished with tasks needing you, 12 stopped.

## Reports (`/reports`)

Across every finished run:

- **average minutes per step** (plan, build, checks, review, fixes, final check, land) with bars;
- **average seconds per check**, to find the slow ones;
- **every run** in a table: outcome, total time, longest step, check results, review rounds, problems found, fixes
  verified, and the final check's result.

## One task's report (`/report?task=<ID>`)

- time per step, with the longest marked;
- the slowest single operations, and where the agent's own commands went by kind of work;
- every check run: quick or full, result, minutes, slowest check; time per check;
- **Is the independent review working?** rounds, findings by severity, and whether each fix was verified;
- **Did the final check really check what landed?** the launcher's checks on the landed commit, each with its result
  and seconds.

## API (`/api`)

The live view's data as JSON, for your own scripts or a status bar.

## Notes

- It listens on `127.0.0.1` only. Exposing it beyond your machine is your choice; it has no login.
- Everything it shows is also on disk, in the run directories and the report, so nothing is lost when it is closed.
