# prompts: agent prompt templates

> Empty until milestone M1.

The core prompts, project-neutral, each with slots a project fills from `tashfin/prompts/`:

| Prompt | Role | Slots |
|---|---|---|
| `builder.md` | One session per task: plan, build, fix, answer review | project rules, stack notes, check commands, decisions policy |
| `reviewer.md` | Read-only review through one lens, the combined checklist, or the synthesizer | extra lenses, project rules |
| `investigator.md` | Read-only root cause after repeated red rounds | stack notes |

Lenses shipped with the core: `combined`, `code`, `tests`, `errors`, `simplify`, `async`, `performance`, `security`,
`ui`, `docs`, `synthesize`. Projects add their own (for example tenancy or API compatibility).
