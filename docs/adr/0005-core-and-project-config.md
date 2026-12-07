# 5. Split the core from project configuration

- Status: accepted (built in milestone M1)
- Date: 2026-12-07

## Context

In its first project Tashfin's code names that product's packages hundreds of times, assumes its languages and test
tools, and carries its rules inside the agent prompts. None of that can ship.

## Decision

The core holds only mechanism: queue, lanes, port claims, worktrees, CPU and disk rules, the agent session and its
ladder, the final check, landing, usage-limit waits, dashboard, timing, end-to-end selection, the guard engine and a
rule engine. Each project supplies `tashfin.yaml` and a `tashfin/` folder: checks, end-to-end map, guard rules, rule
packs, task file location, prompt fragments, ports, compose file and land mode. Stack presets (Rust, Node/TypeScript,
Python) supply defaults. The first project's configuration becomes an example.

## Consequences

- A test: the core must build a second project with no project code in it (milestone M3).
- Prompts become templates with slots; the core prompts must stay project-neutral.
- See docs/design/configuration.md for the shape.
