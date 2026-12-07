# The Tashfin plugin for Claude Code

The agents and skills a project gets when it installs Tashfin.

```bash
/plugin marketplace add shamsbd71/tashfin-software-factory
/plugin install tashfin@tashfin
```

| Kind | Name | Job | Status |
|---|---|---|---|
| skill | [`kickoff`](skills/kickoff/SKILL.md) | Interview, research, product and engineering docs, plan, config, two owner checkpoints, start | M1 |
| skill | [`operate`](skills/operate/SKILL.md) | Build from a plan that already exists (a superpowers plan, a spec, an issue list): convert it to tasks, check, start, wait in the background, report "Completed" or what needs the owner | M2 |
| agent | [`product-owner`](agents/product-owner.md) | What gets built and why: vision, personas, PRD with testable acceptance, release plan; answers product questions during the build | M1 |
| agent | [`cto`](agents/cto.md) | How it gets built: architecture, ADRs, SDLC, `AGENTS.md`, the build plan and `tashfin.yaml`; answers technical questions during the build | M1 |
| agent | [`tashfin`](agents/tashfin.md) | The builder: one session per task: ground, plan, build, gate, review, fix, investigate, declare | M1 |
| agent | [`tashfin-reviewer`](agents/tashfin-reviewer.md) | Read-only review through a lens, the combined checklist, the synthesizer or a continuation round | M1 |
| agent | [`tashfin-investigator`](agents/tashfin-investigator.md) | Read-only root cause after repeated red rounds | M1 |

`tashfin run` hands the builder, reviewer and investigator to the agent CLI itself, from this folder, with the
project's own instructions appended: `tashfin/prompts/tashfin.md` (builder), `tashfin/prompts/tashfin-reviewer.md` and
one file per extra lens in `tashfin/prompts/lenses/` (reviewer), `tashfin/prompts/tashfin-investigator.md`. Lenses
shipped with the core: `combined`, `code`, `seams`, `simplify`, `tests`, `errors`, `async`, `perf`, `security`,
`secrets`, `ui`, `docs`, `synthesize`, `continuation`.

How the roles work together: [docs/team.md](../docs/team.md). The lifecycle they follow: [docs/sdlc.md](../docs/sdlc.md).
