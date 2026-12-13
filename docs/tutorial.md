# Tutorial: build textkit

You will build a tiny text library with Tashfin: three tasks, one milestone, landing on your local `main`. It needs
Bun, git and a signed-in Claude Code, nothing else (no Node, no network packages, no GitHub). It takes about ten
minutes and a few dollars of agent usage (about $1.50 on the run this page was written from; on a Claude subscription
it counts against your plan's usage instead).

Before you start: Tashfin installed and `tashfin doctor` clean apart from the project line ([quick start](quick-start.md)).

## 1. Make the project

```bash
mkdir textkit && cd textkit && git init -b main
tashfin init --example tutorial
git add -A && git commit -m "Start the tutorial"
```

`init --example tutorial` copies the project:

| File | What it is |
|---|---|
| `tashfin.yaml` | the project's configuration: one check (`bun test`), land on local `main`, decide small questions alone |
| `plan/tasks.yaml` | the plan: milestone `TEXT` with tasks `TEXT-01`, `TEXT-02`, `TEXT-03` |
| `plan/decisions.md` | decisions already taken, so the agent does not ask again |
| `AGENTS.md` | the rules every agent reads first |
| `tashfin/prompts/tashfin.md` | notes added to the builder's instructions for this project |
| `src/index.ts`, `tests/index.test.ts`, `package.json` | the starting code: one test, green |

Tashfin builds only on top of commits, which is why you commit first. Its own state (runs, worktrees, the queue) goes
in `~/.tashfin/projects/textkit/` (or `$TASHFIN_HOME`), never in your working files. Git does register the worktrees
Tashfin checks out there: `git worktree list` shows them, including one named `land` that it lands through.

## 2. Look before you build

```bash
tashfin doctor
```

```text
ok   bun           1.3.14
ok   git           git version 2.55.0
ok   tashfin.yaml  project textkit, preset none, 1 check(s), lands by main
ok   claude        2.1.332 (Claude Code)
ok   plan          plan/tasks.yaml: 3 task(s) in 1 milestone(s)
ok   branch        main exists
ok   landing       tasks land on main (local only)
ok   disk          186 GB free
```

```bash
tashfin plan status
```

```text
TEXT: A text helper you can run  0/3
  [>] TEXT-01    Turn a title into a URL slug
  [ ] TEXT-02    Count the words in a text
  [ ] TEXT-03    Journey: use both helpers from the command line

0/3 done. Next: TEXT-01 Turn a title into a URL slug
```

`>` marks a task that can start now; the others wait for the tasks they depend on. Open `plan/tasks.yaml` and read
`TEXT-01`: a problem, an outcome, and acceptance lines with exact values. That is all the agent gets, plus your rules.
To see exactly what it will be told:

```bash
tashfin plan brief TEXT-01
```

The brief adds the rules every task carries: never weaken a check, never touch `tashfin.yaml`, build only this task,
do not push. Last, the checks:

```bash
tashfin gate --list     # guard (built in) and tests
tashfin gate            # run them on main now: green
```

`tashfin gate` prints a line per check and `GREEN` or `RED`, then the whole result as JSON for tools and agents.

A task only lands when the gate is green on its commit, so the gate must be green on `main` before you build.

## 3. Build one task

```bash
tashfin run TEXT-01
```

It prints a line per event as it goes (JSON, for scripts and the dashboard) and ends:

```text
TEXT-01: landed (main @ 1d49d55 (local, no remote))
Run: /home/you/.tashfin/projects/textkit/runs/TEXT-01_2026-12-08T19-19-23
```

What happened in those one or two minutes (the first half-minute prints little: the agent is reading):

1. Tashfin made a branch `feat/text-01` in a worktree of its own (your checkout is untouched) and started one Claude
   Code session with the brief.
2. The agent wrote a short plan and the contract it would be judged on, wrote `slugify` and `tests/slugify.test.ts`,
   and ran the gate itself.
3. A second agent, the reviewer, checked the change against every acceptance line and rule and wrote a verdict.
4. Tashfin did not trust the agent's word: it ran the gate again on the branch's last commit, and only then squashed
   it onto `main` as one commit, `TEXT-01: Turn a title into a URL slug`.

```bash
git log --oneline       # TEXT-01 on top of "Start the tutorial"
bun test                # the new tests pass on main
tashfin runs            # TEXT-01_…  landed · 2 min · ~$0.63 · main @ 1d49d55
```

## 4. Read the run

Everything the run did is in its run directory (the `Run:` line):

| File | What it holds |
|---|---|
| `input.md` | the brief the agent got |
| `plan.md`, `contract.md` | its plan and the list of things it promised (each acceptance line, each rule) |
| `implementation.md` | what it built and where |
| `gate-1.json`, `gate-1-logs/` | its own check runs |
| `review/report.md`, `review/verdict.json` | the reviewer's report: each contract item, met or not, with evidence |
| `final-gate.json` | Tashfin's own check run on the commit that landed |
| `final.json` | the outcome, minutes, the cost estimate, where it landed |
| `log.jsonl`, `session.jsonl` | every event, and the agent's whole session |

Open `review/report.md`. Each acceptance line has a verdict and the test line that proves it. That table is what you
check when you want to trust a task without reading its diff.

## 5. Build the rest with the queue

```bash
tashfin start
```

```text
queue: started (pid 112919); log ~/.tashfin/projects/textkit/queue.out
dashboard: started (pid 112930)
open http://127.0.0.1:7777
check progress: tashfin status   ·   pause: tashfin queue --pause   ·   stop: tashfin stop
```

The queue builds every task whose dependencies have landed, `TEXT-02` then `TEXT-03`, and retries a failed task once
before moving on. Open the dashboard to watch it ([reading the dashboard](dashboard.md)), or ask from the terminal:

```bash
tashfin status          # Working · 1/3 landed, building TEXT-02 …
tashfin wait            # blocks until it stops, a line per change; exit 0 means every task landed
```

```text
Completed · all 3 tasks landed · 3/3 landed
```

`TEXT-03` is the milestone's closer, the "journey": a test that runs the command line as a user would.

```bash
bun src/cli.ts slug "Hello World"    # hello-world
bun src/cli.ts words "a b c"         # 3
```

## 6. What it decided on its own

The tutorial's `tashfin.yaml` says `flow.decide: auto`: when a task leaves a small question open, the agent decides
it, writes it down, and goes on. The queue's report lists every such decision for you to check:

```bash
cat ~/.tashfin/projects/textkit/report.md
```

```text
### D1: What does the CLI do with zero or several text arguments (e.g. `slug Hello World` unquoted)?
Options: (a) join the remaining args with spaces; (b) require exactly one text argument, otherwise usage + exit 1.
Choice: (b). The brief says "any other use prints a usage line to stderr and exits 1" …
```

Disagree? Write your answer in `plan/decisions.md` and add a task that changes it. With `decide: owner` (the default
for new projects) the run would have stopped as `blocked` and asked you instead.

## 7. Add a task yourself

Append to `plan/tasks.yaml`:

```yaml
  - id: TEXT-04
    title: Reverse the words of a text
    milestone: TEXT
    deps: [TEXT-03]
    problem: |
      There is no way to reverse the order of the words in a text.
    outcome: |
      `reverseWords(text: string): string` is exported from src/index.ts, and `bun src/cli.ts reverse <text>` prints it.
    acceptance:
      - 'reverseWords("one two three") returns "three two one"'
      - 'reverseWords("") returns ""'
      - 'bun src/cli.ts reverse "a b" prints "b a"'
```

```bash
tashfin plan check      # 4 task(s), 1 milestone(s), valid
git commit -am "Plan TEXT-04"
tashfin run TEXT-04
```

How to write tasks that land the first time: [writing tasks](writing-tasks.md).

## 8. Clean up

```bash
tashfin stop --all                     # the queue and the dashboard, if still running
rm -r ~/.tashfin/projects/textkit      # the runs and worktrees, or $TASHFIN_HOME (your repository keeps its commits)
git worktree prune                    # forget the worktrees you just removed
```

## Next

- Your own project: [quick start, step 4](quick-start.md#4-your-own-project).
- Pull requests instead of local `main`: set `land.mode: pr` with a GitHub remote and `gh auth login`. A task that
  depends on another starts only after you merge that pull request; if nothing else can start, the queue ends, so
  merge, then run `tashfin start` again.
- Your checks: [configuring checks](configuring-checks.md).
- When a task does not land: [troubleshooting](troubleshooting.md).
