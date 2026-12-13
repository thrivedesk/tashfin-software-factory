# 3. The launcher is the trust boundary

- Status: accepted (in use since the first product Tashfin built)
- Date: 2026-12-07

## Context

Agents report success they did not reach, and can make a red check green by weakening it. A check run by the agent,
or a step inside a workflow the agent influences, is not proof.

## Decision

The agent's `ready` is a claim. The launcher, a separate process the agent does not control, decides landing:

1. it merges the latest `main` into the branch;
2. it runs the full checks itself on that commit, end-to-end specs included;
3. it requires an independent review verdict naming that exact commit;
4. under a landing lock, if `main` moved meanwhile, it catches up and checks again.

A built-in guard check rejects edits to protected paths and check-weakening changes, so the checks the launcher runs
are the ones the project wrote.

## Consequences

- What lands is always the tree that passed.
- The launcher's final check adds time (about 11% of a task on the first product Tashfin built); we accept it.
- The guard needs maintained patterns per ecosystem; presets ship them.
