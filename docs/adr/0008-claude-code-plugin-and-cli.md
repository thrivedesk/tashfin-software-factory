# 8. Ship as a Claude Code plugin plus a CLI

- Status: accepted (built when the core was extracted, before 0.1.0)
- Date: 2026-12-07

## Context

Tashfin has two halves: agents that talk with the owner and build code (they live inside the agent CLI), and
long-running programs that must not be agents (the queue, the launcher, the checks, the dashboard).

## Decision

- **Plugin** (`plugin/`, installed from this repository's marketplace): the kickoff skill and the agents (product
  owner, CTO, builder, reviewer, investigator). This is where a user starts: one prompt in Claude Code.
- **CLI** (`tashfin`, Bun, `src/`): `init`, `plan`, `run`, `queue`, `gate`, `dashboard`. The plugin's kickoff calls it;
  the queue starts agent sessions through the adapter of [ADR 6](0006-claude-code-first.md).

## Consequences

- Two things to install; the kickoff checks for the CLI and says how to get it.
- Plugin and CLI versions must match; the CLI refuses an older plugin's agents with a clear message.
