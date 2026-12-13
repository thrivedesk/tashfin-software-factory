# presets: defaults per stack

A preset supplies default checks, how fast mode picks the packages a change touches, and guard patterns for its
ecosystem. A project's `checks` replace the preset's list; `checks_extra` adds to it. See
[docs/design/configuration.md](../docs/design/configuration.md).

| Preset | Fast-mode selection | Checks | Guard patterns |
|---|---|---|---|
| `node` | workspaces the change touches | install (`npm ci`, when `package-lock.json` exists), then lint, typecheck, unit tests, build (each when its script exists) | `.skip`/`.only`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error` |
| `rust` | crates the change touches and their dependents | fmt, clippy `-D warnings`, nextest (or cargo test), deny | `#[allow]` without a reason, `#[ignore]`, `todo!()`, `unimplemented!()` |
| `python` | the test paths the change touches | ruff check, ruff format, pytest | `pytest.mark.skip`/`xfail`, `# type: ignore`, `# noqa` |
| `none` | no checks: the project lists its own | | |
