# Comparison

How Tashfin compares with other tools people use to have agents build software. Facts about other projects come
from their own documentation, changelogs and repositories, checked in December 2026; each row links its source.
These tools change every week, so check them yourself before you rely on a row. Corrections are welcome: open an
issue or a pull request.

## At a glance

Categories, not single products. The tables further down name each product and link its source.

| | Planning frameworks (BMAD, Spec Kit, Kiro, superpowers, Taskmaster) | Open-source factories (Archon, Archon Software Factory, Agent Orchestrator, Gas Town, Symphony) | Hosted factories and cloud agents (Factory Missions, Mastra Factory, Warp, Copilot, Codex, Devin) | Session managers (Claude Squad, Conductor, Vibe Kanban, Orca) | **Tashfin** |
|---|---|---|---|---|---|
| Starts from | your idea; agents write a spec or PRD | issues, a tracker or a workflow; Archon Software Factory also takes PRDs and epics | issues; some triage and plan first (Missions, Mastra, Warp) | a task you type | **your goal; product owner and CTO agents write the PRD and the plan, and you approve twice** |
| Runs the plan unattended | no (the plan is the output) | yes | yes | no (a person steers) | **yes, one queue on one machine** |
| Tasks with dependencies | Taskmaster, Kiro tasks | yes (Archon `depends_on`, Beads; Archon Software Factory finds them itself) | Missions groups features in milestones | no | **yes, with milestones and `tashfin plan check`** |
| Who decides "green" | the agent and you | a merge gate: the review verdict and CI at the head commit (Archon) | required CI and branch rules; a person merges | the person | **the launcher re-runs every check locally on the caught-up commit that lands; no hosted CI needed** |
| Protected paths | no | common (Archon `protected_paths`, the Archon Software Factory land policy) | common (branch rules, rulesets) | no | **yes** |
| Detects a weakened check (skipped test, silenced lint, edited CI) | no | rare | rare | no | **yes, the guard** |
| Review | some (superpowers two-stage review, the BMAD QA agent) | specialist lenses and a merge queue (Archon) | a review bot or a person | the person | **built in, tiered by risk** |
| Usage limits | the person | Archon pauses the run and gives a resume command | the vendor handles them | the person | **waits and resumes the same session, also in headless runs** |
| Where it runs | your IDE or agent | your machine or server | the vendor's cloud (some self-host) | your machine | **your machine (macOS, Linux; Windows through WSL only)** |
| Isolation | none or worktrees | worktrees | a VM or sandbox per task | worktrees | **lanes: worktree, port block, compose project and warm cache each; optional container sandbox (experimental)** |
| Agent CLIs | several | several | the vendor's; some run several | several | **Claude Code only** |

## By tool

Each row says what the tool is, what it does better than Tashfin, and where the facts come from.

