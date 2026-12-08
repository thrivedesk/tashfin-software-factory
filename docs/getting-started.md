# Getting started: one prompt

You don't write the plan or the config by hand. You tell your coding agent what you want and ask it to use Tashfin.
The **kickoff** takes it from there: it interviews you, the planning team (a product owner and a CTO, both agents)
writes the product and engineering docs, the CTO writes the build plan and `tashfin.yaml`, you approve twice, and the
queue starts building.

> Status: pre-alpha. Both halves run: the planning half with the plugin's agents and kickoff skill in
> [`plugin/`](../plugin/), the build half with the `tashfin` CLI. New to Tashfin? Do the [quick start](quick-start.md)
> first: it installs everything and lands a task in about ten minutes.

## 1. Install

```bash
# in Claude Code
/plugin marketplace add shamsbd71/tashfin-software-factory
/plugin install tashfin@tashfin

# the CLI the queue runs on (Bun 1.3 or later): the release tarball, or a checkout (bun install && bun link)
bun add -g "$PWD/tashfin-<version>.tgz"
tashfin doctor                 # what is missing on this machine, and how to fix it
```

Already have a plan (a superpowers plan, a spec, an issue list)? Skip the kickoff: ask Claude to "use Tashfin to
build this plan" and follow [the walkthrough](walkthrough.md).

## 2. Paste a kickoff prompt

Open Claude Code in an empty folder (new product) or your repository (existing code) and paste one of these. Fill in
the angle brackets; leave out what you don't know yet, the interview will ask.

### A new product

```text
Use Tashfin to build this product from scratch.

What I want: <one paragraph: the product, who it is for, the problem it solves>
Must be in the first release: <three to seven things>
Constraints: <preferred stack, hosting, budget, deadline, things to avoid>
Read first: <links, competitor names, notes or files in this folder>
Decisions I keep: money, legal, credentials, the brand name. Decide everything else as the product owner and CTO.

Run the Tashfin kickoff: interview me until the goal is clear, research, then have the product owner write the
vision, personas, PRD and release plan, and the CTO write the architecture, ADRs, SDLC docs, AGENTS.md,
tashfin.yaml and the build plan in milestones that each end with an end-to-end journey. Stop for my approval after
the PRD and again after the plan. Then get the checks green on main, start the queue and give me the dashboard link.
```

### An existing codebase

```text
Use Tashfin on this repository.

What I want next: <the features or outcome>
Constraints: <what must not change, deadlines, things to avoid>

Run the Tashfin kickoff in adopt mode: read the code and docs, write tashfin.yaml from the scripts and CI this repo
already has, and prove the checks are green on main before planning anything. Then have the product owner write the
PRD entries for what I want and the CTO cut them into a plan of small tasks. Stop for my approval of the plan, then
start the queue and give me the dashboard link.
```

### More work on a project that already uses Tashfin

```text
Tashfin: add this to the plan. <the feature or change, who it is for, why now>
Have the product owner write the PRD entry with testable acceptance and the CTO add the tasks to the plan in the
right milestone. Show me the new tasks before the queue picks them up.
```

With the plugin installed you can also type `/tashfin:kickoff` and answer the questions.

## 3. What happens next

| Step | Who | What you get | You |
|---|---|---|---|
| Interview | kickoff | the goal, users, must-haves, non-goals, constraints, the decisions you keep | answer, one question at a time |
| Research | product owner, CTO | `research/`: competitors, technical options, costs, with sources | read if you like |
| Product | product owner | `docs/product/`: vision, personas, PRD with testable acceptance, release plan | **approve (checkpoint 1)** |
| Engineering | CTO | `docs/architecture/`, `docs/adr/`, `docs/sdlc/`, `AGENTS.md` | read if you like |
| Plan and config | CTO | `plan/tasks.yaml`, `plan/decisions.md`, `tashfin.yaml` | **approve (checkpoint 2)** |
| Bootstrap | the factory | the first task builds the skeleton; the checks run green on `main` | nothing |
| Build | the factory | tasks land one by one; the dashboard shows each lane live | watch, or don't |
| Milestone close | the factory, then you | a journey test passes; a short checklist for things only a person can check | tick the checklist |

The full lifecycle, with the rules each step follows, is in [SDLC](sdlc.md); who does what is in
[the team](team.md).

## 4. Watch it

```bash
tashfin dashboard        # http://localhost:7777
```

[The dashboard](dashboard.md) shows the progress bar, a health panel ("is it really working?"), each lane's task,
step, checks, review findings and decisions, and per-task time reports.

## 5. Pause, stop, resume

```bash
tashfin queue --pause            # running lanes finish; nothing new starts
tashfin queue --pause --only API-04,API-05   # while paused, let only these start
tashfin queue --resume
tashfin queue --stop             # stop now; stopped tasks restart from their branch
```

## 6. When it needs you

The report (and the dashboard) lists:

- **blocked:** a decision you reserved (money, legal, credentials, brand, scope). Answer it in `plan/decisions.md` or
  the task's guidance and resume.
- **stuck:** the fix rounds ran out. The reason and the investigator's notes are in the run directory. Add guidance
  and retry, or ask the CTO agent to split the task.
- **decided on its own:** every decision the factory took with `--decide auto`, for you to check.
