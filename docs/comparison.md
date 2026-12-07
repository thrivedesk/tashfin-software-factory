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

## Tashfin and CI failure agents (OpenSRE)

[OpenSRE](https://github.com/Tracer-Cloud/opensre) (Tracer Cloud, Apache-2.0, public alpha in late 2026) is an
agent for when CI goes red: it reads a failed run, separates flaky infrastructure from real regressions, traces the
root cause (also across production tools such as Kubernetes, cloud logs and error trackers, by its own account),
masks personal data before sending context to a model, and can push a fix to the branch for a person to review. It
runs interactively or headless inside CI, with your own models.

| | OpenSRE | Tashfin |
|---|---|---|
| Starts from | a failed CI run or an incident | a goal, then a plan |
| When | after code is pushed or merged | before anything reaches `main` |
| Job | diagnose and repair what broke | plan, build, check, review and land new work |
| Root cause | its main job, across the stack | the read-only investigator, inside a task's fix ladder |
| Writes code | optionally, a fix pushed for review | yes, on the task's own branch; the launcher lands it |
| Models | your own, several vendors | Claude Code first |

They fit together: Tashfin keeps red commits off `main`; a CI failure agent handles what breaks anyway, such as
flaky infrastructure or production-only failures. Two ideas from it are worth taking (see the roadmap's "Later"):
flaky-versus-real classification for the launcher's end-to-end reruns, and masking personal data before context
leaves the machine.

## Where others are stronger today

- **General and mature.** Engines and platforms work on any repository and workflow shape, install in minutes and
  have communities and integrations. Tashfin is pre-alpha.
- **Sandboxing.** Platforms and cloud agents run agents in containers or remote machines. Tashfin runs on your host
  (see [the safety model](safety-model.md)).
- **Multiple models.** Several tools let you pick the model vendor per step. Tashfin starts with Claude Code.
- **Steering UI.** Web UIs with approvals and chat triggers. Tashfin's dashboard is mostly for watching.
- **Production reach.** Incident and CI agents connect to clusters, cloud logs and error trackers. Tashfin works on
  the repository and its test stack only.

## Using them together

Tashfin's checks can run under another engine (its first project ran the same checks under Archon), and a session
manager is still the right tool for exploratory work beside the queue. They are not exclusive.
