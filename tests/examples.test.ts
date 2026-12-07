import { describe, expect, test } from 'bun:test';
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject, loadConfig } from '../src/config/load.ts';
import { loadMap } from '../src/e2e/select.ts';
import { listChecks } from '../src/gate/gate.ts';
import { loadPlan } from '../src/plan/plan.ts';
import { loadRules } from '../src/rules/rules.ts';
import { tempRepo } from './helpers.ts';

const EXAMPLES = join(import.meta.dir, '..', 'examples');

describe('examples', () => {
  for (const name of readdirSync(EXAMPLES, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(EXAMPLES, d.name, 'plan'))).map((d) => d.name)) {
    test(`${name}: config, plan, rule packs and e2e map load`, () => {
      const root = tempRepo({ 'README.md': '# x\n' });
      cpSync(join(EXAMPLES, name), root, { recursive: true });
      const cfg = loadConfig(root);
      expect(loadPlan(cfg).tasks.length).toBeGreaterThan(0);
      expect(() => loadRules(root)).not.toThrow();
      if (cfg.e2e) expect(() => loadMap(cfg)).not.toThrow();
      expect(listChecks(cfg, root, false).length).toBeGreaterThan(0);
    });
  }

  test('sandbox: the fragment loads into a project config', () => {
    const minimal = Bun.YAML.parse(readFileSync(join(EXAMPLES, 'minimal', 'tashfin.yaml'), 'utf8')) as Record<string, unknown>;
    const frag = Bun.YAML.parse(readFileSync(join(EXAMPLES, 'sandbox', 'tashfin.yaml'), 'utf8')) as Record<string, unknown>;
    const cfg = fromObject({ ...minimal, ...frag }, tempRepo());
    expect(cfg.sandbox?.image).toBe('my-project-agent');
    expect(cfg.sandbox?.runtime).toBe('docker');
    expect(cfg.sandbox?.docker_socket).toBe(false);
  });
});
