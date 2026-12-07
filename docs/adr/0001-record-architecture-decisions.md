# 1. Record architecture decisions

- Status: accepted
- Date: 2026-12-07

## Context

Tashfin grew inside one product, where its design decisions lived in that product's decision log. Moving it to its
own repository loses that history unless we write the decisions that still hold down again, here.

## Decision

We keep architecture decision records in `docs/adr/`, one numbered Markdown file per decision, in the format of this
file: context, decision, consequences. A record is never edited to change its meaning; a later record supersedes it
and both say so.

## Consequences

- Contributors can see why the factory works the way it does before proposing a change.
- A pull request that changes a recorded decision must add a record.
