# M1: Extract the Core — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a `tashfin` CLI in `src/` that runs any project's plan from that project's `tashfin.yaml`, with nothing of
the first project left in the core.

**Architecture:** Bun + TypeScript, Node built-ins only at runtime. One module per job (`src/README.md` map). The
project root is the git top level of the current directory; state lives in `~/.tashfin/projects/<project.name>/`
(never the first project's `~/.tashfin/<repo>/`, so the live pipeline is untouched). Stack knowledge lives in
`presets/<name>/index.ts`; project knowledge in `tashfin.yaml` + `tashfin/`. Agents ship in `plugin/agents/`; a
project's `tashfin/prompts/*.md` fragments are appended to them.

**Tech Stack:** Bun 1.3 (`Bun.YAML`, `Bun.Glob`, `Bun.spawn`, `bun test`), TypeScript strict, `claude` CLI (adapter).
Dev only: `ajv` (tests check the schemas against the code's defaults and examples).

**Spec:** `ROADMAP.md` (M1), `docs/adr/0005-core-and-project-config.md`, `docs/adr/0008-claude-code-plugin-and-cli.md`,
`docs/design/configuration.md`, `docs/design/task-format.md`, `schemas/*.json`. Source being extracted (read-only):
the first project's `tools/tashfin/*.ts`, `tools/master/master.ts`, `.claude/agents/tashfin*.md`.

## Global Constraints

- No tool, language, product or first-project name in `src/` (ADR 5). Stack names only in `presets/` and `examples/`.
- Node built-ins only in `src/` at runtime; no `npm` dependency without an issue.
- Every child process has a timeout; every loop a limit (AGENTS.md).
- Never write under the first project's `~/.tashfin/<repo>/` or its `tools/`.
- Defaults are the safe ones: `land.mode: pr` (falls back to refusing without a remote), protected paths on, secrets
  files denied to agents.
- Each check result JSON keeps the first project's shape: `{green, sha, full, partial, skipped, failed[], warnings[],
  gates[{name, status, code, seconds, reason, stage}]}` (the dashboard and launcher read it).

## Review Focus

1. A project with no remote: `land.mode: pr` must refuse before building, `main` must move local main.
2. A plan with a dependency on a later or unknown task, a duplicate id, or a `deferred` task: `plan check` fails
   clearly, the queue never starts a deferred task.
3. Two lanes started at the same moment: port claims never hand one block to two runs.
4. A check whose `when` path is missing is skipped with the reason, never silently passed or failed.
5. A dirty tree on a full gate: red at once with "Uncommitted changes", nothing else run.

---

### Task 1: Scaffold, process helpers, config

**Files:** create `package.json`, `tsconfig.json`, `bunfig.toml`, `src/core/sh.ts`, `src/core/paths.ts`,
`src/config/load.ts`, `src/config/defaults.ts`; tests `tests/config.test.ts`, `tests/helpers.ts`.

**Interfaces — produces:**
- `sh(cmd: string[], o?: {cwd?, env?, timeoutMs?, killSignal?}): {code, out, err}`; `must(...)`; `setShDefaults()`.
- `projectRoot(cwd = process.cwd()): string` (git top level; throws "not a git repository").
- `stateDir(cfg): string` = `$TASHFIN_HOME` or `~/.tashfin/projects/<project.name>`.
- `loadConfig(root: string): Config` — reads `tashfin.yaml`, applies `DEFAULTS` and the preset, validates; errors name
  the field (`tashfin.yaml: flow.fix_rounds must be 1-10`).
- `type Config` mirrors `schemas/tashfin.schema.json` with every default filled.
- `tests/helpers.ts`: `tempRepo(files: Record<string,string>): string` (git init, one commit on `main`).

- [ ] Test: the minimal example loads with defaults filled (`lanes.max === 2`, `land.mode === 'pr'`,
      `flow.review_rounds === 3`); a bad `flow.mode` throws naming `flow.mode`; unknown top-level key throws.
- [ ] Test (ajv, dev): `examples/*/tashfin.yaml` validate against the schema; `DEFAULTS` validate too.
- [ ] Implement; extend the schema for the check fields the first project needed: `fast_run`, `needs`, `requires`,
      `install`, `fallback`, `env`, `when_contains`, `cache`, `exclusive`, `setup`, `teardown`, `retry`; and
      `e2e.setup/teardown/retry/cwd/timeout_s`. Update `docs/design/configuration.md`.
- [ ] Commit `feat(config): load and validate tashfin.yaml`.

### Task 2: The plan

**Files:** create `src/plan/plan.ts`, `src/plan/brief.ts`; test `tests/plan.test.ts`.

**Interfaces — produces:**
- `loadPlan(cfg): Plan` (`{milestones, tasks}`; checks unique ids, deps known and earlier, closers exist).
- `landedIds(root, cfg): Set<string>` (subjects matching `land.commit`'s `{id}` prefix on the base ref) ∪ ledger.
- `nextTask(plan, done, exclude): Task | null` — list order, deps done, not deferred, milestone not held.
- `riskOf(task, cfg): {tier, why}` — `task.risk`, else `review.high_when` globs against `task.files`.
- `highLenses(cfg): [string, string]` — `review.high` minus `code`, first two.
- `brief(task, plan, cfg): string` — problem, outcome, invariants, acceptance, files, docs, rules file, decisions
  file, "build this task only", the checks list.
- `allowFor(plan, done, milestoneId | 'next'): string[]` — the milestone and every earlier one, not done, not held.

- [ ] Tests: dependency on a later task throws; deferred task never `next`; `riskOf` high from a glob;
      `allowFor('next')` picks the first unfinished milestone; brief contains every acceptance line.
- [ ] Implement, port `status`, `next`, `brief`, `milestone` from the first project's `master.ts`.
- [ ] Commit.

### Task 3: The guard

**Files:** create `src/guard/guard.ts`; test `tests/guard.test.ts`.

**Interfaces — produces:** `guard({cwd, base, sha?, cfg}): {fails, warns}`. Config: `guard.protected` (globs; the
core adds `tashfin.yaml`, `tashfin/**`), `guard.forbid_added[{pattern, in?, reason, unless_near?, outside_tests?}]`,
`guard.forbid_removed_lines_in` (warnings for reviewers), `guard.secrets` (adding such a file fails),
`guard.test_paths`, `guard.test_region` (a regex that opens a test region in a file, for the Rust preset). Plus the
merge-tree conflict check.

- [ ] Tests on a temp repo: protected path edit fails; `.only(` in a test file fails with its reason; `allow` with an
      `unless_near` comment passes; `.env` added fails; a removed config line warns.
- [ ] Implement from the first project's guard, generalised; the first project's dependency rule stays out (project
      rule pack).
- [ ] Commit.

### Task 4: Presets, checks, e2e selection, rules

**Files:** create `presets/node/index.ts`, `presets/rust/index.ts`, `src/gate/gate.ts`, `src/gate/lock.ts`,
`src/e2e/select.ts`, `src/rules/rules.ts`; tests `tests/gate.test.ts`, `tests/e2e.test.ts`, `tests/rules.test.ts`.

**Interfaces — produces:**
- `type Preset = {checks, guard?, laneEnv?(laneDir): Record<string,string>, packages?(root, files): string | null,
  prune?(laneDir): number}`; `loadPreset(name)`.
- `runGate({root, cfg, task?, fast, only?, skip?, out?, env}): Promise<GateResult>`; CLI `tashfin gate`.
- `selectE2e({root, cfg, base, files, task, plan}): Selection` — map file rules (`none`, `all`, `paths`, `keywords`,
  `core`, `always`), every spec for a milestone closer or after `full_every` landings.
- `runRules(root, packs)`: a rule pack is YAML `{rules: [{name, files, forbid?|require?, except?, message}]}`; the
  built-in check `rules` runs `tashfin/rules/*.yaml`.

- [ ] Tests: stages run in order, a stage's checks in parallel; `when` missing → skip with reason; `needs` failed →
      blocked; `--fast` runs only `fast`; dirty tree fails a full run; `cache` skips on an unchanged key; `{packages}`
      null → skipped; e2e closer selects all.
- [ ] Implement from the first project's `gate.ts` and `e2e-select.ts`.
- [ ] Commit.

### Task 5: Lanes, agent adapter, launcher, landing

**Files:** create `src/lanes/ports.ts`, `src/lanes/disk.ts`, `src/lanes/worktree.ts`, `src/agent/claude.ts`,
`src/run/run.ts`, `src/run/land.ts`, `src/prompts/agents.ts`; test `tests/run.test.ts`, `tests/ports.test.ts`.

**Interfaces — produces:**
- `claimFreeBlock(state, from, block, skip): number`, `releaseBlock(port)`; `laneEnv(cfg, port, lane)` expands
  `{port.N}` and `{port}`.
- `agentSession({cwd, env, prompt, session, resume, agentsFile, settingsFile}): {text, isError}` — `claude -p`; the
  command is `$TASHFIN_AGENT_CMD` when set (tests use a fake agent script).
- `resetWait(text): number | undefined` (usage-limit parser, unit tested).
- `tashfin run <ID> [--land] [--guidance] [--brief-file] [--port] [--force] [--plan-gate] [--approve-gate] [--decide]
  [--review-rounds] [--fix-rounds] [--thorough] [--risk]`, `tashfin approve <ID> [--revise]`, `tashfin runs [<ID>]`.
- `buildAgents(cfg, mode): agents JSON` from `plugin/agents/{builder,reviewer,investigator}.md` + project fragments.
- Secrets: a settings file with `permissions.deny` `Read(...)`/`Edit(...)` for each `guard.secrets` pattern.

- [ ] Tests: two concurrent claims get different blocks; `resetWait('resets 3pm')` waits until 15:02; a full run with
      a fake agent (commits a file, writes a green verdict and result) lands on local `main` with `land.mode: main`;
      `land.mode: pr` without a remote refuses before the agent starts.
- [ ] Implement from the first project's `run.ts` and `lib.ts`; macOS-only calls behind a platform check.
- [ ] Commit.

### Task 6: Queue and watchdog

**Files:** create `src/queue/queue.ts`, `src/queue/watchdog.ts`; test `tests/queue.test.ts`.

- [ ] Tests: `watchdog.decide()` rules (no pid, healthy, grace, cooldown, act); `queue --dry` lists ready, waiting and
      allowed tasks for a temp project.
- [ ] Implement from the first project's `queue.ts` (lanes, retries at list place, allow and rearm files, disk budget,
      adopt, heartbeat, reload) and `watchdog.ts`.
- [ ] Commit.

### Task 7: Dashboard and timing reports

**Files:** create `src/dashboard/dashboard.ts`, `src/dashboard/insights.ts`; test `tests/dashboard.test.ts`.

- [ ] Test: `/api` on a temp state dir returns the snapshot shape; `/doc` refuses a name outside the allowed list.
- [ ] Implement from the first project's `dashboard.ts` and `insights.ts`; activity labels from the project's check
      names instead of fixed tool names; binds 127.0.0.1.
- [ ] Commit.

### Task 8: Agents, CLI, init

**Files:** create `plugin/agents/tashfin.md`, `plugin/agents/tashfin-reviewer.md`, `plugin/agents/tashfin-investigator.md`,
`src/cli.ts`, `src/init/init.ts`; modify `plugin/skills/kickoff/SKILL.md`, `.claude-plugin`/`plugin.json`.

- [ ] Prompts: the first project's three, with stack and product rules moved out; slots are the project's rules file,
      `tashfin/prompts/<agent>.md`, `tashfin/prompts/lenses/<lens>.md`.
- [ ] `tashfin init [--preset]`: writes `tashfin.yaml`, `plan/tasks.yaml`, `plan/decisions.md` when missing.
- [ ] Test: `tashfin init` in a temp repo, then `tashfin plan check` passes.
- [ ] Commit.

### Task 9: The first project's config as an example, docs, release notes

**Files:** create `examples/rust-react/` (generic names); modify `README.md`, `ROADMAP.md`, `CHANGELOG.md`,
`src/README.md`, `presets/README.md`, `tests/README.md`, `docs/getting-started.md`, `docs/design/*.md`.

- [ ] Example: `tashfin.yaml`, `tashfin/e2e-map.yaml`, `tashfin/prompts/*`, `tashfin/rules/*`, `plan/tasks.yaml`.
- [ ] `tashfin gate --list` and `tashfin plan status` run on the example.
- [ ] Privacy scan: no first-project names, paths or emails.
- [ ] Commit and push.
