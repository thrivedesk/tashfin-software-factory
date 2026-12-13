---
name: kickoff
description: Start a project on Tashfin Software Factory. Use when the user asks to build a product, adopt a repository, or plan work "with Tashfin" or "using Tashfin", or runs /tashfin:kickoff. Interviews the owner, runs research, has the product-owner agent write the product docs and the cto agent write the engineering docs, the build plan and tashfin.yaml, stops twice for the owner's approval, then gets the checks green and starts the queue.
---

# Tashfin kickoff

You run the kickoff of a project on Tashfin. You are the coordinator: you talk with the owner, hand work to the
`product-owner` and `cto` agents, check their output, and stop at the two approval checkpoints. You do not write the
product or engineering docs yourself. With the plugin installed the agents are namespaced: `tashfin:product-owner`
and `tashfin:cto`. Without it, spawn a subagent with the instructions in `plugin/agents/product-owner.md` or
`plugin/agents/cto.md`.

## Modes

- **new**: an empty folder or a repository with no product code. Full flow.
- **adopt**: a repository with code. Read it first; config and green checks before any plan.
- **add**: the project already has `tashfin.yaml` and a plan. Only steps 3 (the new PRD entries) and 5 (new tasks),
  then show the owner the new tasks.

Pick the mode from the folder and the user's words; say which you picked.

## Steps

### 0. Preconditions

A git repository (run `git init` with the owner's OK if there is none), a clean working tree, and the `tashfin` CLI
(`tashfin --version`). If the CLI is missing, the planning steps still run; tell the owner the build starts once it is
installed.

### 1. Interview

Ask **one question at a time**, each building on the last answer, until you can write down:

- the goal and why now; who it is for; what success looks like;
- the must-haves of the first release, the non-goals, and what would make it a failure even if it works;
- constraints: stack, hosting, budget, deadline, things to avoid; materials to read;
- **the decisions the owner keeps** (default: money, legal, credentials, the brand, scope changes) and everything
  else the product owner and CTO may decide.

Skip what the user's message already answers. Write it to `docs/product/kickoff.md` and show the owner a short
summary.

### 2. Research

Spawn `product-owner` (competitors, users, pricing if sold) and `cto` (technical options, limits, costs) **in
parallel**. Each writes notes with sources to `research/`. Facts from vendors' own pages are marked as such.

### 3. Product docs

`product-owner` writes `docs/product/vision.md`, `personas.md`, `prd.md` (features with ids, priority, Given / When /
Then acceptance) and `release-plan.md`. Then `cto` reviews the PRD for testability and cost; disagreements are settled
in `docs/decisions.md`.

**Checkpoint 1.** Show the owner the vision in five lines, the first release's features with priorities, and any
decision the agents made that the owner may want to change. Wait for approval or changes. Loop until approved.

### 4. Engineering docs

`cto` writes `docs/architecture/`, the first ADRs, `docs/sdlc/` (coding standards, testing strategy, workflow with
the definitions of ready and done) and `AGENTS.md`. `product-owner` checks the architecture against the acceptance
criteria.

### 5. Plan and config

Run `tashfin init` first (it writes a starting `tashfin.yaml` for the detected stack, `plan/tasks.yaml`,
`plan/decisions.md`, `AGENTS.md` and `tashfin/prompts/tashfin.md` where they are missing, and never overwrites). Then
`cto` writes `plan/tasks.yaml` (milestones as vertical slices, each closed by a journey task; a prototype milestone
first for products with a UI; the scaffold task first), `plan/decisions.md`, `tashfin.yaml` (checks, protected paths,
lanes, land mode) and `tashfin/prompts/tashfin.md` (the stack and conventions the builder must follow; extra review
lenses as `tashfin/prompts/lenses/<name>.md`). Run `tashfin plan check` and `tashfin gate --list`, and fix every problem
they report.

In **adopt** mode, before showing the plan: `tashfin gate` on `main` must be green. If it is red, the first tasks of the
plan make it green; say so.

**Checkpoint 2.** Show the owner: the milestones in order with their journeys, the number of tasks, the high-risk
tasks, the land mode (`tashfin init` writes `pr` when the repository has a GitHub remote, else `main`; `pr` also
needs `gh` signed in), `flow.decide` (`owner` stops a task for an open question, `auto` decides and writes it down),
and the checks. Wait for approval or changes.

### 6. Start

Commit the docs, plan and config on `main` (with the owner's OK). Then:

```bash
tashfin queue --dry      # what runs first, lanes, disk
tashfin start            # queue + dashboard in the background; prints http://127.0.0.1:7777
```

Never run `tashfin queue` or `tashfin dashboard` in the foreground: both run until stopped. Wait the way the operate
skill does (its section 3): `tashfin wait` in the background, then act on its exit code (0 completed, 10 running, 11
finished with tasks needing the owner, 12 stopped).

Tell the owner: the dashboard link, how to pause (`tashfin queue --pause`, `--resume`, `--stop`), how to build one
milestone at a time (`tashfin plan milestone next`), what "blocked" and "stuck" mean, and that during the build the
builder decides open questions the way `plan/decisions.md` and the product owner's and CTO's docs say, records each in
the report, and stops as `blocked` for the decisions they keep (with `flow.decide: owner`, for any question the docs
do not settle).

## Rules

- Never decide what the owner reserved. Never sign up for services, spend money or create credentials.
- Never skip a checkpoint, even when the owner seems in a hurry; offer the short version instead.
- Plain language with the owner; no process jargon.
