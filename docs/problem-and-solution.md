# The problem and the solution

This page explains what goes wrong when you run coding agents across a whole project, and how Tashfin answers each
problem. Every answer here came from a real run that failed without it.

## Who this is for

- **Solo founders and small teams** with more planned work than hands, who already use a coding agent task by task
  and want the plan to keep moving while they do something else.
- **Agencies and product studios** running several codebases with the same quality bar.
- **Tech leads** who want agent output held to the same checks and review as human output.

It is not for one-off prompts ("fix this bug now"): a coding agent in your editor is faster for that.

## Problem 0: nobody wrote the plan

An agent can build a task. Deciding what the tasks are, in what order, with what acceptance and under which rules is
product and architecture work, and it usually stays in one person's head, so the agent guesses.

**Solution: a planning team and a kickoff.** You start with one prompt. The kickoff interviews you, then a product
owner agent writes the vision, personas, a PRD with testable acceptance and a release plan, and a CTO agent writes
the architecture, decision records, the SDLC docs, the agents' rules, the plan and the factory config. You approve the
PRD and the plan. During the build the builder applies what they wrote, so you are asked only about the decisions you
kept and the questions their docs do not settle. See [getting started](getting-started.md), [the team](team.md) and [the lifecycle](sdlc.md).

## Problem 1: you are the loop

A coding agent finishes a task and stops. Someone has to start the next one, run the tests, read the result, ask for
fixes, review the diff and merge it. That person is the bottleneck. Running more agents in parallel makes it worse:
now five sessions wait on one human.

**Solution: a plan and a queue.** Tasks live in a file with ids, dependencies, risk and acceptance criteria. The
queue picks the next task whose dependencies have landed and starts it in a free lane. When a task lands, the tasks
that waited on it become ready. A task that fails gets one retry with the reason as guidance; after that the queue
moves on to work that does not depend on it. You read one report: what landed, what needs you, and every decision
the factory made on its own.

## Problem 2: "done" is the agent's word

Agents report success they did not reach. They say tests pass without running them, run a subset, or make a red
check green by weakening it: a skipped test, a silenced lint, a deleted assertion, an edited CI file.

**Solution: the launcher is the trust boundary, and a guard watches the checks.**

- Checks are scripts, declared per project, that decide green. The agent never decides it.
- When the agent says it is ready, the **launcher** merges the latest `main` into the branch, runs the full set of
  checks itself, and requires an independent review verdict for that exact commit. If another lane lands meanwhile,
  it catches up and checks again. What lands is always the tree that passed.
- The **guard** rejects a change that edits protected paths (CI, the factory's own config, acceptance tests) or adds
  check-weakening patterns: skip markers, lint suppressions without a written reason, loosened config.

## Problem 3: every fix starts cold

Workflow engines usually start each step as a fresh agent. That is clean, but every retry re-reads the repository,
re-learns the task and re-discovers what the last attempt found. A one-line fix costs a full start-up.

**Solution: one session per task.** The same agent session plans, builds, fixes and answers review, so it remembers
what it tried. Reviewers and the investigator still run in fresh context, because independence is the point there.

## Problem 4: review is missing or self-graded

Many pipelines stop at "tests pass". Others ask the same agent to review its own work.

**Solution: independent review, tiered by risk.** Reviewers are read-only agents with fresh context.

- **Normal tasks:** one combined reviewer with a compact checklist covering every lens.
- **High-risk tasks** (auth, tenancy, money, data migrations, or marked `risk: high`): a code reviewer plus two
  specialist lenses, then a synthesizer that writes one verdict.
- Fix rounds are bounded. After two red rounds a read-only **investigator** traces the root cause and writes a fix
  plan. After the last round the task is `stuck`, with the reason, never a fake success.

## Problem 5: parallel runs collide

Two agents on one machine fight over ports, database names, build directories, disk and CPU, and the failures look
like flaky tests.

**Solution: lanes.** Each lane gets its own worktree, an atomically claimed block of ports, its own compose project,
and a build cache that stays warm between tasks on that lane. The queue starts a lane only when free disk allows,
cleans idle caches when disk runs low, and runs machine-wide resources (such as the end-to-end stack) one at a time.

## Problem 6: long runs die quietly

Overnight runs stop on usage limits, sleep, a hung network call or a full disk, and nobody knows until morning.

**Solution: built for unattended hours.**

- On a usage limit the launcher waits for the reset and **resumes the same session**.
- Every child process has a timeout, so the queue loop cannot hang.
- A heartbeat and a **watchdog** restart a stalled queue; the new queue adopts the lanes that were running.
- Every run writes its record to disk: brief, plan, decisions, check results with logs, review reports, the
  agent's claim and the launcher's verified outcome.

## Problem 7: you can't see where the time goes

Without numbers, "make it faster" is guesswork.

**Solution: measured phases.** Every check reports its seconds; every run records time per phase. The dashboard
shows them per run and on average, which is how the factory learned to select end-to-end tests by change, keep build
caches warm and run the agent's pre-review checks alongside the review instead of before it.

## What stays your job

- **The goal and two approvals.** Say what you want and why; approve the PRD and the plan. The planning team writes
  them, but they are yours: read them. What makes a task good is in [the task format](design/task-format.md).
- **Decisions only you can make:** money, credentials, legal commitments, the brand, and changing what a task
  delivers. With `--decide auto`, the factory takes the other open decisions the way your written rules say, and
  records each one in the report for you to check.
- **Reading the report** and unblocking `stuck` tasks.
