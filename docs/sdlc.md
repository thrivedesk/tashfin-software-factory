# The software development lifecycle

Tashfin is not only a build queue. It brings a full lifecycle, from an idea to a release, with roles, written
artifacts and gates at every step. This is the process the factory's products were built with; the kickoff sets
it up for a new project ([getting started](getting-started.md)), and [the team](team.md) says who does what.

## The lifecycle at a glance

```
 IDEA ─▶ DISCOVER ─▶ DEFINE ─▶ DESIGN ─▶ PLAN ─▶ BUILD ─────────────▶ VERIFY ─▶ RELEASE
         interview   PRD       architecture  tasks.yaml   per task:          milestone    tag, notes,
         research    release   ADRs, SDLC    tashfin.yaml plan·build·check·  journey,     owner sign-off
                     plan      AGENTS.md                   review·fix·land    owner sheet
           │           │ ✔ owner              │ ✔ owner                          │ ✔ owner      │ ✔ owner
```

✔ marks an owner checkpoint. Everything between checkpoints runs without the owner.

## Phases

| # | Phase | Who | Input → output | Done when |
|---|---|---|---|---|
| 1 | Discover | kickoff, product owner, CTO | the owner's goal → `docs/product/kickoff.md`, `research/` | goal, users, must-haves, non-goals, constraints and reserved decisions are written; research cites sources |
| 2 | Define | product owner | kickoff + research → `docs/product/` vision, personas, PRD, release plan | every feature has an id, a priority and testable Given/When/Then acceptance; the CTO reviewed it for testability and cost; **owner approved** |
| 3 | Design | CTO | PRD → `docs/architecture/`, `docs/adr/`, `docs/sdlc/`, `AGENTS.md` | the product owner checked it against the acceptance criteria; every external service has a fake |
| 4 | Plan | CTO | design → `plan/tasks.yaml`, `plan/decisions.md`, `tashfin.yaml` | every task meets the definition of ready; `tashfin plan check` passes; **owner approved** |
| 5 | Build | the factory | a task → a landed commit | the task meets the definition of done (below) |
| 6 | Verify | the factory, then the owner | a milestone's closer → a passing journey | the journey is green on the real app; the owner has tried the result |
| 7 | Release | CTO, then the owner | `main` → a tagged release, notes | smoke checks green in the target environment; **owner signed off** |

## Truth sources and their order

When documents disagree, the higher one wins:

1. `AGENTS.md`: the rules every agent follows.
2. `docs/decisions.md`: trade-offs the product owner and CTO settled.
3. `docs/adr/`: architecture decisions.
4. `docs/architecture/`, then `docs/product/`.
5. `plan/decisions.md`: how the builder decides on its own.

`research/` is background only. A decision nobody wrote down is taken the way its owning role would take it (product
questions as the product owner, technical ones as the CTO), cheapest to reverse first, and recorded.

## Definition of ready (a task may enter the queue)

1. Its PRD feature exists with testable acceptance, or it is a platform task with an architecture reference.
2. Its brief points to the exact docs to read; any open product question is answered in `docs/decisions.md`.
3. Its dependencies are real, listed, and earlier in the plan.
4. Acceptance is deterministic (fixed clocks, fixtures, seeded data) and names the tests that prove it.
5. It fits one build run and has a single outcome.
6. External prerequisites exist or are dependencies.
7. Risky work is marked `risk: high`.

## Definition of done (a task may land)

1. Every acceptance item is proven by a test that fails without the change.
2. The launcher's full checks are green on the exact commit that lands, merged with the latest `main`.
3. An independent review verdict passes that commit.
4. The guard found no protected-path edit and no weakened check.
5. Docs changed with the behaviour they describe; decisions taken alone are recorded.

## Milestones as vertical slices

The plan is built **one vertical slice at a time**, not layer by layer:

- For a product with a UI, the first milestone is a **clickable prototype** on mock data. The owner approves the
  screens before any backend exists, which is the cheapest moment to change them.
- Each later milestone makes one user path work for real, end to end: the screens call the real backend, the mocks
  for that path go, and it is observable.
- Each milestone ends with **one closer task**: a journey test that walks the user's path through the real running
  app. The closer also triggers a full end-to-end run of every spec.
- What only a person can check (real accounts, real email, how it feels) the CTO can list in the milestone's docs.
  Tashfin does not track that list: the next milestone starts when the closer lands.

## Change during the build

- **New or changed scope:** ask the product owner agent to update the PRD, then the CTO to add or change tasks. The
  queue picks up new tasks on its next turn. Never edit a task the queue is running.
- **A task is stuck:** read its reason and the investigator's notes; add guidance and retry, or ask the CTO to split
  it.
- **A decision is needed:** the builder applies what the product owner and CTO wrote. With `flow.decide: owner`, a
  question their docs do not settle stops the task as `blocked`; with `auto`, the builder decides it by their rules
  and records it. Reserved decisions always wait for the owner. Between runs, ask the product owner or CTO agent and
  write the answer in `plan/decisions.md`, then rearm the task.

## Quality built in

| Where | What checks it |
|---|---|
| Every edit | the guard: protected paths, no weakened checks |
| While building | fast checks on what the change touches |
| Before review | the full checks without end-to-end, run alongside the review |
| Review | fresh-context reviewers, tiered by risk; the investigator after repeated red rounds |
| Landing | the launcher's full checks, end-to-end specs related to the change, on the caught-up commit |
| Milestone close | every end-to-end spec plus the journey; the owner tries the result |
| Release | smoke checks in the target environment; the owner's sign-off |
