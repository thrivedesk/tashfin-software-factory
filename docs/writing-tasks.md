# Writing good tasks

The plan (`plan/tasks.yaml`) is the only thing a builder is told about the work, besides your rules. A task the agent
can finish lands in minutes; a vague or oversized one comes back `stuck` after an hour. This page is about writing the
first kind. The field reference is [the task format](design/task-format.md); the schema is
[`schemas/tasks.schema.json`](../schemas/tasks.schema.json).

You don't have to write the plan by hand: the [kickoff](getting-started.md) has the CTO agent write it, and the
`operate` skill converts a plan you already have. Either way, read it with this page in mind before the queue starts.

## A good task

```yaml
- id: TEXT-01
  title: Turn a title into a URL slug
  milestone: TEXT
  deps: []
  problem: |
    There is no way to turn a title into the short lowercase form used in web addresses.
  outcome: |
    `slugify(text: string): string` is exported from src/index.ts. It lowercases, turns accented letters into their
    plain ASCII letter, keeps only ASCII letters and digits, joins the words with one hyphen and trims hyphens from
    both ends.
  acceptance:
    - 'slugify("Hello, World!") returns "hello-world"'
    - 'slugify("  Ça va  ") returns "ca-va"'
    - 'slugify("") returns ""'
  files: [src/index.ts, tests/slugify.test.ts]
```

What makes it work:

- **The outcome names the interface.** A function and its signature, an endpoint and its status codes, a screen and
  what it shows. The builder decides how; you decide what.
- **Acceptance has exact values.** Each line is something a test can assert. The reviewer checks every line against
  the code and marks it met or not, with the test that proves it.
- **It is small.** One concern, a few hundred lines at most. If you can't write its acceptance in five to eight lines,
  split it.

## The same task, written badly

```yaml
- id: TEXT-01
  title: Slug support
  problem: We need slugs.
  outcome: Add slug handling to the library, robust and well tested.
  acceptance:
    - Handles edge cases
    - Good test coverage
```

No interface (what is it called, where does it live?), no values (what is the slug of "Ça va"?), nothing a reviewer
can check. The agent will guess, the reviewer cannot hold it to anything, and you will disagree with the result.

## Rules of thumb

1. **One task, one reviewable change.** If a person would want to review it in two sittings, it is two tasks.
2. **Outcome, not steps.** "Answers 503 within 1 s when the database is down", not "add a try/catch to the handler".
3. **Exact values in acceptance.** Inputs and outputs, status codes, error texts, limits. "Handles errors" is not
   acceptance; "an empty title returns an empty slug" is.
4. **Name what must not break** in `invariants`: "no route other than these two is public", "existing exports keep
   their names". Reviewers check these first.
5. **Point, don't paste.** List the files to start from in `files` and the documents to read in `docs`. The brief
   stays short and the agent reads the source of truth.
6. **Real dependencies only.** `deps` means "must land first because this task uses it". An extra edge stops the queue
   from building two tasks at once for no reason; a missing one makes a task build on code that isn't there.
7. **Write decisions down first.** A question nobody answered either stops the task (`flow.decide: owner`, the
   default) or gets decided by the agent and written down (`flow.decide: auto`). Answer the big ones in
   `plan/decisions.md` before the queue gets there: one entry per question, with the answer and why.
8. **Close each milestone with a journey.** The milestone's `closer` is a last task that walks a user's path end to
   end ("start the service and check it answers", "sign up and see the first page"). It catches what unit tests miss,
   and Tashfin runs every end-to-end test when a closer lands.

## Risk

Most tasks get one combined reviewer. Mark a task `risk: high` (or match it with `review.high_when` globs in
`tashfin.yaml`, for example `src/auth/**` or `migrations/**`) and it gets several reviewers, each with one lens (code,
tests, security), and a synthesis. Use it for authentication, money, data migrations and anything you would review
twice yourself.

## Milestones, holds and deferred tasks

```yaml
milestones:
  - id: CORE
    title: A service that answers
    closer: CORE-09
  - id: BILL
    title: Payments
    held: waiting for the payment provider account      # the queue starts nothing in it

tasks:
  - id: API-07
    title: Export as CSV
    deferred: after the first release                    # the queue never starts it
```

- `tashfin plan milestone next` limits the queue to the next milestone's tasks; `tashfin plan milestone clear` lifts
  the limit.
- A `held` milestone and a `deferred` task stay in the plan, visible, until you remove the reason.

## Check before you start

```bash
tashfin plan check          # the file is valid: ids, deps that exist and come first, no duplicates, closers
tashfin plan status         # what is done (from main's history), what can start (>), what waits
tashfin plan brief API-01   # exactly what the builder will be told
```

Read one brief end to end before starting a long plan. If something in it would make you ask a question, the agent
will have the same question.

## When a task comes back stuck

The reason is in the run's `result.json` and the reviewer's last report (see [troubleshooting](troubleshooting.md)).
Most stuck tasks are one of:

- **Too big:** the fix rounds ran out with findings still open. Split it into two tasks.
- **Contradictory:** two acceptance lines, or an acceptance line and a rule, can't both hold. Fix the task.
- **Underspecified:** the reviewer kept finding things the task never asked for. Add the missing acceptance lines, or
  an invariant that rules the question out.

Then run it again with the change, or with guidance: `tashfin run API-04 --guidance "Keep the old endpoint; add the
new one beside it."`
