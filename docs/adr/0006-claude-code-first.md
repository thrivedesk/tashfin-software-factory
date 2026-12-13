# 6. Claude Code first, other agent CLIs later

- Status: accepted (0.1.0 supports Claude Code only)
- Date: 2026-12-07

## Context

The factory relies on an agent CLI that can run non-interactively, resume a session by id, spawn read-only
sub-agents, report usage-limit resets and run with prompts turned off inside a confined working directory. Claude
Code does all of these today and is what every product Tashfin has built so far was built with.

## Decision

The first releases support Claude Code only. Agent calls go through one adapter interface (start, resume, spawn
reviewer, read usage limits) so another CLI can be added later without touching the queue or the launcher.

## Consequences

- Users who need another model vendor today should use another tool (see docs/comparison.md).
- Users check the vendor's terms for automated and commercial use; the docs point to them
  ([costs and usage limits](../costs-and-usage-limits.md#your-account-and-anthropics-terms)).
