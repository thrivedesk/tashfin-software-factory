import { describe, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { loadPlan } from '../src/plan/plan.ts';
import { detectPreset, init } from '../src/init/init.ts';
import { tempRepo } from './helpers.ts';

describe('init', () => {
  for (const preset of ['rust', 'node', 'python', 'none']) {
    test(`${preset}: writes a valid config and plan`, () => {
      const root = tempRepo({ 'README.md': '# x\n' });
      const lines = init(root, { preset, name: 'My App' });
      expect(lines.filter((l) => l.startsWith('wrote')).length).toBe(5);
      const cfg = fromObject(Bun.YAML.parse(readFileSync(join(root, 'tashfin.yaml'), 'utf8')), root);
      expect(cfg.project.name).toBe('my-app');
      expect(cfg.land.mode).toBe('main'); // no remote
      expect(loadPlan(cfg).tasks.length).toBe(1);
    });
  }

  test('never overwrites, and detects the stack', () => {
    const root = tempRepo({ 'Cargo.toml': '[workspace]\n', 'AGENTS.md': 'mine\n' });
    expect(detectPreset(root)).toBe('rust');
    const lines = init(root, {});
    expect(lines).toContain('kept    AGENTS.md (already there)');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('mine\n');
    writeFileSync(join(root, 'tashfin.yaml'), 'x: 1\n');
    expect(init(root, {})).toContain('kept    tashfin.yaml (already there)');
  });

  test('refuses an unknown preset', () => {
    expect(() => init(tempRepo({ 'a.txt': 'a' }), { preset: 'cobol' })).toThrow(/--preset/);
  });
});
