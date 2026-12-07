- The backend is a cargo workspace under `crates/` (packages `ledgerline-<dir>`); the web app is a Vite + React SPA in
  `web/` that the API server serves. Layout: `docs/architecture/repo-layout.md`.
- Errors: `thiserror` in library crates, `anyhow` only in binaries and tests. No `.unwrap()` outside tests.
- Every external service sits behind a trait with a recorded-fixture implementation; tests never call a live service.
- Tenant data is read only through `crates/db` (row-level security); raw SQL lives only there.
- Run your own stack with `docker compose -p $COMPOSE_PROJECT_NAME -f infra/compose.yaml up -d --wait` on your ports.
