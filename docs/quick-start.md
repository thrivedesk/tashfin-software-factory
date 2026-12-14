# Quick start

Install Tashfin, check your machine, and land a first task in about ten minutes. Then point it at your own project.

## What you need

This is the one prerequisites list; other pages link here.

| What | Why | Check |
|---|---|---|
| macOS or Linux | Tashfin uses bash, `nohup` and the system's keep-awake tool. **Windows: only through WSL** (not native Windows) | `uname` |
| [Bun](https://bun.sh) 1.3 or later | Tashfin runs on it | `bun --version` |
| git | every task is a branch and a commit | `git --version` |
| [Claude Code](https://docs.claude.com/en/docs/claude-code/setup), signed in or with an API key | the agent that builds, reviews and fixes | `claude --version` |
| [GitHub CLI](https://cli.github.com), signed in (`gh auth login`) | optional: only if tasks land as pull requests (`land.mode: pr`) | `gh auth status` |
| Docker | optional: only for the [sandbox](sandbox.md) or a project with a compose stack | `docker info` |

## 1. Install

```bash
# from the GitHub release tarball
bun add -g https://github.com/thrivedesk/tashfin-software-factory/releases/download/v0.1.0/tashfin-0.1.0.tgz

# or download it first, then give Bun its absolute path
bun add -g "$PWD/tashfin-0.1.0.tgz"

# or from a checkout
git clone https://github.com/thrivedesk/tashfin-software-factory.git
cd tashfin-software-factory && bun install && bun link

tashfin --version
```

Tashfin is not on npm yet. Bun needs the tarball's full path or URL: `bun add -g ./tashfin-0.1.0.tgz` fails with
"ENOENT extracting tarball". If `tashfin` is not found afterwards, add Bun's global bin to your `PATH`:
`export PATH="${BUN_INSTALL:-$HOME/.bun}/bin:$PATH"`.

The Claude Code plugin (the kickoff, the planning team and the `operate` skill) is optional but makes Claude drive
Tashfin for you:

```text
/plugin marketplace add thrivedesk/tashfin-software-factory
/plugin install tashfin@thrivedesk
```

From a tarball, point the marketplace at the unpacked package instead (it holds the plugin in `plugin/`):
`tar xzf tashfin-0.1.0.tgz`, then `/plugin marketplace add /full/path/to/package`.

Tashfin keeps each project's state (runs, worktrees, the queue) in `~/.tashfin/projects/<project>/`, and the
machine's locks and port claims in `~/.tashfin/machine/`. `TASHFIN_HOME` replaces the project's folder (one
`TASHFIN_HOME` per project), `TASHFIN_MACHINE_DIR` the machine's. The paths in these pages are the defaults.

## 2. Check your machine

```bash
tashfin doctor
```

```text
ok   bun      1.3.14
ok   git      git version 2.55.0
ok   claude   2.1.332 (Claude Code)
warn project  not inside a git repository: only the machine was checked
              → run `tashfin doctor` in your project
```

Every `fail` line says what to run to fix it. Inside a project, `doctor` also checks `tashfin.yaml`, the plan, the
default branch and how tasks will land.

## 3. Land a task: the tutorial

```bash
mkdir textkit && cd textkit && git init -b main
tashfin init --example tutorial
git add -A && git commit -m "Start the tutorial"
tashfin run TEXT-01
```

Two minutes later:

```text
TEXT-01: landed (main @ 1d49d55 (local, no remote))
Run: /home/you/.tashfin/projects/textkit/runs/TEXT-01_2026-12-08T19-19-23
```

An agent read the task, wrote `slugify` and its tests, ran the checks, had a second agent review it, and Tashfin ran
the checks again itself before squashing it onto `main`. [The tutorial](tutorial.md) walks through each step, what to
look at, and how to build the rest of the plan with the queue and the dashboard.

## 4. Your own project

In your repository:

```bash
tashfin init            # tashfin.yaml for the stack it finds, an empty plan, AGENTS.md
tashfin doctor
tashfin gate --list     # the checks it found; make them pass on main before building
```

Then fill `plan/tasks.yaml` with tasks ([writing tasks](writing-tasks.md)) or let Claude do it: with the plugin, ask
"use Tashfin to build this" and it runs the [kickoff](getting-started.md). Set up your checks with
[configuring checks](configuring-checks.md), then:

```bash
tashfin start           # the queue and the dashboard, in the background
tashfin status          # or open http://127.0.0.1:7777
```

When something goes wrong: [troubleshooting](troubleshooting.md). What it costs: [costs and usage
limits](costs-and-usage-limits.md).
