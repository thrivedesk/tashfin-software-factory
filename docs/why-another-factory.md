# Why another software factory?

A fair question. The name is taken several times over, and the space is busy. This page says what exists, what
Tashfin does that they don't, and when you should use something else.

## What already exists

As of December 2026 (third-party details come from public listings; check them before relying on them):

| Kind | Examples | What they are good at |
|---|---|---|
| Workflow engines for coding agents | Archon, Mastra Factory | Describe any agent workflow as steps (scripts and prompts), run it in isolated worktrees, trigger it from a CLI, chat or GitHub |
| Autonomous agent platforms | OpenHands, Devin, Factory (Droids) | An agent with a sandbox (shell, browser) that takes an issue to a pull request, hosted or self-hosted |
| Parallel-session managers | Claude Squad, Emdash, Sculptor, Orca, OpenAI Symphony | Run several agent sessions side by side, usually in worktrees, with a person steering |
| Vendor cloud agents | GitHub Copilot coding agent, OpenAI Codex cloud, Google Jules, Claude Code on the web | Assign an issue, get a pull request, in the vendor's cloud |
| CI failure and incident agents | OpenSRE (Tracer Cloud) | Read a failed CI run or an incident, trace the root cause across the stack and tools, and propose or push a fix for review |

These are good tools. Most of them answer one of two questions:

- *How do I describe an agent workflow?* (engines)
- *How do I run agents and steer them?* (platforms, session managers, cloud agents)

## The question Tashfin answers

**How do I get a whole written plan to `main`, unattended, without trusting the agent's word?**

Answering that well takes a set of choices that none of the tools above make together:

0. **The plan is part of the factory.** A product owner agent and a CTO agent turn your goal into a PRD, an
   architecture, an SDLC and a plan, with your approval at two checkpoints. The other tools start from an issue or a
   workflow you already wrote.
1. **The launcher decides green, not the agent.** It merges the latest `main`, re-runs the full checks itself on the
   commit that lands, and needs a review verdict for that exact commit. In most tools the last word belongs to a
   step inside the workflow, which the agent can influence.
2. **A guard against weakened checks.** Skipped tests, silenced lints, loosened config and edits to protected paths
   are rejected before they can turn red into green.
3. **One session per task.** Fix rounds keep their context. Engines that start each step cold pay for a fresh read
   of the repository on every retry.
4. **Review is part of the flow, tiered by risk.** Not an optional extra step.
5. **A backlog, not a message.** Dependencies, milestones, retries and a queue that moves on around a stuck task.
6. **Throughput on one machine.** Lanes with port claims, warm caches, CPU and disk rules, change-based end-to-end
   selection and measured phases, all tuned on real runs.
7. **Built for unattended hours.** Usage-limit waits that resume the same session, timeouts everywhere, a watchdog.

## When to use something else

Use another tool when:

- **you want to design your own workflow shapes** (an engine such as Archon fits better);
- **you need a sandbox** because you can't give an agent your machine (OpenHands or a vendor cloud agent);
- **you want to steer sessions by hand** rather than hand over a plan (a session manager);
- **your problem is red builds or incidents on code that already exists** (a CI failure or incident agent such as
  OpenSRE works after the merge, across your production tools; Tashfin works before it);
- **you need several model vendors today** (Tashfin starts with Claude Code; other agent CLIs are on the roadmap,
  not in the first version);
- **you want chat or GitHub triggers and a web UI for approvals** (Tashfin's dashboard reads more than it steers).

## Why the name

"Software factory" describes what it does: a plan goes in, landed and reviewed code comes out, on a line with quality
checks at every station. We know the term is shared and use the full name, Tashfin Software Factory, so it is not
mistaken for the others. The final name is on the [launch checklist](launch-checklist.md).

## Could it be a plugin for an existing engine instead?

We considered shipping Tashfin's flow as workflows for an existing engine, with the queue and lanes as a companion.
It would mean less to maintain and inherit that engine's UI and triggers. It would also lose the one-session-per-task
property unless the engine can hold a session across steps, and tie the factory's trust boundary to another
project's design. We chose a standalone core ([ADR 0004](adr/0004-standalone-core.md)) and keep the door open to
running *on* other engines later.
