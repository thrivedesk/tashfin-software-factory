# The team

A Tashfin project is run by one person and a team of agents. Each agent has one job, writes to known files, and
knows what it may decide and what it must escalate. The agents ship in the [plugin](../plugin/).

## Who does what

| Role | Who | Owns | Writes | Decides | Escalates |
|---|---|---|---|---|---|
| **Owner** | you | the goal and the reserved decisions | answers at the checkpoints, `plan/decisions.md` entries for reserved decisions | money, legal, credentials, the brand, scope changes, approvals | nothing |
| **Product owner** | agent | what is built and why | `docs/product/`, its entries in `docs/decisions.md` | scope, priority, acceptance, copy, pricing within budget | reserved decisions |
| **CTO** | agent | how it is built, run and kept safe | `docs/architecture/`, `docs/adr/`, `docs/sdlc/`, `AGENTS.md`, `plan/`, `tashfin.yaml` | architecture, stack, process, the plan | paid vendors, production credentials, irreversible infrastructure |
| **Builder** | agent, one session per task | one task, start to landing-ready | code, tests, the run's plan, decisions and summary | how to implement within the brief and the rules | open product and technical questions: stops as `blocked` (`flow.decide: owner`), or decides them by the product owner's and CTO's written rules (`auto`) |
| **Reviewers** | agents, read-only, fresh context | judging one commit through a lens | review reports and the verdict | pass or fail, with findings | nothing |
| **Investigator** | agent, read-only | the root cause after repeated red rounds | an investigation with a fix plan | the diagnosis | nothing |
| **Launcher** | program, not an agent | the trust boundary | the final check, the landing | green or not, on the commit that lands | nothing |
| **Queue** | program | the order of work | the ledger and the report | which ready task starts next | stuck and blocked tasks, in the report |

## How they work together

```
           owner
             │ goal, approvals, reserved decisions
             ▼
     ┌──── kickoff ────┐
     ▼                 ▼
product owner ◀──▶ CTO          disagreements settled in docs/decisions.md
  docs/product/    docs/architecture/, docs/adr/, docs/sdlc/, plan/, tashfin.yaml
             │
             ▼  plan/tasks.yaml
           queue ──▶ launcher ──▶ builder ──▶ reviewers ──▶ launcher (final check) ──▶ main
                                    │  ▲         │
                                    │  └─ fixes ─┘
                                    └──▶ investigator (after two red rounds)
           questions during a run ──▶ the written docs and plan/decisions.md ──▶ blocked for the owner if not settled
```

- **Product owner and CTO** negotiate: the product owner decides what and why, the CTO decides how. When they
  disagree, both options and the decision go into `docs/decisions.md`.
- **The builder** does not call them during a run. It applies what they wrote (the PRD, the architecture, the ADRs,
  `plan/decisions.md`). For a question those do not settle, with `flow.decide: owner` (the default) it stops as
  `blocked`; with `auto` it decides as they would by their written rules and records it, and the report lists every
  one. Between runs you can ask the product owner or CTO agent yourself and write the answer in `plan/decisions.md`.
- **Reviewers and the investigator** never write code. Their independence is the point.
- **The launcher and the queue** are programs, so the last word on "green" never belongs to an agent.

## Review lenses

The reviewer runs as one or more lenses. The normal tier always uses `combined`, a compact checklist of all of them
(`review.normal` is accepted in `tashfin.yaml` but not used yet). The high tier uses `code` plus the first two other
lenses listed in `review.high` (`tests` and `security` by default, which also fill in when it lists fewer), then
`synthesize`. The lenses are fixed per project, not chosen per task. Thorough mode uses every lens that applies.

| Lens | Looks for |
|---|---|
| `code` | correctness, clarity, fit with the codebase |
| `seams` | missing types and checks at boundaries |
| `tests` | acceptance proven, tests that fail without the change, no hollow tests |
| `errors` | swallowed errors, silent fallbacks, unclear messages |
| `simplify` | needless complexity, duplication |
| `async` | races, cancellation, blocking work, unbounded concurrency |
| `perf` | hot paths, unbounded memory, N+1 queries, load and capacity |
| `security` | auth, input handling, data exposure |
| `secrets` | credentials and personal data in code, logs and output |
| `ui` | the project's UI rules, accessibility, states |
| `docs` | docs changed with behaviour |
| project lenses | what the project adds, for example tenant isolation or API compatibility |

## Adding a role

A project can add agents (for example a designer, a data analyst or a security officer) the same way: one job, known
files, a clear line between what it decides and what it escalates. Put the agent in `.claude/agents/` and call it
between runs, as you would the product owner or CTO; write what it decides in `plan/decisions.md`, so the builder
applies it.
