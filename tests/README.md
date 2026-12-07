# tests: the factory's own tests

```bash
bun install
bunx tsc --noEmit
bun test
```

Every suite runs on temporary git repositories with a fake agent (`fixtures/fake-agent.ts`), so no test calls a real
agent or the network. `TASHFIN_HOME`, `TASHFIN_MACHINE_DIR`, `TASHFIN_AGENT_CMD`, `TASHFIN_RETRY_PAUSE_MS` and
`TASHFIN_QUEUE_TICK_MS` point the code at the test's own state and speed it up.

| Suite | What it proves |
|---|---|
| `config` | Presets, defaults and the schema; bad config refused with the field named |
| `plan` | Plan checks (ids, deps, cycles, milestones), status, next, briefs, milestone allow-lists |
| `init` | Stack detection, the files written, nothing overwritten |
| `gate` | Stages, `when`, `needs`, fast mode, caches, required tools, timeouts, locks |
| `guard` | Protected paths, forbidden patterns, stricter-only config, secrets files |
| `rules` | Rule packs: forbid, require, forbid_file, except |
| `ports` | Atomic port claims under a race |
| `e2e` | Spec selection by change, full runs every N landings |
| `agent` | The agents handed to the CLI, with the project's prompt files |
| `run` | Landing on main, pull requests, a red final check, stuck runs, the plan gate, a moved main |
| `queue` | Ready tasks, lane budget, the watchdog, two tasks landed end to end, pause, refusals |
| `dashboard` | The API, pages, document paths, foreign hosts and agent-written numbers refused |
| `examples` | Every example's config, plan, rule packs and map load |
