# Comparison

How Tashfin compares with tools people reach for when they want agents to build software. Details about other
projects come from their public documentation and third-party listings as of December 2026; they change fast, so
check them yourself. Corrections are welcome.

## At a glance

| | Workflow engine (e.g. Archon) | Agent platform (e.g. OpenHands) | Session manager (e.g. Claude Squad) | Vendor cloud agent | **Tashfin** |
|---|---|---|---|---|---|
| Main unit | a workflow run | an issue | a session | an issue | **a plan of tasks** |
| Who writes the plan | you | you (issues) | you | you (issues) | **product owner and CTO agents, approved by you** |
| Who decides "green" | a step in the workflow | the agent / CI | the person | the agent / CI | **the launcher, on the commit that lands** |
| Guard against weakened checks | if you write one | no | no | no | **built in** |
| Review | optional steps | optional | the person | the person | **built in, tiered by risk** |
| Agent context across fixes | cold start per step | one agent | one session | one agent | **one session per task** |
| Backlog with dependencies | no | no | no | no | **yes** |
| Parallel work | parallel runs | parallel agents | parallel sessions | parallel tasks | **lanes with port claims, warm caches, CPU and disk rules** |
| Usage limits | run fails | varies | person handles | vendor handles | **waits and resumes the same session** |
| Where it runs | your machine or server | sandbox, hosted or self-hosted | your machine | vendor cloud | **your machine** |
| Sandbox | worktree | container | worktree | vendor sandbox | worktree; container sandbox planned |
| Models | pluggable | many | many CLIs | the vendor's | Claude Code first |
| UI | web UI, chat triggers | web UI | terminal UI | web | dashboard (read-mostly) |

## Tashfin and Archon in detail

Both have run on the same repository, so this comparison is first-hand. Archon is a general engine: you describe
steps as a YAML graph and it runs them in worktrees. The comparison below is Archon running a build workflow of
"set up → implement ↔ validate (up to 4 times) → tear down" against Tashfin on the same tasks.

| | Archon (that workflow) | Tashfin |
|---|---|---|
| Kind | general engine: any workflow, any repo | purpose-built pipeline: plan to landed code |
| Agent context | each step starts the agent cold | one session per task, first line to last review |
| Flow | implement ↔ validate | plan → build → fast checks → review (tiered) → fix ladder → investigator → stuck |
| Review | none in that workflow (the engine can add steps) | built in |
| Trust | the check step's verdict | launcher re-checks the caught-up commit and needs a verdict for it |
| Backlog | one run per message | plan with dependencies and milestones; queue, retries |
| Tests | full suite each iteration | fast checks while iterating; related end-to-end specs per task, full suite per milestone |
| Guarding | whatever the workflow checks | protected paths, no weakened checks, dependency rules |
| Usage limits | run fails | waits and resumes |
| Landing | branch stays | pull request, squash to `main`, or branch |
| Strengths of the other | documented, installable, any workflow shape, web UI, chat and GitHub triggers, community | |

## Where others are stronger today

- **General and mature.** Engines and platforms work on any repository and workflow shape, install in minutes and
  have communities and integrations. Tashfin is pre-alpha.
- **Sandboxing.** Platforms and cloud agents run agents in containers or remote machines. Tashfin runs on your host
  (see [the safety model](safety-model.md)).
- **Multiple models.** Several tools let you pick the model vendor per step. Tashfin starts with Claude Code.
- **Steering UI.** Web UIs with approvals and chat triggers. Tashfin's dashboard is mostly for watching.

## Using them together

Tashfin's checks can run under another engine (its first project ran the same checks under Archon), and a session
manager is still the right tool for exploratory work beside the queue. They are not exclusive.
