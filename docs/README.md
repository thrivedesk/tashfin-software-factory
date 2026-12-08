# Documentation

## Start

- [Quick start](quick-start.md): install, check your machine, land a first task in about ten minutes.
- [Tutorial: build textkit](tutorial.md): a small plan from the first task to "Completed", step by step.
- [Getting started: one prompt](getting-started.md): the kickoff prompts and what happens after them.
- [Walkthrough: from a plan to "Completed"](walkthrough.md): you have a plan; Claude builds it with Tashfin while you
  watch the dashboard.

## Use it

- [Writing good tasks](writing-tasks.md): tasks an agent can finish the first time, with good and bad examples.
- [Configuring checks](configuring-checks.md): presets, your own checks, full and quick runs, the guard, lane ports.
- [Reading the dashboard](dashboard.md#reading-it): what each state means and when to act.
- [Costs and usage limits](costs-and-usage-limits.md): what a task costs, what drives it, how limits are waited out.
- [Troubleshooting](troubleshooting.md): what you see, why, and the command that fixes it.

## For agents

- [Reference for agents](agents/README.md): every command, output, exit code and file, and what to do on each outcome.
  Index for tools that read `llms.txt`: [`/llms.txt`](../llms.txt).

## Understand it

- [The problem and the solution](problem-and-solution.md): what goes wrong running agents on a whole project, and
  Tashfin's answer to each.
- [Benefits](benefits.md): what you get, and who it matters to.
- [Why another software factory?](why-another-factory.md): the crowded space, what is different, when to use
  something else.
- [How it works](how-it-works.md): one task from the plan to `main`.
- [The team](team.md): the owner, the product owner and CTO agents, the builder, reviewers and investigator.
- [The lifecycle (SDLC)](sdlc.md): from idea to release, with checkpoints and definitions of ready and done.
- [The dashboard](dashboard.md): the live view and the reports, panel by panel.
- [Comparison](comparison.md): Tashfin next to workflow engines, agent platforms, session managers and cloud agents.
- [Safety model](safety-model.md): what the agent can do on your machine and how the factory contains it.
- [The sandbox](sandbox.md): run each agent session and the final check in a container.
- [Glossary](glossary.md).

## Design

- [Project configuration](design/configuration.md): `tashfin.yaml` and the `tashfin/` folder.
- [The plan and writing good tasks](design/task-format.md).

## Decisions

- [Architecture decision records](adr/).

## Release

- [Licensing](licensing.md): MIT, and what it means.
- [Launch checklist](launch-checklist.md): what must be true before the repository goes public.
