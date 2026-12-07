/**
 * Loads a project's tashfin.yaml: the file, then its preset, then the defaults, validated against
 * schemas/tashfin.schema.json. Errors name the key, so a person can fix the file without reading code.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOL_ROOT } from '../core/paths.ts';
import { validate } from './schema.ts';
import type { Check, Config, Preset } from './types.ts';

export const CONFIG_FILE = 'tashfin.yaml';
const SCHEMA = join(TOOL_ROOT, 'schemas', 'tashfin.schema.json');

/** Paths no task may change, whatever the project lists: the factory's own config, the rules it is judged by, and
 * git attributes (they change what a diff shows). */
export const CORE_PROTECTED = ['tashfin.yaml', 'tashfin/**', '.gitattributes', '**/.gitattributes'];
export const DEFAULT_SECRETS = ['.env', '.env.*', '**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/id_rsa*', '**/*.p12'];

const DEFAULTS = {
  preset: 'none',
  plan: { tasks: 'plan/tasks.yaml', decisions: 'plan/decisions.md' },
  land: { mode: 'pr', commit: '{id}: {title}', trailer: 'Co-Authored-By: Claude <noreply@anthropic.com>' },
  flow: { mode: 'lean', fix_rounds: 3, review_rounds: 3, plan_max_lines: 15, decide: 'owner' },
  review: { normal: ['combined'], high: ['code', 'tests', 'security'], high_when: [] },
  lanes: {
    max: 2,
    ports: { base: 9500, block: 10, skip: [] },
    disk: { min_free_gb: 15, clean_below_gb: 30, lane_max_gb: 30 },
    env: {},
  },
  services: {},
  agent: { command: 'claude', fast_model: 'sonnet' },
  guard: { protected: [], forbid_added: [], forbid_removed_lines_in: [], secrets: [], test_paths: [] },
} as const;

const PRESETS = ['rust', 'node', 'python', 'none'];

export function loadPreset(name: string): Preset {
  if (name === 'none') return { name: 'none', checks: [] };
  if (!PRESETS.includes(name)) throw new Error(`tashfin.yaml: preset must be one of ${PRESETS.join(', ')}`);
  const file = join(TOOL_ROOT, 'presets', name, 'index.ts');
  if (!existsSync(file)) throw new Error(`preset "${name}" is not available yet (${file})`);
  return require(file).default as Preset;
}

const check = (c: any): Check => ({ stage: 1, fast: false, timeout_s: 1800, ...c });
const uniq = <T>(xs: T[]) => [...new Set(xs)];

/** Reads and validates tashfin.yaml from a project root. Throws with every problem listed. */
export function loadConfig(root: string): Config {
  const file = join(root, CONFIG_FILE);
  if (!existsSync(file)) throw new Error(`No ${CONFIG_FILE} in ${root}. Run \`tashfin init\` or ask your agent to use the kickoff skill.`);
  let raw: any;
  try {
    raw = Bun.YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${CONFIG_FILE}: not valid YAML: ${(e as Error).message}`);
  }
  return fromObject(raw, root);
}

/** The same as loadConfig, from an already parsed object (tests, init). */
export function fromObject(raw: any, root: string): Config {
  const errors = validate(JSON.parse(readFileSync(SCHEMA, 'utf8')), raw ?? {});
  if (errors.length) throw new Error(`${CONFIG_FILE} has ${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  const preset = loadPreset(raw.preset ?? DEFAULTS.preset);
  const d = structuredClone(DEFAULTS) as any;
  const pick = (k: string) => ({ ...d[k], ...(raw[k] ?? {}) });
  const lanes = raw.lanes ?? {};
  const guard = raw.guard ?? {};
  const cfg: Config = {
    version: 1,
    root,
    project: { default_branch: 'main', rules: 'AGENTS.md', ...raw.project },
    preset: preset.name as Config['preset'],
    plan: pick('plan'),
    land: pick('land'),
    flow: pick('flow'),
    review: pick('review'),
    lanes: {
      max: lanes.max ?? d.lanes.max,
      ports: { ...d.lanes.ports, ...(lanes.ports ?? {}) },
      disk: { ...d.lanes.disk, ...(lanes.disk ?? {}) },
      env: { ...(lanes.env ?? {}) },
    },
    services: pick('services'),
    agent: pick('agent'),
    sandbox: raw.sandbox
      ? { runtime: 'docker', network: 'bridge', pass_env: ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN'], mounts: [], docker_socket: false, extra_args: [], ...raw.sandbox }
      : undefined,
    checks: [...(raw.checks ?? preset.checks), ...(raw.checks_extra ?? [])].map(check),
    e2e: raw.e2e
      ? { spec_suffix: '.spec.ts', full_every: 5, full_on_milestone_close: true, exclusive: true, timeout_s: 5400, ...raw.e2e }
      : undefined,
    guard: {
      protected: uniq([...CORE_PROTECTED, ...(guard.protected ?? [])]),
      forbid_added: [...(preset.guard?.forbid_added ?? []), ...(guard.forbid_added ?? [])],
      forbid_removed_lines_in: uniq([...(preset.guard?.forbid_removed_lines_in ?? []), ...(guard.forbid_removed_lines_in ?? [])]),
      secrets: uniq([...DEFAULT_SECRETS, ...(guard.secrets ?? [])]),
      test_paths: uniq([...(preset.guard?.test_paths ?? []), ...(guard.test_paths ?? [])]),
      test_region: guard.test_region ?? preset.guard?.test_region,
    },
  };
  const problems: string[] = [];
  const names = new Set<string>();
  for (const c of cfg.checks) {
    if (names.has(c.name)) problems.push(`checks: two checks are named "${c.name}"`);
    names.add(c.name);
    if (['guard', 'rules', 'e2e'].includes(c.name)) problems.push(`checks: "${c.name}" is a built-in check name; rename yours`);
  }
  for (const c of cfg.checks) for (const n of c.needs ?? []) if (!names.has(n)) problems.push(`checks.${c.name}.needs: no check named "${n}"`);
  for (const n of cfg.e2e?.needs ?? []) if (!names.has(n)) problems.push(`e2e.needs: no check named "${n}"`);
  if (cfg.review.high.length < 1) problems.push('review.high: name at least one lens');
  for (const r of cfg.guard.forbid_added) {
    try {
      new RegExp(r.pattern);
      if (r.unless_near) new RegExp(r.unless_near);
    } catch (e) {
      problems.push(`guard.forbid_added: bad pattern ${r.pattern}: ${(e as Error).message}`);
    }
  }
  if (problems.length) throw new Error(`${CONFIG_FILE} has ${problems.length} problem(s):\n${problems.map((e) => `  - ${e}`).join('\n')}`);
  return cfg;
}
