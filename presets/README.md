# presets: defaults per stack

> Empty until milestones M1 (Node/TypeScript, Rust) and M2 (Python).

A preset supplies default checks, cache directories, how fast mode picks the packages a change touches, and guard
patterns for its ecosystem. A project's `checks` replace the preset's list; `checks_extra` adds to it. See
[docs/design/configuration.md](../docs/design/configuration.md).

| Preset | Fast-mode selection | Typical checks | Guard patterns |
|---|---|---|---|
| `node` | workspaces the change touches | lint, typecheck, unit tests, build | `.skip`/`.only`, `eslint-disable`, `@ts-ignore` |
| `rust` | crates the change touches and their dependents | fmt, clippy `-D warnings`, nextest, deny | `#[allow]` without a reason, `#[ignore]`, `todo!()` |
| `python` | packages the change touches | ruff, mypy or pyright, pytest | `pytest.mark.skip`, `# type: ignore`, `# noqa` without a reason |
