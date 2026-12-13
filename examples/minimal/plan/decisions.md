# Decisions

Decisions already taken, one per entry, newest last. Builders apply them instead of deciding again.

### D-001: How does /readyz check its dependencies?
Decided: each dependency gets one check with a 1 s timeout; /readyz answers 503 when any of them fails or times out.
Decided by: the owner.

### D-002: What do the health endpoints answer?
Decided: a small JSON body, `{"status": "ok"}` or `{"status": "unavailable"}`, with no details about the
dependencies (they are public routes). Decided by: the owner.
