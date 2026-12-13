# The plan and how to write good tasks

> Status: in use since 0.1.0; may still change before 1.0. The schema is [`schemas/tasks.schema.json`](../../schemas/tasks.schema.json);
> an example is [`examples/minimal/plan/tasks.yaml`](../../examples/minimal/plan/tasks.yaml).

## The task file

```yaml
version: 1

milestones:
  - id: CORE
    title: Sign-in and the first page
    closer: CORE-09          # the task whose landing closes the milestone (full end-to-end run)
    held: null               # a reason string keeps the queue out of the whole milestone

tasks:
  - id: API-01
    title: Health and readiness endpoints
    milestone: CORE
    deps: []
    risk: normal             # normal | high
    problem: |
      Nothing tells the load balancer whether the API can serve.
    outcome: |
      GET /healthz answers 200 while the process runs; GET /readyz answers 200 only when the database answers.
    invariants:
      - No route other than these two is public.
    acceptance:
      - /readyz answers 503 within 1 s when the database is down.
      - A test covers both endpoints.
    files: [src/api/health.ts, src/api/health.test.ts]   # a hint, not a fence
    docs: [docs/architecture.md]                          # what the builder must read
    deferred: null           # a reason string keeps the queue from starting it
```

Milestones:

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique. `[A-Z][A-Z0-9]*`, for example `CORE`. |
| `title` | yes | One line. |
| `closer` | no | The task whose landing closes the milestone; it gets a full end-to-end run. |
| `held` | no | A reason the queue must not start any task of this milestone yet. |

Tasks:

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique, stable, used in branch names and commits. `[A-Z][A-Z0-9]*-[0-9]+`, for example `API-01`. |
| `title` | yes | One line; becomes the commit subject. |
| `deps` | yes | Task ids that must land first. Each must appear earlier in the file. |
| `milestone` | no | Groups tasks; the milestone's closer triggers a full end-to-end run. |
| `risk` | no | `high` selects the deeper review tier. |
| `problem`, `outcome` | yes | Why the task exists and what is true when it is done. |
| `invariants` | no | What must not break. Reviewers check these. |
| `acceptance` | yes | Checkable statements. Each should map to a test or a check. |
| `files`, `docs` | no | Where to look first; keeps grounding short. |
| `deferred` | no | A reason not to build it yet. |

## Writing tasks the factory can finish

1. **Small.** One reviewable change: a few hundred lines, one concern. Split anything bigger.
2. **Outcome, not steps.** Say what must be true, not how to type it. The builder plans the how.
3. **Checkable acceptance.** "Answers 503 within 1 s" beats "handles errors well".
4. **Name the invariants.** The thing that must not break is what reviewers most need to know.
5. **Point, don't paste.** List the docs and files to read; the brief stays short and the agent reads less.
6. **Real dependencies only.** Extra edges serialise the queue for nothing.
7. **Decisions written down.** A question nobody answered stops the task (`--decide owner`) or gets decided by your
   rules (`--decide auto`). Answer the big ones in the plan or your decisions file first.
8. **Close each milestone with a journey.** A last task that walks the user's path end to end catches what unit tests
   miss.