### Planning frameworks

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| BMAD Method | Agent roles (analyst, PM, architect, scrum master, developer, QA) that write a PRD and an architecture inside your IDE | Works in many IDEs and agents; a large community | [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD), checked 2026-12 |
| Spec Kit | GitHub's spec-driven toolkit: spec, plan, tasks | Works with any agent; a widely used spec format | [spec-kit](https://github.com/github/spec-kit), checked 2026-12 |
| Kiro (AWS) | A spec-driven IDE (requirements, design, tasks) with a background agent | A polished IDE flow from spec to task | [kiro.dev](https://kiro.dev), checked 2026-12 |
| superpowers | Claude Code skills: brainstorm, write a plan, then subagent-driven development with a two-stage review | A very large community; runs inside your own session | [superpowers](https://github.com/obra/superpowers), checked 2026-12 |
| Taskmaster | Task lists with dependencies for coding agents | Works with any agent | [claude-task-master](https://github.com/eyaltoledano/claude-task-master), checked 2026-12 |

These stop at the plan, or run it with a person in the loop. Tashfin's operate skill can turn a superpowers plan, a
spec or an issue list into its own task file and run it unattended.

### Open-source factories and orchestrators

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Archon | A YAML workflow engine for coding agents: a worktree per run, queues, `depends_on`, review lenses, a merge gate, a pause at usage limits | Any workflow shape; several agents; web UI, chat and GitHub triggers; a Windows installer; a larger community | [README](https://raw.githubusercontent.com/coleam00/Archon/dev/README.md), [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12 |
| Archon Software Factory | A pack on Archon: work items in, merged changes out. It takes issues, PRDs or epics, triages and plans them, finds dependencies, and lands by policy | The closest tool to Tashfin: local, driven by Claude Code, MIT. It also takes issues as input | [archon-software-factory](https://github.com/dynamous-community/archon-software-factory), checked 2026-12 |
| Agent Orchestrator | Plans, runs and supervises fleets of agents from task to merged pull request; a desktop app | Many agents; Mac, Windows and Linux; a board that tracks CI and review | [awesome-software-factories](https://github.com/pungme/awesome-software-factories), checked 2026-12 |
| Gas Town with Beads | A "Mayor" agent, a merge queue and dependency-aware issues | An issue tracker with dependencies that agents share | [gastown](https://github.com/steveyegge/gastown), [beads](https://github.com/steveyegge/beads), checked 2026-12 |
| OpenAI Symphony | A tracker-driven orchestrator: a spec plus an Elixir reference in which a Linear board drives agent runs, a workspace per issue | Intake from a tracker; an agent-neutral spec | [symphony](https://github.com/openai/symphony), checked 2026-12 |

### Hosted factories and cloud agents

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Factory Missions | Features grouped in milestones and planned before any code, with QA per feature | Planning and running in one product; no machine of yours to keep awake | [Missions docs](https://docs.factory.com/missions/overview), checked 2026-12 |
| Mastra Factory | An issue-to-pull-request factory: the agent drafts a plan, a person approves it; web and Slack | Hosted or self-hosted; app previews | [Mastra](https://mastra.ai/articles/best-software-factory), checked 2026-12 |
| Warp Factories / Oz | Cloud factory infrastructure that runs Claude Code, Codex and Warp agents | Cloud fleets; several agents | [Warp docs](https://docs.warp.dev/platform/software-factory.md), checked 2026-12 |
| GitHub Copilot coding agent, Agent HQ | Issue to pull request in GitHub Actions; Agent HQ adds Claude and Codex | Lives where your issues and CI already are | [GitHub blog](https://github.blog/news-insights/product-news/pick-your-agent-use-claude-and-codex-on-agent-hq/), checked 2026-12 |
| OpenAI Codex | An agent CLI plus cloud tasks, a sandbox per task | A cloud sandbox; an open-source CLI | [Codex](https://developers.openai.com/codex/pricing), checked 2026-12 |
| Devin | An autonomous engineer in cloud VMs | Fully hosted | [Composio roundup](https://composio.dev/blog/best-ai-software-factories), checked 2026-12 |

### Session managers

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Claude Squad, Conductor, Vibe Kanban, Orca | Several agent sessions side by side in worktrees, with a person steering | Hands-on and exploratory work; several agents | [awesome-software-factories](https://github.com/pungme/awesome-software-factories), checked 2026-12 |

### Claude Code's own features

| Feature | What it does | Source |
|---|---|---|
| Agent view and background sessions | Watch and steer several sessions; background sessions run in their own worktrees | [Agent view](https://code.claude.com/docs/en/agent-view), checked 2026-12 |
| Workflows | Dynamic workflows of up to 16 agents; they pause at usage limits in interactive sessions | [Workflows](https://code.claude.com/docs/en/workflows), checked 2026-12 |
| `/goal` | Keeps an agent working until an evaluator says the goal is met | [Workflows](https://code.claude.com/docs/en/workflows), checked 2026-12 |
| Claude Ship | Code Review, PR Steward and Claude Approvals for pull requests on GitHub | [Claude Ship](https://code.claude.com/docs/en/claude-ship), checked 2026-12 |

## Why not Claude Code's built-ins plus superpowers?

For many projects that is enough, and it is a good place to start. superpowers writes the plan and drives subagents
through it in your session. `/goal` keeps the agent going. Claude Ship reviews and steers the pull request.

Tashfin adds what that set does not do on its own: a queue that works through a plan with dependencies for hours
with nobody watching; a final check that the launcher, not the agent, runs on the exact commit that lands; a guard
against weakened checks; lanes that keep parallel tasks from fighting over ports and compose projects; and a wait
for usage limits that also works in headless `claude -p` runs. If you sit with your agent while it works, you may
not need Tashfin.

## Tashfin and Archon in detail

Both have run on the same repository, so part of this is first-hand. The first-hand part is one Archon workflow we
ran in November 2026 ("set up, then implement and validate up to 4 times, then tear down") against Tashfin on the
same tasks. Archon has changed since then, so the second table lists what its v0.19 documentation says today.

| | Archon (that workflow, 2026-11) | Tashfin |
|---|---|---|
| Flow | implement, then validate, repeated | plan, build, fast checks, tiered review, fix rounds, investigator, then stuck |
| Agent context | each step started a new session in that workflow | one session per task, first line to last review |
| Tests | the full suite each round | fast checks while iterating; related end-to-end specs per task, the full suite per milestone |
| Landing | the branch stayed | pull request, squash onto `main`, or branch only |

| What Archon v0.19 offers | Source |
|---|---|
| Sequential nodes continue the previous session by default; `context: same` and `persist_session` keep it longer; build rounds continue the review instead of starting over | [Workflow language](https://archon.diy/reference/workflow-language/), checked 2026-12 |
| Review through specialist lenses, and a merge queue | [README](https://raw.githubusercontent.com/coleam00/Archon/dev/README.md), checked 2026-12 |
| A merge gate on the review verdict and CI at the head commit; with `ci: none` it runs the full validation itself and merges only when that passed | [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12 |
| `protected_paths`, `depends_on`, and a pause at usage limits with a resume command | [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12 |

Archon is the more general and more mature tool. Tashfin is narrower: a planning team, a guard against weakened
checks, and lanes tuned for Docker Compose-heavy projects on one machine.

## Where others are stronger today

- **Maturity and community.** Most tools above have thousands of users. Tashfin is pre-alpha.
- **Several agents.** Archon, Agent Orchestrator, Orca, Conductor, Warp and Agent HQ run more than one agent CLI.
  Tashfin runs Claude Code only.
- **Intake.** Archon, Copilot, Mastra and Symphony start work from issues, labels or a tracker. Tashfin starts from
  its own plan file.
- **Hosting.** Cloud agents run without your machine. Tashfin runs on one machine that you keep awake.
- **Isolation.** Cloud agents run each task in a VM. By default Tashfin runs the agent on your host with your user's
  permissions. Its container sandbox is experimental in 0.1.0: see [the safety model](safety-model.md) and
  [the sandbox](sandbox.md).
- **Steering.** Web UIs with approvals and chat. Tashfin's dashboard is mostly for watching.

## Using them together

They are not exclusive. A superpowers plan can be the input to Tashfin's queue. Tashfin's checks are plain commands
and can run under another engine (they once ran under Archon). A session manager is still the right tool for
exploratory work beside the queue.
