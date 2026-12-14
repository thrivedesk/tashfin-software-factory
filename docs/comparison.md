# Comparison

How Tashfin compares with other tools people use to have agents build software. Facts about other projects come
from their own documentation, changelogs, repositories and source, checked on 2026-12-14; each row links its source.
These tools change every week, so check them yourself before you rely on a row. Corrections are welcome: open an
issue or a pull request.

## At a glance

Categories, not single products. The tables further down name each product and link its source.

| | Planning frameworks (BMAD, Spec Kit, Kiro, superpowers, Taskmaster) | Open-source factories (Archon, Archon Software Factory, BMad Loop, Agent Orchestrator, Gas Town, Symphony) | Hosted factories and cloud agents (Factory Missions, Mastra Factory, Warp, Copilot, Codex, Devin) | Session managers (Claude Squad, Conductor, Vibe Kanban, Orca) | **Tashfin** |
|---|---|---|---|---|---|
| Starts from | your idea or your own PRD; agents write a spec and tasks | issues, a tracker, a workflow, a request to a coordinator agent, or a BMAD plan (BMad Loop); Archon Software Factory also takes PRDs and epics | issues or tickets; Factory Missions starts from a planning chat; Mastra and Warp plan first | a task you type; Orca and Conductor can also start from issues or a schedule | **your goal; product owner and CTO agents write the PRD and the plan, and you approve twice** |
| Runs the plan unattended | some do: superpowers runs a whole plan in your session, Kiro runs all tasks, Taskmaster has a loop; the agent checks its own work | yes up to a pull request; Archon, Gas Town and BMad Loop also merge without a person (Archon Software Factory when you switch it on) | yes, task by task; Missions hands control back when it is blocked; some ask you to approve a plan | mostly a person steers; Orca runs scheduled automations, Claude Squad has an auto-accept mode | **yes, one queue on one machine** |
| Tasks with dependencies | Taskmaster and Kiro (a graph); Spec Kit and BMAD (phases, prerequisites) | Beads, Archon item links, Symphony tracker blockers, BMad Loop prerequisites; Archon Software Factory finds them itself | Missions orders features in milestones | Orca's experimental orchestration | **yes, with milestones and `tashfin plan check`, which refuses a missing or later dependency** |
| Who decides "green" | mostly the agent and you | Archon: the review verdict and CI at the pull request head (with `ci: none`, an agent's recorded validation). BMad Loop: plain code re-runs your verify commands on a candidate composed onto the latest target, by default when the target moved. Archon Software Factory: a script tests the merged result with one command | required CI and branch rules; usually a person merges; Copilot and Devin can drive a pull request to GitHub auto-merge | the person | **a program merges the latest `main` and re-runs every configured check, without caches, on that commit, for every landing; no hosted CI needed** |
| Protected paths | Kiro asks before writing its own config files | Archon `protected_paths` (needs an approval); Archon Software Factory (a policy an agent judges) | branch rules; Codex permission profiles deny paths; Factory Droid Shield blocks secrets | Claude Code deny rules if you set them | **yes, enforced by the guard; secrets-looking files are refused** |
| Detects a weakened check (skipped test, silenced lint, loosened config, edited CI) | no | no; prompt rules only ("never weaken a test") | no; Copilot holds workflow runs on its pull requests until a person approves them | no | **yes, the guard** |
| Review | superpowers per-task and final review; BMad Loop fresh-context review; Spec Kit `/converge` | Archon picks review lenses by risk and merges them into one verdict; merge queues (Archon, Gas Town) | Copilot reviews its own change; Devin Review; Codex review | the person; some add agent comments | **built in, tiered by risk** |
| Usage limits | you handle them | Archon waits for the reset and resumes by itself (on by default); BMad Loop holds the session through the reset; Gas Town rotates accounts | the vendor's quota or your own keys | Conductor resumes after the reset; Claude Code interactive sessions do too | **waits and resumes the same session, also in headless `claude -p` runs** |
| Where it runs | your IDE or terminal; Kiro also in the cloud | your machine or server; Agent Orchestrator also in the cloud | the vendor's cloud (Mastra and Warp can self-host; Devin offers VPC deployments); Factory Missions runs on your machine by default | your machine (Conductor: macOS only); Orca also on remote hosts | **your machine (macOS, Linux; Windows through WSL only)** |
| Isolation | none, worktrees, or a sandbox (Kiro web, Taskmaster `--sandbox`) | worktrees or a workspace per issue; Archon containers for folder projects | a VM or sandbox per task (Factory Missions: none, workers share your machine) | worktrees; Conductor gives each workspace a range of ten ports | **lanes: worktree, port block, compose project, warm cache and CPU share each; optional container sandbox (experimental)** |
| Agent CLIs | several; Kiro runs only its own agent | several; Symphony runs Codex only | the vendor's; Copilot Agent HQ and Warp run several | several | **Claude Code only** |

## By tool

Each row says what the tool is, what it does better than Tashfin, and where the facts come from.

### Planning frameworks

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| BMAD Method | Agent roles (analyst, PM, architect, product owner, developer) that write a PRD, an architecture and tickets inside your IDE | Works in many IDEs and agents; a large community (about 57k stars) | [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD), [agents](https://docs.bmad-method.org/agents/agents), checked 2026-12-14 |
| Spec Kit | GitHub's spec-driven toolkit: specify, plan, tasks, implement | Works with many agents; a widely used spec format | [spec-kit](https://github.com/github/spec-kit), checked 2026-12-14 |
| Kiro (AWS) | A spec-driven IDE, CLI and web app (requirements, design, tasks) that can run all tasks, also as an autonomous cloud agent | A polished flow from spec to task; cloud sandboxes | [kiro.dev docs](https://kiro.dev/docs/specs), [autonomous mode](https://kiro.dev/docs/web/autonomous-mode), checked 2026-12-14 |
| superpowers | Skills for about 15 agent CLIs: brainstorm, write a plan, then subagent-driven development that runs the whole plan with a per-task and a final review | The largest community here (about 337k stars); runs inside your own session | [superpowers](https://github.com/obra/superpowers), checked 2026-12-14 |
| Taskmaster | Task lists with dependencies for coding agents, plus a loop that implements them one by one with Claude Code | Works in many editors through MCP | [claude-task-master](https://github.com/eyaltoledano/claude-task-master), [loop](https://tryhamster.com/docs/taskmaster/automation/loop), checked 2026-12-14 |

Several of these now run a whole plan. The difference with Tashfin is who checks the work: in these tools the agent
runs and reports its own checks. Tashfin's operate skill can turn a superpowers plan, a spec or an issue list into
its own task file and run it.

### Open-source factories and orchestrators

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Archon | A YAML workflow engine for coding agents (Claude Code, Codex, Pi): a worktree per run, queues, review lenses picked by risk, a merge gate, and an automatic resume after usage limits | Any workflow shape; several agents; web console, Slack and GitHub triggers; a larger community (about 24k stars) | [README](https://raw.githubusercontent.com/coleam00/Archon/dev/README.md), [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12-14 |
| Archon Software Factory | A pack on Archon: work items in, merged changes out. It takes issues, PRDs, epics or work orders, triages and plans them, finds dependencies, and asks before every merge unless you turn on its land policy | Local, MIT, on Claude Code, Codex or Pi; also takes issues as input | [archon-software-factory](https://github.com/dynamous-community/archon-software-factory), checked 2026-12-14 |
| BMad Loop | An official BMAD module: plain Python runs BMAD stories unattended, one fresh agent session each, reviews them in a separate session, runs your verify commands, waits out usage limits, and fast-forwards the target to a re-verified candidate | The closest tool to Tashfin; several agent CLIs; parallel worktrees. Early beta | [bmad-loop](https://github.com/bmad-code-org/bmad-loop), [FEATURES](https://github.com/bmad-code-org/bmad-loop/blob/main/docs/FEATURES.md), checked 2026-12-14 |
| Agent Orchestrator | Plans, runs and supervises fleets of agents from a request to a pull request; desktop, cloud and mobile apps | Many agents; Mac, Windows and Linux; a board that tracks CI and review | [agent-orchestrator](https://github.com/OrchestratorInc/agent-orchestrator), checked 2026-12-14 |
| Gas Town with Beads | A "Mayor" agent, a Refinery merge queue, a watchdog for stuck agents, and dependency-aware issues | An issue tracker with dependencies that agents share; several agent CLIs | [gastown](https://github.com/gastownhall/gastown), [beads](https://github.com/gastownhall/beads), checked 2026-12-14 |
| OpenAI Symphony | A tracker-driven orchestrator: a spec plus an Elixir reference in which Linear, GitHub Issues, Jira, Asana or GitLab drive Codex runs, a workspace per issue. An engineering preview | Intake from a tracker; an agent-neutral spec | [symphony](https://github.com/openai/symphony), checked 2026-12-14 |

### Hosted factories and cloud agents

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Factory Missions | A planning chat that orders features in milestones, writes a validation contract, then runs workers one after another, with validation at each milestone. Runs from the CLI or the Factory app | Planning and running in one product | [Missions docs](https://docs.factory.com/missions/overview), checked 2026-12-14 |
| Mastra Factory | An issue-to-pull-request factory: the agent drafts a plan, a person approves it; intake from GitHub, GitLab, Linear, Jira and Slack | Hosted or self-hosted; a sandbox per session; app previews | [What is Factory](https://factory.mastra.ai/what-is-factory), checked 2026-12-14 |
| Warp Factories | Cloud factory infrastructure (triage, planning, implementation, review) that runs Claude Code, Codex and Warp agents | Cloud fleets; several agents | [Warp docs](https://docs.warp.dev/factories/), checked 2026-12-14 |
| GitHub Copilot cloud agent, Agent HQ | Issue to pull request in a GitHub cloud sandbox or in Actions; Agent HQ adds Claude and Codex; Agent Merge keeps fixing CI until auto-merge | Lives where your issues and CI already are | [GitHub docs](https://docs.github.com/en/copilot/concepts/agents/coding-agent/about-coding-agent), [Agent HQ](https://github.blog/news-insights/product-news/pick-your-agent-use-claude-and-codex-on-agent-hq/), checked 2026-12-14 |
| OpenAI Codex | An open-source agent CLI plus cloud tasks, a workspace per task | A cloud sandbox; path rules in permission profiles | [Codex](https://github.com/openai/codex), checked 2026-12-14 |
| Devin | An autonomous engineer in cloud VMs, with Devin Review; VPC and dedicated deployments; a local CLI | Fully managed; enterprise deployments | [Devin docs](https://docs.devin.ai/get-started/devin-intro), [Devin Review](https://docs.devin.ai/work-with-devin/devin-review), checked 2026-12-14 |

### Session managers

| Tool | What it is | Better than Tashfin at | Source |
|---|---|---|---|
| Claude Squad | Several agent sessions side by side in tmux and worktrees | Simple, terminal-based; several agents | [claude-squad](https://github.com/smtg-ai/claude-squad), checked 2026-12-14 |
| Conductor | A macOS app for agents in worktrees, with a port range per workspace, checks, routines and a resume after usage limits | A polished app for hands-on work | [conductor.build](https://conductor.build/docs), checked 2026-12-14 |
| Vibe Kanban | A kanban board that starts agent workspaces from issues. Its company shut down in April 2026; community-maintained since | Planning on a board; several agents | [vibe-kanban](https://github.com/BloopAI/vibe-kanban), checked 2026-12-14 |
| Orca | A fleet of agents on desktop, mobile and remote hosts, with bots, schedules and an experimental task orchestration | A very large community (about 181k stars); several agents | [orca](https://github.com/stablyai/orca), checked 2026-12-14 |

### Claude Code's own features

| Feature | What it does | Source |
|---|---|---|
| Agent view and background sessions | Watch and steer several sessions; background sessions run in their own worktrees | [Agent view](https://code.claude.com/docs/en/agent-view), checked 2026-12-14 |
| Workflows | Dynamic workflows of many agents (16 at a time by default); they pause at usage limits in interactive sessions | [Workflows](https://code.claude.com/docs/en/workflows), checked 2026-12-14 |
| Waiting for a usage limit | Interactive sessions wait and continue after the reset; `-p` and background runs do not | [Interactive mode](https://code.claude.com/docs/en/interactive-mode), checked 2026-12-14 |
| `/goal` | Keeps an agent working until a model checks that the condition holds | [Goal](https://code.claude.com/docs/en/goal), checked 2026-12-14 |
| Claude Ship | Code Review, PR Steward and Claude Approvals for pull requests on GitHub | [Claude Ship](https://code.claude.com/docs/en/claude-ship), checked 2026-12-14 |

## What only Tashfin does, as far as we found

Across the tools above, these we did not find anywhere else:

- **The guard against weakened checks.** Skipped or focused tests, silenced lints and type checks, removed lines in
  lint or test config, and CI edits fail the change before the checks run. Others have prompt rules at most.
- **Lanes for Docker Compose-heavy projects on one machine.** A Compose project, a warm build cache, a CPU share and
  disk rules per lane, beside the port block and worktree. Conductor gives a port range; cloud agents isolate more
  strongly in a VM, but not on your machine.
- **Every check, every landing, without caches.** BMad Loop also re-verifies a candidate on the latest target before
  it lands, by default when the target moved. Tashfin always re-runs every configured check from scratch.
- **`tashfin plan check`,** which refuses a dependency that is missing or comes later in the plan.
- **An investigator before stuck.** After the fix rounds, an investigator agent looks for the root cause before the
  task stops with the reason.
- **Planning and building in one tool.** BMAD has planning agents and BMad Loop builds their plan; Tashfin does both
  in one tool, with two approvals.

Not unique, though Tashfin has them: running a plan unattended, waiting out usage limits, review tiered by risk
(Archon), a watchdog (Gas Town, BMad Loop), one session through the fix rounds (Devin, Warp, partly superpowers),
protected paths, a dashboard, and landing without hosted CI.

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
| Sequential nodes continue the previous session by default; `context: same` and `persist_session` keep it longer. Its own delivery workflow starts a fresh agent each round | [Workflow language](https://archon.diy/reference/workflow-language/), checked 2026-12-14 |
| Review lenses picked by the change's risk and merged into one verdict, and a merge queue | [README](https://raw.githubusercontent.com/coleam00/Archon/dev/README.md), checked 2026-12-14 |
| A merge gate on the review verdict and CI at the pull request head; with `ci: none` an agent runs the validation and the gate trusts its recorded pass | [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12-14 |
| `protected_paths` that need a maintainer's approval, item `depends_on` links, and a run that waits for a usage-limit reset and resumes by itself (`autoResumeOnQuotaReset`, on by default) | [CHANGELOG](https://github.com/coleam00/Archon/blob/dev/CHANGELOG.md), checked 2026-12-14 |

Archon is the more general and more mature tool. Tashfin is narrower: a planning team, a guard against weakened
checks, and lanes tuned for Docker Compose-heavy projects on one machine.

## Where others are stronger today

- **Maturity and community.** Most tools above have thousands of users. Tashfin is pre-alpha.
- **Several agents.** Archon, BMad Loop, Agent Orchestrator, Gas Town, Orca, Conductor, Warp and Agent HQ run more
  than one agent CLI. Tashfin runs Claude Code only.
- **Intake.** Archon, Copilot, Mastra, Warp, Symphony and Orca start work from issues, labels or a tracker. Tashfin
  starts from its own plan file.
- **Hosting.** Cloud agents run without your machine. Tashfin runs on one machine that you keep awake.
- **Isolation.** Cloud agents run each task in a VM. By default Tashfin runs the agent on your host with your user's
  permissions. Its container sandbox is experimental in 0.1.0: see [the safety model](safety-model.md) and
  [the sandbox](sandbox.md).
- **Steering.** Web UIs and apps with approvals and chat. Tashfin's dashboard is mostly for watching.

## Using them together

They are not exclusive. A superpowers plan can be the input to Tashfin's queue. Tashfin's checks are plain commands
and can run under another engine (they once ran under Archon). A session manager is still the right tool for
exploratory work beside the queue.
