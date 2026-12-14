# The Tashfin plugin for Claude Code

The agents and skills a project gets when it installs Tashfin.

```bash
/plugin marketplace add thrivedesk/tashfin-software-factory
/plugin install tashfin@thrivedesk
```

| Kind | Name | Job |
|---|---|---|
| skill | [`kickoff`](skills/kickoff/SKILL.md) | Interview, research, product and engineering docs, plan, config, two owner checkpoints, start |
| skill | [`operate`](skills/operate/SKILL.md) | Build from a plan that already exists (a superpowers plan, a spec, an issue list): convert it to tasks, check, start, wait in the background, report "Completed" or what needs the owner |
| agent | [`product-owner`](agents/product-owner.md) | What gets built and why: vision, personas, PRD with testable acceptance, release plan; answers product questions you ask it between runs |
| agent | [`cto`](agents/cto.md) | How it gets built: architecture, ADRs, SDLC, `AGENTS.md`, the build plan and `tashfin.yaml`; answers technical questions you ask it between runs |
| agent | [`tashfin`](agents/tashfin.md) | The builder: one session per task: ground, plan, build, gate, review, fix, investigate, declare |
| agent | [`tashfin-reviewer`](agents/tashfin-reviewer.md) | Read-only review through a lens, the combined checklist, the synthesizer or a continuation round |
| agent | [`tashfin-investigator`](agents/tashfin-investigator.md) | Read-only root cause after repeated red rounds |

Installed as a plugin, the agents are namespaced: `tashfin:product-owner`, `tashfin:cto`. During a run the builder
does not call the planning agents; it decides by what they wrote.

`tashfin run` hands the builder, reviewer and investigator to the agent CLI itself, from this folder, with the
project's own instructions appended: `tashfin/prompts/tashfin.md` (builder), `tashfin/prompts/tashfin-reviewer.md` and
one file per extra lens in `tashfin/prompts/lenses/` (reviewer), `tashfin/prompts/tashfin-investigator.md`. Lenses
shipped with the core: `combined`, `code`, `seams`, `simplify`, `tests`, `errors`, `async`, `perf`, `security`,
`secrets`, `ui`, `docs`, `synthesize`, `continuation`.

How the roles work together: [docs/team.md](../docs/team.md). The lifecycle they follow: [docs/sdlc.md](../docs/sdlc.md).
