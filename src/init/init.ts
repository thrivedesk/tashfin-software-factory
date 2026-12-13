/**
 * `tashfin init`: writes the files a project needs to start, when they are missing (never overwrites): tashfin.yaml
 * for its stack, an empty plan, a decisions file, and the tashfin/ folder for the project's prompts and rules. The
 * kickoff skill does the same with the planning team, starting from the owner's goal.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { hasRemote } from '../core/git.ts';
import { TOOL_ROOT } from '../core/paths.ts';

const PRESETS = ['rust', 'node', 'python', 'none'];

/** The stack, from the files the project already has. */
export function detectPreset(root: string): string {
  if (existsSync(join(root, 'Cargo.toml'))) return 'rust';
  if (existsSync(join(root, 'package.json'))) return 'node';
  if (existsSync(join(root, 'pyproject.toml')) || existsSync(join(root, 'requirements.txt'))) return 'python';
  return 'none';
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';

export function configText(o: { name: string; preset: string; land: string }): string {
  const checks =
    o.preset === 'none'
      ? `
checks:
  # Every check is a command that exits 0 when it passes. Stages run in order; checks of one stage in parallel.
  - { name: tests, stage: 1, run: "echo 'replace with your test command' && false", fast: true }
`
      : `
# The ${o.preset} preset brings its checks (tashfin gate --list); add yours here, or replace them with \`checks:\`.
checks_extra: []
`;
  return `# Tashfin configuration. Reference: https://github.com/thrivedesk/tashfin-software-factory/blob/main/docs/design/configuration.md
version: 1

project:
  name: ${o.name}
  default_branch: main
  rules: AGENTS.md            # the rules every agent reads first

preset: ${o.preset}

plan:
  tasks: plan/tasks.yaml
  decisions: plan/decisions.md

land:
  mode: ${o.land}                   # pr: a pull request per task; main: squash onto main; none: keep the branch
  commit: "{id}: {title}"

flow:
  mode: lean                  # lean: one combined reviewer on normal tasks; thorough: every lens
  decide: owner               # owner: stop when a decision is yours; auto: decide and write it down

review:
  normal: [combined]
  high: [code, tests, security]
  high_when: []               # globs of files that make a task high-risk, e.g. "src/auth/**"

lanes:
  max: 1
  ports: { base: 9500, block: 10 }
  env: {}                     # e.g. API_PORT: "{port.0}", BASE_URL: "http://127.0.0.1:{port.0}"
${checks}
guard:
  protected:
    - .github/workflows/**
  forbid_added: []
`;
}

const PLAN = `# The build plan. Format: https://github.com/thrivedesk/tashfin-software-factory/blob/main/docs/design/task-format.md
# Ask your agent to fill it with the kickoff skill, or write tasks by hand. Tasks build in list order.
version: 1

milestones:
  - id: FIRST
    title: The first working slice
    closer: FIRST-01

tasks:
  - id: FIRST-01
    title: Replace this task with your first one
    milestone: FIRST
    deps: []
    problem: |
      What is missing or wrong today, in a sentence or two.
    outcome: |
      What is true once this task lands.
    acceptance:
      - A check a reviewer can verify.
`;

const DECISIONS = `# Decisions

Decisions already taken, one per entry, newest last. Builders apply them instead of deciding again.

<!-- ### D-001: <question>
Decided: <answer>. Why: <reason>. Decided by: <who>, <date>. -->
`;

const RULES = `# Rules for coding agents

Read this file in full before changing anything.

- Never weaken a check to pass it: no skipped tests, no silenced lint or type rules.
- One task per run.
- No secrets in code, logs or tests.
`;

const PROMPT = `<!-- Project instructions appended to the builder's prompt: the stack, where things are, conventions it must
follow. Keep it short; the rules file (AGENTS.md) holds the rules. -->
`;

const EXAMPLES = join(TOOL_ROOT, 'examples');

/** The examples `init --example` can copy: every folder of examples/. */
export const exampleNames = () => readdirSync(EXAMPLES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(join(dir, d.name)) : [join(dir, d.name)]));

/** Copies an example into the project, file by file; files already there are kept. */
function copyExample(root: string, name: string): string[] {
  const names = exampleNames();
  if (!names.includes(name)) throw new Error(`--example must be one of ${names.join(', ')}`);
  const src = join(EXAMPLES, name);
  const out: string[] = [];
  for (const file of filesUnder(src).sort()) {
    const rel = relative(src, file);
    const dst = join(root, rel);
    if (existsSync(dst)) {
      out.push(`kept    ${rel} (already there)`);
      continue;
    }
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(file, dst);
    out.push(`wrote   ${rel}`);
  }
  const next =
    name === 'tutorial'
      ? 'Next: git add -A && git commit -m "Start the tutorial", then tashfin doctor and tashfin plan status (docs/tutorial.md).'
      : 'Next: read what it wrote, adapt it to your project, then tashfin doctor and tashfin plan check.';
  out.push('', `Example: ${name}. ${next}`);
  return out;
}

export function init(root: string, o: { preset?: string; name?: string; example?: string } = {}): string[] {
  if (o.example) return copyExample(root, o.example);
  const preset = o.preset ?? detectPreset(root);
  if (!PRESETS.includes(preset)) throw new Error(`--preset must be one of ${PRESETS.join(', ')}`);
  const name = slug(o.name ?? basename(root));
  const files: Record<string, string> = {
    'tashfin.yaml': configText({ name, preset, land: hasRemote(root) ? 'pr' : 'main' }),
    'plan/tasks.yaml': PLAN,
    'plan/decisions.md': DECISIONS,
    'tashfin/prompts/tashfin.md': PROMPT,
    'AGENTS.md': RULES,
  };
  const out: string[] = [];
  for (const [rel, text] of Object.entries(files)) {
    const p = join(root, rel);
    if (existsSync(p)) {
      out.push(`kept    ${rel} (already there)`);
      continue;
    }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
    out.push(`wrote   ${rel}`);
  }
  out.push('', `Preset: ${preset}. Next: fill plan/tasks.yaml (or ask your agent to run the kickoff), then \`tashfin plan check\` and \`tashfin gate --list\`.`);
  return out;
}
