# Troubleshooting

Start with the two commands that answer most questions:

```bash
tashfin doctor          # is the machine and the project set up?
tashfin status          # what is the build doing, and what needs you?
```

Then find what you see below. Each section says why it happens and what to run.

## Install and setup

### `tashfin: command not found`

Bun's global bin is not on your `PATH`. Add it to your shell's profile and open a new terminal:

```bash
export PATH="${BUN_INSTALL:-$HOME/.bun}/bin:$PATH"
```

### `bun add -g` says `ENOENT extracting tarball`

Bun resolves a relative tarball path from somewhere else. Give it the full path, `bun add -g "$PWD/tashfin-0.1.0.tgz"`,
or the release URL (see the [quick start](quick-start.md#1-install)).

### `… is not inside a git repository`

Tashfin builds a git repository and runs from inside its checkout. `cd` into it, or `git init -b main` and make a
first commit.

### `main has no commits yet`

Tasks branch from the default branch, so it needs a commit: `git add -A && git commit -m "Start"`.

### `tashfin doctor` fails on `claude`

Install Claude Code and run `claude` once to sign in. If `doctor` says it "did not answer", run `claude --version`
yourself: it is waiting for something (a login, an update prompt).

### `land mode "pr" needs a git remote`

Pull requests need a GitHub remote and the GitHub CLI signed in. Either add both (`git remote add origin …`,
`gh auth login`) or land on your local branch: `land.mode: main` in `tashfin.yaml` (or `--land main` for one run).

## Checks

### The gate says `Uncommitted changes`

A full gate checks the committed `HEAD`, never your working files. Commit (or stash) and run it again. For a quick
look at uncommitted work, `tashfin gate --fast`.

### A check passes in my terminal but fails in the gate

- The gate runs on the commit, not your working tree: is the file committed?
- It runs from the repository root (or the check's `cwd`) with your environment plus the lane's variables. A check
  that depends on something only your shell sets will fail; put it in the check's `env`.
- In a lane, ports come from the lane's block. A test that uses a fixed port collides with another lane: read the port
  from the variable `lanes.env` sets ([configuring checks](configuring-checks.md#ports-and-parallel-lanes)).
- The logs of every check are next to the result: `tashfin gate --out gate.json` writes them to `gate-logs/`; for a
  task, they are in its run directory (`gate-<n>-logs/`, `final-gate-logs/`).

### `guard` fails

It names the file and the rule: a protected path changed, a forbidden pattern added (a skipped test, a silenced lint
rule), a secrets file, or a merge conflict with the base. For an agent's change, that is the guard doing its job; the
agent fixes it in its next round. If the rule is wrong for your project, change `guard:` in `tashfin.yaml` yourself
(agents may not).

### A check is listed as `not applicable`

Its `when` files do not exist yet, or `when_contains` does not match. That is how a check switches on once a task adds
its files. If it should apply now, check the path or the pattern in `tashfin gate --list`.

## A task that did not land

`tashfin run` ends with the outcome and the run directory; `tashfin runs <ID>` lists every run of a task.

| Outcome | Means | Do |
|---|---|---|
| `landed` | on the base branch, or a pull request opened | nothing (a pull request: review and merge it) |
| `ready` | checked and reviewed, kept on its branch `feat/<id>` because you ran `tashfin run <ID> --land none` | review and merge the branch yourself |
| `stuck` | the fix or review rounds ran out, or the agent could not finish | read `result.json` (the reason) and `review/report.md` (the open findings); fix the task or add guidance, then run it again |
| `blocked` | it needs a decision you keep (`flow.decide: owner`) | answer it in `plan/decisions.md`, then run it again: `--guidance "…"` for one run, or [rearm it](#give-a-task-fresh-attempts) under the queue |
| `refused` | Tashfin's own final check failed, the base kept moving, or landing failed | the reason says which; most often a check that is red on the base too: fix it on `main` first |
| `awaiting-plan`, `awaiting-approval` | you asked to approve (`--plan-gate`, `--approve-gate`) | `tashfin approve <ID>`, or `--revise "…"` |

Running a task again continues on its existing branch:

```bash
tashfin run API-04 --guidance "The reviewer is right about the timeout; keep the old endpoint working."
```

Tasks that are stuck again and again are usually too big or contradictory: [writing tasks](writing-tasks.md#when-a-task-comes-back-stuck).

### Give a task fresh attempts

The queue tries a task at most twice (the second time with the first attempt's reason as guidance). After that, it
leaves the task alone until you rearm it. The state directory is `~/.tashfin/projects/<project>/`, or `$TASHFIN_HOME`
when you set it:

```bash
echo API-04 >> ~/.tashfin/projects/<project>/queue.rearm
tashfin start            # if the queue has ended; a running queue reads the file on its next turn
```

Restarting the queue alone does not reset the attempts. Fix what stopped the task first (an answer in
`plan/decisions.md`, a clearer task, a check that is red on `main`).

### `… is already building`

Another process is running that task (another terminal, or the queue). `tashfin status` shows it. If that process is
gone and the message stays, `--force` starts a new run.

### `A port in 9500-9509 is in use or claimed`

Something else listens on the lane's ports. Stop it, or move the block: `lanes.ports.base` in `tashfin.yaml`.

## The queue

### `tashfin start` says it started, but nothing builds

```bash
tashfin status
tail -50 ~/.tashfin/projects/<project>/queue.out
```

Usual reasons: the queue is paused (`tashfin queue --resume`), every remaining task depends on one that did not land
(`tashfin status` lists them under "needs you"), a milestone allow-list limits it (`tashfin plan milestone`
shows it; `tashfin plan milestone clear` lifts it), the rest is `held` or `deferred` (`-` with the reason in
`tashfin plan status`), or free disk is under `lanes.disk.min_free_gb`.

With `land.mode: pr`, a task starts only once the pull requests of its dependencies are merged. When only such tasks
are left, the queue ends and `tashfin status` reports them as needing you (exit code 11). Merge the open pull
requests, then run `tashfin start` again. (Waiting for merges instead of ending is planned for 0.2.0.)

### `Another queue is running for <project>`

One queue per project. `tashfin status` shows it; `tashfin stop` stops it.

### It is waiting for a usage limit

That is expected on a subscription: it resumes on its own when the limit resets
([usage limits](costs-and-usage-limits.md#usage-limits)). The dashboard shows when.

### The machine slept or rebooted

Stopped tasks restart from their branch. `tashfin start` brings the queue back; it adopts tasks still running and
records the ones that finished. The dashboard's watchdog does this on its own, but only while the dashboard runs
(not with `tashfin start --no-dashboard`) and only while `queue.pid` exists in the state directory: a queue you
stopped, or one that ended, stays stopped.

## The dashboard

### `http://127.0.0.1:7777` does not open

`tashfin status` says whether the dashboard runs and where. Another program may hold the port: `tashfin dashboard
--port 7788`. It listens on this machine only; from another machine, use an SSH tunnel
(`ssh -L 7777:127.0.0.1:7777 <host>`, then open `http://127.0.0.1:7777` on your machine).

## Starting over

```bash
tashfin stop --all
rm -r ~/.tashfin/projects/<project>     # runs, worktrees, the queue's records ($TASHFIN_HOME if you set it)
git worktree prune                      # in your repository: forget the removed worktrees
```

Your repository keeps everything that landed. Branches of tasks that did not land stay (`git branch --list 'feat/*'`)
until you delete them.

## Still stuck

Open an issue with the output of `tashfin doctor`, `tashfin status --json` and the run's `log.jsonl` (they hold no
secrets, but read them first: your code and paths appear in them). See [SUPPORT.md](../SUPPORT.md).
