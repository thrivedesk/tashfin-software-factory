# The Tashfin plugin for Claude Code

The agents and skills a project gets when it installs Tashfin.

```bash
/plugin marketplace add shamsbd71/tashfin-software-factory
/plugin install tashfin@tashfin
```

| Kind | Name | Job | Status |
|---|---|---|---|
| skill | [`kickoff`](skills/kickoff/SKILL.md) | Interview, research, product and engineering docs, plan, config, two owner checkpoints, start | draft (M0) |
| agent | [`product-owner`](agents/product-owner.md) | What gets built and why: vision, personas, PRD with testable acceptance, release plan; answers product questions during the build | draft (M0) |
| agent | [`cto`](agents/cto.md) | How it gets built: architecture, ADRs, SDLC, `AGENTS.md`, the build plan and `tashfin.yaml`; answers technical questions during the build | draft (M0) |
| agent | `builder` | One session per task: plan, build, fix, answer review | M1 |
| agent | `reviewer` | Read-only review through a lens, the combined checklist, or the synthesizer | M1 |
| agent | `investigator` | Read-only root cause after repeated red rounds | M1 |

The builder, reviewer and investigator prompts are project-neutral templates with slots a project fills from
`tashfin/prompts/` (its rules, stack notes, extra lenses). Review lenses shipped with the core: `combined`, `code`,
`tests`, `errors`, `simplify`, `async`, `performance`, `security`, `ui`, `docs`, `synthesize`.

How the roles work together: [docs/team.md](../docs/team.md). The lifecycle they follow: [docs/sdlc.md](../docs/sdlc.md).
