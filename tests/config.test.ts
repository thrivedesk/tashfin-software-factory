import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { fromObject, loadConfig } from '../src/config/load.ts';
import { validate } from '../src/config/schema.ts';
import { TOOL_ROOT } from '../src/core/paths.ts';
import { tempRepo } from './helpers.ts';

const schema = JSON.parse(readFileSync(join(TOOL_ROOT, 'schemas/tashfin.schema.json'), 'utf8'));
const examples = readdirSync(join(TOOL_ROOT, 'examples'))
  .map((d) => join(TOOL_ROOT, 'examples', d))
  .filter((d) => existsSync(join(d, 'tashfin.yaml')) && existsSync(join(d, 'plan'))); // sandbox/ is a fragment, tested in examples.test.ts

describe('config', () => {
  test('the minimal example loads with every default filled', () => {
    const cfg = loadConfig(join(TOOL_ROOT, 'examples/minimal'));
    expect(cfg.project.name).toBe('minimal');
    expect(cfg.lanes.max).toBe(2);
    expect(cfg.land.mode).toBe('pr');
    expect(cfg.flow.review_rounds).toBe(3);
    expect(cfg.lanes.disk.min_free_gb).toBe(15);
    expect(cfg.guard.protected).toContain('tashfin.yaml');
    expect(cfg.guard.secrets).toContain('.env');
    expect(cfg.checks.every((c) => c.timeout_s > 0 && typeof c.stage === 'number')).toBe(true);
  });

  test('a bad enum names the key', () => {
    expect(() => fromObject({ version: 1, project: { name: 'x' }, flow: { mode: 'fast' } }, '/x')).toThrow(/flow\.mode: must be one of/);
  });

  test('an unknown top-level key is refused', () => {
    expect(() => fromObject({ version: 1, project: { name: 'x' }, lane: {} }, '/x')).toThrow(/lane: unknown key/);
  });

  test('a missing project is refused', () => {
    expect(() => fromObject({ version: 1 }, '/x')).toThrow(/project: is required/);
  });

  test('checks referring to unknown checks are refused', () => {
    expect(() => fromObject({ version: 1, project: { name: 'x' }, checks: [{ name: 'a', run: 'true', needs: ['b'] }] }, '/x')).toThrow(/no check named "b"/);
  });

  test('a preset supplies checks; checks_extra adds to them', () => {
    const cfg = fromObject({ version: 1, project: { name: 'x' }, preset: 'node', checks_extra: [{ name: 'docs', run: 'true' }] }, '/x');
    expect(cfg.checks.map((c) => c.name)).toEqual(['install', 'lint', 'typecheck', 'unit tests', 'build', 'docs']);
    expect(cfg.guard.forbid_added.some((r) => r.reason === 'skipped or focused test')).toBe(true);
  });

  test('no tashfin.yaml says how to start', () => {
    expect(() => loadConfig(tempRepo())).toThrow(/tashfin init/);
  });

  test('the subset validator agrees with a full JSON Schema validator', () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    const check = ajv.compile(schema);
    const samples: any[] = [
      ...examples.map((d) => Bun.YAML.parse(readFileSync(join(d, 'tashfin.yaml'), 'utf8'))),
      { version: 1, project: { name: 'x' } },
      { version: 2, project: { name: 'x' } },
      { version: 1, project: { name: 'Bad Name' } },
      { version: 1, project: { name: 'x' }, lanes: { max: 0 } },
      { version: 1, project: { name: 'x' }, checks: [{ name: '', run: 'x' }] },
      { version: 1, project: { name: 'x' }, guard: { forbid_added: [{ pattern: 'x' }] } },
    ];
    for (const s of samples) expect({ s, ok: validate(schema, s).length === 0 }).toEqual({ s, ok: check(s) as boolean });
  });

  test('every example validates', () => {
    expect(examples.length).toBeGreaterThan(0);
    for (const d of examples) expect(() => loadConfig(d)).not.toThrow();
  });
});
