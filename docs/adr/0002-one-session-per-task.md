# 2. One agent session per task

- Status: accepted (in use since the first product Tashfin built)
- Date: 2026-12-07

## Context

Workflow engines usually start each step as a fresh agent. That keeps steps independent, but every retry re-reads
the repository and re-learns the task. On the first product Tashfin built, most fix rounds were small; paying a cold start for each
made them the slowest part of a task.

## Decision

The builder runs as one agent session from plan to the last review round. Fix rounds, conflict resolution after a
merge from `main`, and usage-limit resumes continue that same session. Reviewers and the investigator still run in
fresh context, because their independence is the point.

## Consequences

- A fix round costs minutes, not a start-up.
- The session's context grows; the flow keeps the plan short, grounding narrow and round counts bounded.
- The factory depends on an agent CLI that can resume a session by id. Supporting other CLIs (ADR 6) needs that.
