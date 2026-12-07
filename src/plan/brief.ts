/**
 * The task brief the builder agent starts from: the plan's own words (problem, outcome, invariants, acceptance), the
 * project's rules file and decisions file, the lane it builds in, and the checks it must pass. Everything specific to
 * a project comes from the plan and tashfin.yaml, so the same brief works for any stack.
 */
import type { Config } from '../config/types.ts';
import type { Plan, Task } from './plan.ts';

const list = (xs: string[] | undefined, empty = '- none') => (xs?.length ? xs.map((x) => `- ${x}`).join('\n') : empty);

export function checkLines(cfg: Config): string {
  const lines = cfg.checks
    .sort((a, b) => a.stage - b.stage)
    .map((c) => `  - \`${c.name}\`: \`${c.run}\`${c.when?.length ? ` (once ${c.when.join(', ')} exist${c.when.length > 1 ? '' : 's'})` : ''}`);
  if (cfg.e2e) lines.push(`  - \`e2e\`: \`${cfg.e2e.run.replace('{specs}', '<the specs related to the change>')}\``);
  return ['  - `guard`: protected paths, forbidden patterns, merge conflicts', ...lines].join('\n');
}

export function brief(t: Task, plan: Plan, cfg: Config): string {
  const idx = plan.tasks.findIndex((x) => x.id === t.id);
  const later = plan.tasks.slice(idx + 1, idx + 4).map((x) => x.id).join(', ') || 'none';
  const ms = plan.milestones.find((m) => m.id === t.milestone);
  const env = Object.keys(cfg.lanes.env);
  return `## ${t.id}: ${t.title}

${ms ? `Milestone **${ms.id}** (${ms.title})${ms.closer === t.id ? ', and this task closes it: it proves the milestone works end to end' : ''}. ` : ''}Depends on: ${t.deps.join(', ') || 'nothing'}.

Read \`${cfg.project.rules}\` first, then \`${cfg.plan.decisions}\` (decisions already taken) and the docs below.

### Problem
${t.problem.trim()}

### Desired outcome
${t.outcome.trim()}

### Invariants
${list(t.invariants, '')}
- Everything in \`${cfg.project.rules}\`; decisions already written in \`${cfg.plan.decisions}\` stand.
- Never weaken a check to pass it: no skipped or focused tests, no silenced lint or type rules, no loosened config.
  Never change ${cfg.guard.protected.map((p) => `\`${p}\``).join(', ')}. The guard rejects these.
- Never read or write secrets files (${cfg.guard.secrets.slice(0, 4).map((p) => `\`${p}\``).join(', ')}, …).
- Build this task only. Do not start: ${later}.
- Commit as you go on your branch. Do not push, merge or open a pull request: the launcher lands it.
- Other lanes may build at the same time. Use only your own ports${env.length ? ` (${env.map((e) => `\`$${e}\``).join(', ')})` : ' (`$TASHFIN_PORT_BASE` and the block after it)'}${cfg.services.compose ? ' and your compose project (`$COMPOSE_PROJECT_NAME`); never stop containers you did not start' : ''}.

### Files likely touched
${list(t.files)}

### Docs to read
${list(t.docs)}

### Acceptance
${list(t.acceptance)}
- These checks must pass on the branch head (\`tashfin gate\`; the launcher runs them again before landing). A check
  applies once the files it waits for exist:
${checkLines(cfg)}
`;
}
