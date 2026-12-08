# M4: Ready to Announce — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** someone outside the project installs Tashfin and lands a task by following the docs alone.

**Architecture:** Tashfin stays a Bun package (Bun is already required: the queue, presets and checks run on it), so
"install" is `bun add -g` of a packed tarball (a GitHub release asset now, npm once the owner settles the name). The
CLI re-invokes itself through `process.execPath` instead of a `bun` found on `PATH`. A new `tashfin doctor` checks the
machine and the project; `tashfin init --example tutorial` scaffolds a tiny Bun project whose plan lands in minutes.
Docs gain a quick start, the tutorial and the five how-to pages the roadmap names; a docs test keeps links and
commands honest.

**Tech Stack:** Bun 1.3 (`bun pm pack`, `bun add -g`, `bun test`), TypeScript strict, GitHub Actions.

**Spec:** `ROADMAP.md` (M4), `docs/launch-checklist.md`. Owner decision 2026-12-09: M3 is covered by the products
already built with the pre-extraction version; M4 goes first.

## Global Constraints

- No product, first-project or owner detail (names, paths, addresses) in code, docs or examples (ADR 5, M1's scan).
- Node built-ins only in `src/` at runtime; no new runtime dependency.
- Every child process has a timeout; doctor's probes 10 s each.
- Nothing is published: no `npm publish`, no repository settings changed. The release workflow builds and attaches
  the tarball only on a `v*` tag the owner pushes.
- Owner-only items on the launch checklist (name, ported-code ownership, vendor terms, business model, contacts) stay
  open and are listed, not decided.

## Review Focus

1. Installed globally, `tashfin queue`/`start`/`run` spawn the CLI from the installed package, not a checkout, and
   work when `bun` is not on `PATH` (only `process.execPath`). Test in Task 1.
2. `doctor` on a machine without `claude` or `gh`: names the missing tool and how to get it, exits 1; never hangs on a
   tool that waits for input (stdin closed, timeout). Test in Task 2.
3. `init --example tutorial` in a repo that already has some of its files: keeps them, writes the rest, says which.
   Test in Task 3.
4. The tutorial's checks are green on a fresh copy with nothing but Bun and git (no npm, no network). Test in Task 3.
5. A doc link or a `tashfin <command>` in a doc that does not exist fails the suite. Test in Task 4.

---

### Task 1: Installable package, self-invocation

**Files:** modify `package.json`, `src/core/paths.ts`, `src/queue/queue.ts`, `src/queue/watchdog.ts`,
`src/run/run.ts`, `src/start/start.ts`; test `tests/install.test.ts`.

**Interfaces — produces:** `selfCommand(): string[]` in `src/core/paths.ts` = `[process.execPath, <TOOL_ROOT>/src/cli.ts]`;
every place that spawned `bun …/src/cli.ts` uses it (shell strings quote each part).

- [ ] Test: `selfCommand()[0] === process.execPath` and `selfCommand()[1]` exists.
- [ ] Test (install): `bun pm pack` the repo into a temp dir; `bun add -g <tarball>` with `BUN_INSTALL=<temp>`; with
      `PATH=<temp>/bin:/usr/bin:/bin` (git kept, the dev checkout's bun not first) `tashfin --version` prints
      `package.json`'s version, `tashfin init` in a temp git repo writes `tashfin.yaml`, `tashfin plan check` passes.
- [ ] Implement: `package.json` drops `private`, adds `files` (`src`, `presets`, `plugin`, `schemas`, `examples`,
      `README.md`, `LICENSE`, `CHANGELOG.md`, `llms.txt`), `repository`, `keywords`; `selfCommand` and its four callers.
- [ ] `bun run check` green; commit `feat(install): installable package; the CLI runs itself through process.execPath`.

### Task 2: `tashfin doctor`

**Files:** create `src/doctor/doctor.ts`; modify `src/cli.ts` (usage + case); test `tests/doctor.test.ts`.

**Interfaces — produces:** `doctor(cwd: string, env = process.env): Promise<{ lines: DoctorLine[]; ok: boolean }>`,
`type DoctorLine = { status: 'ok' | 'warn' | 'fail'; name: string; detail: string; fix?: string }`. CLI prints
`ok   bun: 1.3.14` style lines (fix indented under a failure), exits 1 when any `fail`.

Probes (each with stdin ignored and a 10 s timeout): `bun` ≥ 1.3.0 (from `Bun.version`); `git` present; `claude` CLI
present (fail with the install link) and `claude --version`; inside a project: `tashfin.yaml` loads, the plan passes
`plan check`, the default branch exists, `land.mode: pr` with a remote → `gh auth status` ok (else fail with
`gh auth login`), `land.mode: pr` without a remote → fail ("set land.mode: main or add a remote"); sandbox on →
`docker info` answers; free disk ≥ `lanes.disk.min_free_gb` (warn). Outside a git repo: the machine probes only and a
note "run it in your project for the project checks".

- [ ] Tests (fake `PATH` dir with stub scripts): all present in the tutorial example → every line ok, `ok: true`; no
      `claude` → fail naming `claude` with a fix; `land.mode: pr` + remote + `gh` stub exiting 1 → fail with
      `gh auth login`; a stub `claude` that sleeps 60 s → fail "did not answer in 10 s" within 15 s; a bad
      `tashfin.yaml` → fail naming the key.
- [ ] Implement; `bun run check` green; commit `feat(doctor): tashfin doctor checks the machine and the project`.

### Task 3: The tutorial example and `init --example`

**Files:** create `examples/tutorial/{package.json, AGENTS.md, tashfin.yaml, plan/tasks.yaml, plan/decisions.md,
src/index.ts, tests/index.test.ts, tashfin/prompts/tashfin.md, .gitignore}`; modify `src/init/init.ts`, `src/cli.ts`,
`examples/README.md`; test `tests/init.test.ts`, `tests/examples.test.ts`.

**Interfaces — produces:** `init(root, { preset?, name?, example? })`; `--example <name>` copies `examples/<name>/`
file by file (kept/wrote lines as today; unknown name → error listing the examples).

The tutorial: project `textkit`, preset `none`, checks `typecheck`-free: `{ name: tests, stage: 1, run: "bun test",
fast: true }`; `land.mode: main`, `lanes.max: 1`, `flow.decide: auto`. Plan milestone `TEXT` (closer `TEXT-03`):
`TEXT-01` `slugify(text): string` (lowercase, ASCII letters/digits, single `-` between words, trims `-`; acceptance:
`"Hello, World!"` → `"hello-world"`, `"  Ça va  "` → `"ca-va"`, `""` → `""`); `TEXT-02` `wordCount(text): number`
(whitespace-separated words; `"one  two\nthree"` → 3, `""` → 0); `TEXT-03` journey: `bun src/cli.ts slug "Hello
World"` prints `hello-world`, `bun src/cli.ts words "a b c"` prints `3`, tested by spawning it. Starts green: one
test that `src/index.ts` loads.

- [ ] Test: `init --example tutorial` in an empty temp repo writes every file; `plan check` valid; `gate` green (Bun
      only); run twice → every line `kept`; with an existing `AGENTS.md` → kept, the rest written; `--example nope`
      throws listing `minimal, rust-react, sandbox, tutorial`.
- [ ] Test (`examples.test.ts` already loads every example): the tutorial loads.
- [ ] Implement; `bun run check` green; commit `feat(init): --example; the tutorial project`.

### Task 4: The docs, kept honest by a test

**Files:** create `docs/quick-start.md`, `docs/tutorial.md`, `docs/writing-tasks.md`, `docs/configuring-checks.md`,
`docs/costs-and-usage-limits.md`, `docs/troubleshooting.md`; modify `docs/dashboard.md` (a "Reading it" section: each
health light, step, outcome and what to do), `docs/getting-started.md` (install = the release tarball + doctor),
`README.md` (install and quick start), `docs/README.md` (index), `llms.txt`, `plugin/skills/operate/SKILL.md` (run
`tashfin doctor` first); test `tests/docs.test.ts`.

Content sources (read the code, don't guess): task fields from `schemas/tasks.schema.json` and
`docs/design/task-format.md`; check keys from `schemas/tashfin.schema.json` and `src/gate/gate.ts`; usage-limit waits
from `src/run/run.ts`; outcomes and exit codes from `src/cli.ts` and `src/start/start.ts`; stuck and blocked from the
run directory layout. Troubleshooting is one section per symptom: what you see, why, the command that fixes it.

- [ ] Test: every relative link in `*.md` (repo root, `docs/`, `plugin/`, `examples/`) points at a file that exists,
      and a `#anchor` at a heading in it; every `tashfin <word>` at the start of a line in a fenced block names a
      command `tashfin help` lists.
- [ ] Write the pages; `bun run check` green; commit `docs: quick start, tutorial and the how-to pages`.

### Task 5: Release workflow and the checklist's repository items

**Files:** create `.github/workflows/release.yml`; modify `.github/workflows/ci.yml` (nothing new: the docs test runs
in `bun test`), `CHANGELOG.md`, `ROADMAP.md` (M3 note per the owner, M4 status), `docs/launch-checklist.md`.

- [ ] `release.yml`: on `push: tags: ['v*']`, permissions `contents: write`, the same pinned checkout and setup-bun
      as `ci.yml`, `bun install --frozen-lockfile`, `bunx tsc --noEmit`, `bun test`, `bun pm pack`,
      `gh release create "$GITHUB_REF_NAME" tashfin-*.tgz --generate-notes` (version check: tag = `v` +
      `package.json` version, else fail).
- [ ] Run `gitleaks detect` over the full history (Docker image `zricethezav/gitleaks`, pinned) and the M1 privacy
      grep; record the results in the checklist.
- [ ] Commit `chore(release): release workflow; launch checklist updated`.

### Task 6: Exit check — a fresh reader

- [ ] A fresh agent with no context gets only the repository's tarball and the instruction "install Tashfin and land
      the tutorial's first task following the docs; report every place the docs were wrong or unclear". It runs on a Linux
      machine with its own `BUN_INSTALL` and `TASHFIN_HOME`, in a new folder.
- [ ] Fix every doc gap it reports; repeat until a run lands `TEXT-01` with no gap reported.
- [ ] Record in `ROADMAP.md` M4: what was tried and what an outside person must still try (the checklist's "Quick
      start tried by someone who has not seen the project" stays the owner's to arrange).
