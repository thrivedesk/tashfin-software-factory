# 7. The planning team and the lifecycle ship with the factory

- Status: accepted (used on the several complete products built so far)
- Date: 2026-12-07

## Context

A queue is only as good as its plan. On the several complete products Tashfin built, a product owner agent and a CTO
agent wrote the PRD, the architecture, the SDLC docs and the plan before the queue started, and answered questions
between runs, so the owner was asked only about money, legal, credentials and the brand. A factory that ships only the queue leaves
every user to reinvent that.

## Decision

Tashfin ships the planning team (`product-owner`, `cto`), the kickoff that coordinates them with the owner, and the
lifecycle they follow ([docs/sdlc.md](../sdlc.md)): two owner checkpoints before the build (PRD, plan), milestones
as vertical slices closed by journeys, definitions of ready and done, and an ordered list of truth sources. Users
start with one prompt to their agent; they do not write the plan or `tashfin.yaml` by hand.

## Consequences

- The kickoff and the agents' prompts become product surface: they need tests (recorded sessions) and versioning.
- Users can still bring their own plan and config; the kickoff's adopt and add modes cover existing projects.
