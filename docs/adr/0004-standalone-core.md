# 4. A standalone core, not a plugin for an existing engine

- Status: accepted
- Date: 2026-12-07

## Context

Three ways to take Tashfin beyond the first product it built were considered:

- **A. Standalone:** extract the core into its own tool.
- **B. On top of an existing workflow engine:** ship the flow as that engine's workflows, with the queue and lanes as
  a companion.
- **C. Keep it internal** and publish write-ups instead.

B is less to maintain and inherits a UI and triggers. It loses the one-session-per-task property unless the engine
can hold a session across steps, and ties the trust boundary to another project's design. C helps nobody else.

## Decision

Build a standalone core (A). Keep checks runnable by other engines, so a project can still run Tashfin's checks under
another engine.

## Consequences

- We own installation, docs and platform support.
- The differentiators (ADR 2, ADR 3, the queue and lanes) stay intact.
- Running *on* another engine can be revisited once the core is stable.
