# Configuring checks

The checks decide whether a task lands. They are your commands (lint, type check, tests, build, end-to-end tests),
run by Tashfin without any AI in the loop: exit 0 passes, anything else fails. The agent runs them while it works;
Tashfin runs them again itself on the commit that lands. Configure them in `tashfin.yaml`; the full reference is
[configuration](design/configuration.md) and [`schemas/tashfin.schema.json`](../schemas/tashfin.schema.json).

## Start from your preset

`tashfin init` picks a preset from the files it finds (`Cargo.toml` → `rust`, `package.json` → `node`,
`pyproject.toml` or `requirements.txt` → `python`). Each preset brings checks for its ecosystem, each applying only
when its files exist. See what applies to your repository now:

```bash
tashfin gate --list
```

```text
0 guard            applies
1 install          applies
2 lint             applies
2 typecheck        applies
3 unit tests       applies
3 build            not applicable: package.json has no "build"\s*:
```

Add your own checks to the preset's with `checks_extra`, or replace the preset's list with `checks`:

```yaml
preset: node
checks_extra:
  - { name: e2e smoke, stage: 4, run: npm run test:smoke, needs: [build] }
```

## A check

```yaml
checks:
  - name: unit tests          # required; shown in results and the dashboard
    run: npm test             # required; a shell command, run from the repository root (or `cwd`)
    stage: 2                  # default 1; stages run in order, the checks of one stage at the same time
    fast: true                # also run in quick mode (below)
    fast_run: npm test -- --changed   # the command in quick mode, if different
    when: [package.json]      # applies only when these paths exist
    timeout_s: 1200           # default 1800
    needs: [install]          # blocked (not run) unless these passed
```

| Key | Use it for |
|---|---|
| `when`, `when_contains` | a check that applies only once its files exist (`when_contains: { file: package.json, pattern: '"lint"\s*:' }`): an early task can add the lint config and the lint check switches itself on |
| `needs` | ordering inside a stage, and not running tests after the install failed |
| `cwd`, `env` | a check that runs in a subfolder or needs variables; `env` values can use the lane's ports (below) |
| `requires`, `install`, `fallback` | a check that needs a program: `requires: cargo-deny`, `install: "cargo install cargo-deny"` is shown when it is missing, `fallback` runs instead |
| `cache: { key: [...], stamp: ... }` | skip an expensive step (an install) while its key files are unchanged; the stamp file records their hash |
| `setup`, `teardown` | bring something up before the check and take it down after (a database for integration tests) |
| `retry` | one rerun when red, for tests that fail for reasons outside the code (`retry: npx playwright test --last-failed`); red twice is red |
| `exclusive` | one run of this check at a time on the whole machine (a heavy test suite) |

## Full and quick runs

```bash
tashfin gate              # full: every check, on the committed HEAD; the tree must be clean
tashfin gate --fast       # quick: the `fast` checks, on the working tree as it is, stopping at the first red stage
tashfin gate --only lint,typecheck
tashfin gate --skip build # a partial run: never counts as green
```

Only a full run is green, and only a green full run on the exact commit lands. The agent iterates with `--fast` and
finishes with a full run; Tashfin's own final check is a full run with caches ignored.

## Built-in checks

| Check | Stage | What it does |
|---|---|---|
| `guard` | 0 | protected paths not changed, forbidden patterns not added, no secrets files, no merge conflict with the base. When it fails nothing else runs |
| `rules` | 1 | your rule packs in `tashfin/rules/*.yaml`, when that folder exists |
| `e2e` | 9 | the end-to-end tests of the `e2e:` block: the specs related to the change, and all of them when a milestone closes |

## The guard

The guard is how you keep an agent from passing a check by weakening it:

```yaml
guard:
  protected:                  # an agent may not change these (tashfin.yaml and tashfin/** always are)
    - .github/workflows/**
    - tests/acceptance/**
  forbid_added:               # patterns an agent may not add
    - { pattern: "\\.(skip|only)\\(", in: ["**/*.test.ts"], reason: "skipped or focused test" }
    - { pattern: "eslint-disable|@ts-ignore", reason: "silenced check" }
  forbid_removed_lines_in:    # config whose lines may only be added, never removed
    - tsconfig.json
  secrets:                    # never read by agents
    - ".env*"
```

Presets add their ecosystem's patterns (skipped tests, lint and type-check silencers). A guard failure names the
file, the line and the reason, so the agent fixes the code instead.

## Ports and parallel lanes

With `lanes.max` above 1, tasks build side by side. Each lane gets its own block of ports; pass them to your checks so
two lanes never fight over a port:

```yaml
lanes:
  max: 2
  ports: { base: 9500, block: 10 }
  env:
    API_PORT: "{port.0}"
    BASE_URL: "http://127.0.0.1:{port.0}"
```

Every check and the agent see `API_PORT` and `BASE_URL` set to their lane's own values.

## Before the first task

The gate must be green on `main` before the queue starts: a task can only land on green, and a red check it didn't
cause would stop every task.

```bash
git status                # clean
tashfin gate              # green
```

If a check is red on `main`, fix it first (or make it the plan's first task, with the queue limited to it).
