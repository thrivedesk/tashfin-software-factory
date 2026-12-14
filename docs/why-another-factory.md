# Why another software factory?

A fair question. The name is taken several times over, and the space is busy. This page says what exists, what
Tashfin does differently, where it is weaker, and when you should use something else. The details per tool, with
sources, are in [the comparison](comparison.md).

## What already exists

Checked in December 2026. These tools change often; check them before you rely on this list.

| Kind | Examples | What they are good at |
|---|---|---|
| Planning frameworks | BMAD Method, Spec Kit, Kiro, superpowers, Taskmaster | Agents turn an idea into a PRD, a design and a task list; several also run the whole plan, checking their own work |
| Open-source factories and orchestrators | Archon, Archon Software Factory, BMad Loop, Agent Orchestrator, Gas Town, OpenAI Symphony | Take work items, a tracker or a workflow and run agents on them locally or on a server, up to a merged change |
| Hosted factories | Factory Missions, Mastra Factory, Warp Factories | Plan and build features, with a person approving the plan; Mastra and Warp in the cloud or self-hosted, Factory Missions from your machine by default |
| Agent platforms and cloud agents | OpenHands, Devin, GitHub Copilot cloud agent, OpenAI Codex cloud, Google Jules | An agent with a sandbox takes an issue to a pull request |
| Session managers | Claude Squad, Conductor, Vibe Kanban, Orca | Run several agent sessions side by side in worktrees, with a person steering |
| Claude Code itself | Agent view, workflows, `/goal`, Claude Ship | Several sessions, multi-agent workflows, goal-driven runs and pull request review, inside the tool you already use |

These are good tools, and several of them overlap with Tashfin more than this page used to say. Planning frameworks
write the plan; several factories also triage and plan (Archon Software Factory takes PRDs and epics, Factory
Missions plans milestones before any code). Archon and Beads track dependencies. Archon and BMad Loop wait out usage
limits and resume. Archon has a merge gate on the review verdict and CI at the pull request head, and BMad Loop
re-runs your checks on the caught-up branch before it lands.

## The question Tashfin answers

**How do I get a whole written plan to `main`, unattended, on my own machine, without trusting the agent's word?**

No single choice below is unique to Tashfin. What is less common is having them together, in one open-source tool
that runs locally:

0. **The plan is part of the factory.** A product owner agent and a CTO agent turn your goal into a PRD, an
   architecture and a plan with dependencies and milestones, with your approval at two checkpoints. Then the queue
   builds that plan unattended. Planning frameworks plan in one tool and, when they run the plan, let the agent check
   its own work; most factories start from issues you wrote.
1. **The launcher re-checks the commit that lands, locally.** It merges the latest `main`, re-runs every check
   itself on that exact commit, and needs a review verdict for it. This needs no hosted CI, which suits solo
   developers and repositories without CI minutes. BMad Loop is the closest equivalent we know of: it re-verifies a
   candidate on the latest target, by default when the target moved. Tashfin re-runs every check, without caches,
   for every landing.
2. **A guard against weakened checks.** Protected paths are common elsewhere. Tashfin also rejects skipped tests,
   silenced lints, loosened config and CI edits before they can turn red into green. We have not seen that kind of
   pattern check in the other tools.
3. **One session per task.** Fix rounds keep their context, from the first line to the last review round.
4. **Review is part of the flow, tiered by risk.** One combined reviewer for normal tasks, specialist lenses and a
   synthesizer for risky ones. Archon's review also picks its lenses by risk.
5. **Lanes for Docker Compose-heavy projects on one machine.** Each lane has its own worktree, port block, compose
   project and warm build cache. Disk rules decide whether another lane may start, and each lane's builds get an even
   share of the CPUs. Session managers stop at worktrees and, in Conductor's case, a port range.
6. **Built for unattended hours.** When a usage limit stops the agent, the launcher waits and resumes the same
   session, also in headless `claude -p` runs where Claude Code itself does not wait. Archon, BMad Loop and Conductor
   also wait out usage limits. Timeouts everywhere, and a
   watchdog that restarts a stalled queue while the dashboard runs.
7. **Measured.** Time per phase and per check for every run. Tashfin has built two products this way, with 237
   tasks landed between them, 192 on one of them. Other projects report larger numbers; ours is a modest record.

## Why not Claude Code's built-ins plus superpowers?

For many projects that is enough. superpowers plans and drives subagents in your session, `/goal` keeps the agent
going, and Claude Ship reviews the pull request. Tashfin is for when you want a whole plan with dependencies built
while nobody watches, with the final check run by a program rather than the agent, and with parallel tasks that
need their own ports and compose projects. If you work alongside your agent, start with the built-ins.

## Where Tashfin is weaker

- **Claude Code only.** Many of the tools above run several agent CLIs.
- **Bun is required** to run the CLI.
- **No native Windows.** macOS and Linux; Windows only through WSL.
- **One machine.** No cloud or CI runner mode.
- **No issue intake.** Work comes from the plan file, not from GitHub issues, labels or Slack.
- **No cost cap.** Cost is recorded per run, but nothing stops a task or the queue at a budget.
- **No MCP servers for the agent.** Runs start Claude Code with every MCP server turned off.
- **Presets for Node, Python and Rust only.** Other stacks write their checks in `tashfin.yaml`.
- **The default mode is not a sandbox.** The agent runs on your host with your user's permissions. The container
  sandbox is experimental in 0.1.0. See [the safety model](safety-model.md).
- **Pre-alpha, with no community yet.**

## When to use something else

Use another tool when:

- **you want to design your own workflow shapes** (Archon);
- **you want work to start from issues or a tracker** (Archon Software Factory, Symphony, Copilot, Mastra);
- **you can't let an agent run on your machine** (a cloud agent such as Codex, Copilot or Devin);
- **you want to steer sessions by hand** rather than hand over a plan (a session manager, or Claude Code's agent
  view);
- **you need several agent CLIs today** (other agent CLIs are on Tashfin's roadmap, not in this version);
- **you want only a plan** (BMAD, Spec Kit, Kiro or superpowers).

## Why the name

"Software factory" describes what it does: a plan goes in, landed and reviewed code comes out, with checks at every
station. The term is shared with Factory AI, Mastra Factory, Warp Factories and Archon Software Factory, among
others. Archon Software Factory is the closest to Tashfin in what it does. So we lead with "Tashfin" and use
"software factory" only as a description.

## Could it be a plugin for an existing engine instead?

We considered shipping Tashfin's flow as workflows for an existing engine, with the queue and lanes as a companion.
It would mean less to maintain and inherit that engine's UI and triggers. It would also tie the factory's trust
boundary to another project's design. We chose a standalone core ([ADR 0004](adr/0004-standalone-core.md)) and keep
the door open to running *on* other engines later.
