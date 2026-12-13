# Costs and usage limits

Tashfin itself is free (MIT). What a build costs is the coding agent's usage: every task is one Claude Code session,
and the reviewers it calls run inside it.

## How you pay for the agent

- **An API key** (`ANTHROPIC_API_KEY` in the environment `claude` runs in): billed per token by your API account.
  Use this for unattended, team or commercial use.
- **A Claude subscription**: `claude` signed in with your own account. Tasks use your plan's usage, and a long build
  will meet its limits; Tashfin waits them out (below). How headless (`claude -p`) use is counted and billed on a
  plan depends on the plan and on Anthropic's current terms: check them before a long build.

Either way, Claude Code reports what each session would cost at API prices, and Tashfin records it.

## Your account and Anthropic's terms

Tashfin runs the unmodified Claude Code CLI (`claude`) on your machine, with your own login or your own API key. It
never shares, pools or rotates accounts or tokens, and it sends nothing to any service of its own.

For unattended, team or commercial use, use an Anthropic API key (`ANTHROPIC_API_KEY`). Subscription plans are meant
for individual use. Anthropic's terms are the authority, and they change: read the current ones (Claude Code's
[legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) page) before you run a build.

## What a task costs

```bash
tashfin runs
```

```text
TEXT-01_2026-12-08T19-19-23        landed · 2 min · ~$0.63 · main @ 1d49d55 (local, no remote)
TEXT-02_2026-12-08T19-21-19        landed · 1 min · ~$0.38 · main @ 14a1ed6 (local, no remote)
TEXT-03_2026-12-08T19-22-35        landed · 1 min · ~$0.47 · main @ ed5f804 (local, no remote)
```

Those are the [tutorial's](tutorial.md) tasks: tiny, in a tiny repository. A task in a real codebase reads much more
code and runs longer checks, and costs many times that. Measure your own: run the first few tasks of a plan one at a
time (`tashfin run <ID>` or `tashfin queue --max-tasks 3`), then look at `tashfin runs` before starting the rest. The
estimate is in each run's `final.json` as `cost_usd`; the dashboard's [reports](dashboard.md#reports-reports) show
where the minutes went.

## What makes a task cost more

| Driver | Why | What to do |
|---|---|---|
| Task size | more code to write, more review findings, more fix rounds | split it ([writing tasks](writing-tasks.md)) |
| What the agent must read | a vague task sends it exploring | name the files and docs in `files` and `docs` |
| Review tier | `risk: high` runs several reviewers instead of one | keep `high` for the tasks that need it; check `review.high_when` globs |
| Flow | `flow.mode: thorough` reviews every task with every lens | `lean` (the default) for most projects |
| Rounds | each fix or review round is another pass | `flow.fix_rounds` and `flow.review_rounds` (3 each by default) cap them |
| Retries | the queue tries a task at most twice: once more after a run that did not land, with the reason as guidance | fix the task or the checks after the first `stuck` |
| Red checks on `main` | every task fails them and is retried | get `tashfin gate` green on `main` before starting |

Single-lens reviews and the lean flow's follow-up rounds run on a faster, cheaper model, `agent.fast_model`
(`sonnet` by default).

Lanes (`lanes.max`) make a plan finish sooner; they do not make it cost less. Two lanes spend your usage twice as fast,
so on a subscription they reach a usage limit sooner.

## Limiting how much it spends

```bash
tashfin queue --max-tasks 5        # start at most 5 tasks, then stop
tashfin plan milestone next        # build only the next milestone's tasks
tashfin queue --pause              # running tasks finish; nothing new starts
tashfin queue --resume
```

There is no spending cap in Tashfin itself. With an API key, set a spend limit on your API account; with a
subscription, your plan's limits are the cap.

## Usage limits

When the agent stops because a usage limit was reached, Tashfin does not fail the task. It reads the reset time from
the message, waits, and resumes **the same session**, so nothing the agent learned is lost:

| The message says | Tashfin waits |
|---|---|
| a time today ("resets 3pm") | until two minutes after it |
| a day ("resets Dec 12") | checks again every 30 minutes |
| no time | 15 minutes, then tries again |

While it waits, the dashboard shows "waiting out a usage limit" with the time it will resume, the run's log has a
`usage.wait` event, and `tashfin status` keeps reporting the build as running. Waits do not count against the task's
attempts. Other agent errors (a dropped connection, a crash) are retried after a minute, up to 12 times, also in the
same session.

If the machine sleeps or the queue dies during a long wait, the dashboard's watchdog restarts the queue (while the
dashboard runs) and it picks up the running task again. Without the dashboard, run `tashfin start` yourself. To stop
waiting, `tashfin stop`; `tashfin start` later resumes where it stopped.
