# Project configuration

> Status: built in milestone M1. Names and shapes may still change until the first release. The schema is
> [`schemas/tashfin.schema.json`](../../schemas/tashfin.schema.json); a full example is
> [`examples/rust-react/tashfin.yaml`](../../examples/rust-react/tashfin.yaml).

## Goal

Everything that belongs to one project lives in that project's repository, in one file plus one folder. The core
holds no project names, tools or rules. Today's first project becomes the "Rust + React" example.

```
your-repo/
  tashfin.yaml          the config below
  tashfin/
    prompts/            fragments added to the core prompts (project rules, stack notes, extra lenses)
    rules/              optional rule packs (security, UI) the core's rule engine runs
    e2e-map.yaml        which end-to-end specs a change relates to
  plan/
    tasks.yaml          the plan (see task-format.md)
    decisions.md        how the factory decides on its own in this project
```

## `tashfin.yaml`

```yaml
version: 1

project:
  name: my-app
  default_branch: main
  rules: AGENTS.md            # the file every agent must read first

preset: node                  # rust | node | python | none: default checks, caches, test runners

plan:
  tasks: plan/tasks.yaml
  decisions: plan/decisions.md

land:
  mode: pr                    # pr | main | none
  commit: "{id}: {title}"

flow:
  mode: lean                  # lean | thorough
  fix_rounds: 3
  review_rounds: 3
  plan_max_lines: 15
  decide: owner               # owner | auto

review:
  normal: [combined]
  high: [code, tests, security]   # the code lens + two specialists, then a synthesizer
  high_when:                  # paths that make a task high-risk without `risk: high`
    - "src/auth/**"
    - "migrations/**"

lanes:
  max: 2
  ports: { base: 9500, block: 10, skip: [9600] }
  disk:
    min_free_gb: 15
    clean_below_gb: 30
    lane_max_gb: 30
  env:                        # exported to the agent and checks, per lane
    WEB_PORT: "{port.0}"
    API_PORT: "{port.1}"
    BASE_URL: "http://127.0.0.1:{port.0}"

services:
  compose: infra/compose.yaml   # optional; one compose project per lane

checks:
  - name: lint
    stage: 1
    run: npm run lint
    when: [package.json]
    fast: true
  - name: typecheck
    stage: 1
    run: npm run typecheck
    when: [tsconfig.json]
    fast: true
  - name: unit tests
    stage: 2
    run: npm test
    fast: true
  - name: build
    stage: 3
    run: npm run build

e2e:
  setup: docker compose -f infra/compose.yaml up -d --wait --build
  run: npx playwright test {specs}   # {specs}: the selected specs, or nothing for a full run
  retry: npx playwright test --last-failed
  teardown: docker compose -f infra/compose.yaml down -v --remove-orphans
  specs: e2e                  # where spec files live (paths in the map are relative to it)
  map: tashfin/e2e-map.yaml
  full_every: 5               # every spec after this many landings without a full run
  full_on_milestone_close: true
  exclusive: true             # one lane at a time machine-wide

guard:
  protected:
    - tashfin.yaml
    - tashfin/**
    - .github/workflows/**
    - tests/acceptance/**
  forbid_added:               # patterns an agent may not add
    - { pattern: "\\.(skip|only)\\(", in: ["**/*.test.ts", "**/*.spec.ts"], reason: "skipped or focused test" }
    - { pattern: "eslint-disable|@ts-ignore|@ts-expect-error", reason: "silenced check" }
  forbid_removed_lines_in:    # config whose lines may only grow stricter
    - tsconfig.json
    - biome.json
  secrets:                    # never read by agents
    - ".env*"
    - "**/*.pem"
```

## What the core keeps

The core owns the queue, lanes, port claims, worktrees, CPU and disk rules, the agent session and its ladder, the
launcher's final check, landing, usage-limit waits, the dashboard, timing reports, the end-to-end selection engine,
the guard engine and the rule engine. A project only fills in the data above.

## Presets

A preset supplies default `checks`, cache directories, the fast-mode package selection (for example, "the crates the
change touches and their dependents" for Rust) and guard patterns for its ecosystem. A project's own `checks` replace
the preset's list; `checks_extra` adds to it.

## Decided in M1

- `review.high_when` lives in the config (paths); a task can also say `risk: high` in the plan. Either makes it
  high-risk.
- Prompt fragments are plain Markdown appended to the core prompts: `tashfin/prompts/<agent>.md` under "This project",
  and one file per extra review lens in `tashfin/prompts/lenses/`.
- Rule packs are data only (`forbid`, `require`, `forbid_file`, with globs and `except`); anything that needs code is
  a project check in `checks` that runs the project's own script.
