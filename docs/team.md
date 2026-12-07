# The team

A Tashfin project is run by one person and a team of agents. Each agent has one job, writes to known files, and
knows what it may decide and what it must escalate. The agents ship in the [plugin](../plugin/).

## Who does what

| Role | Who | Owns | Writes | Decides | Escalates |
|---|---|---|---|---|---|
| **Owner** | you | the goal and the reserved decisions | answers at the checkpoints, `plan/decisions.md` entries for reserved decisions | money, legal, credentials, the brand, scope changes, approvals | nothing |
| **Product owner** | agent | what is built and why | `docs/product/`, its entries in `docs/decisions.md` | scope, priority, acceptance, copy, pricing within budget | reserved decisions |
| **CTO** | agent | how it is built, run and kept safe | `docs/architecture/`, `docs/adr/`, `docs/sdlc/`, `AGENTS.md`, `plan/`, `tashfin.yaml` | architecture, stack, process, the plan | paid vendors, production credentials, irreversible infrastructure |
| **Builder** | agent, one session per task | one task, start to landing-ready | code, tests, the run's plan, decisions and summary | how to implement within the brief and the rules | product and technical questions to the product owner and CTO (or by their rules under `--decide auto`) |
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
           questions during the build ──▶ product owner / CTO ──▶ owner only if reserved
```

- **Product owner and CTO** negotiate: the product owner decides what and why, the CTO decides how. When they
  disagree, both options and the decision go into `docs/decisions.md`.
- **The builder** asks them rather than the owner. With `--decide auto` it takes their decision itself by their
  written rules and records it; the report lists every one.
- **Reviewers and the investigator** never write code. Their independence is the point.
- **The launcher and the queue** are programs, so the last word on "green" never belongs to an agent.

## Review lenses

The reviewer runs as one or more lenses. The normal tier uses `combined`, a compact checklist of all of them. The high
tier uses `code` plus two specialists chosen for the task, then `synthesize`.

| Lens | Looks for |
|---|---|
| `code` | correctness, clarity, fit with the codebase |
| `tests` | acceptance proven, tests that fail without the change, no hollow tests |
| `errors` | swallowed errors, silent fallbacks, unclear messages |
| `simplify` | needless complexity, duplication |
| `async` | races, cancellation, blocking work, unbounded concurrency |
| `performance` | hot paths, unbounded memory, N+1 queries |
| `security` | auth, input handling, secrets, data exposure |
| `ui` | the project's UI rules, accessibility, states |
| `docs` | docs changed with behaviour |
| project lenses | what the project adds, for example tenant isolation or API compatibility |

## Adding a role

A project can add agents (for example a designer, a data analyst or a security officer) the same way: one job, known
files, a clear line between what it decides and what it escalates. Put the agent in `.claude/agents/` and name it in
`AGENTS.md` and `plan/decisions.md`, so the builder knows to ask it.
