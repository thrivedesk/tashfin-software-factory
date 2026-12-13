# 5. Split the core from project configuration

- Status: accepted (built when the core was extracted, before 0.1.0)
- Date: 2026-12-07

## Context

Before the split, Tashfin's code names that product's packages hundreds of times, assumes its languages and test
tools, and carries its rules inside the agent prompts. None of that can ship.

## Decision

The core holds only mechanism: queue, lanes, port claims, worktrees, disk rules, the agent session and its
ladder, the final check, landing, usage-limit waits, dashboard, timing, end-to-end selection, the guard engine and a
rule engine. Each project supplies `tashfin.yaml` and a `tashfin/` folder: checks, end-to-end map, guard rules, rule
packs, task file location, prompt fragments, ports, compose file and land mode. Stack presets (Rust, Node/TypeScript,
Python) supply defaults. That product's configuration becomes an example.

## Consequences

- A test: the core must build a second project with no project code in it. (Note, 2026-12-09: that separate proof
  was set aside; the products already built on the core, each from its own config, serve as the proof. See
  [ROADMAP.md](../../ROADMAP.md).)
- Prompts become templates with slots; the core prompts must stay project-neutral.
- See docs/design/configuration.md for the shape.
