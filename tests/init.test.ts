import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { loadPlan } from '../src/plan/plan.ts';
import { detectPreset, init } from '../src/init/init.ts';
import { must, sh } from '../src/core/sh.ts';
import { tempDir, tempRepo } from './helpers.ts';

const CLI = join(import.meta.dir, '..', 'src', 'cli.ts');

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

  test('--example tutorial: every file, a valid plan, green checks with Bun alone', () => {
    const root = tempRepo({ 'README.md': '# t\n' });
    const lines = init(root, { example: 'tutorial' });
    for (const f of ['tashfin.yaml', 'plan/tasks.yaml', 'plan/decisions.md', 'AGENTS.md', 'package.json', 'src/index.ts', 'tests/index.test.ts', 'tashfin/prompts/tashfin.md'])
      expect(lines).toContain(`wrote   ${f}`);
    must(['git', 'add', '-A'], { cwd: root });
    must(['git', 'commit', '-q', '-m', 'Start the tutorial'], { cwd: root });
    const env = { TASHFIN_HOME: tempDir() };
    const plan = sh([process.execPath, CLI, 'plan', 'check'], { cwd: root, env, timeoutMs: 60_000 });
    expect(plan.out, plan.err).toContain('3 task(s), 1 milestone(s), valid');
    const gate = sh([process.execPath, CLI, 'gate'], { cwd: root, env, timeoutMs: 120_000 });
    expect(JSON.parse(gate.out).green, gate.out + gate.err).toBe(true);
    // Run again: nothing is overwritten.
    expect(init(root, { example: 'tutorial' }).filter((l) => l.startsWith('wrote'))).toEqual([]);
  }, 180_000);

  test('--example keeps what the project already has', () => {
    const root = tempRepo({ 'AGENTS.md': 'mine\n' });
    const lines = init(root, { example: 'tutorial' });
    expect(lines).toContain('kept    AGENTS.md (already there)');
    expect(lines).toContain('wrote   tashfin.yaml');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('mine\n');
    expect(existsSync(join(root, 'plan/tasks.yaml'))).toBe(true);
  });

  test('--example refuses an unknown name, listing the examples', () => {
    expect(() => init(tempRepo(), { example: 'nope' })).toThrow('--example must be one of minimal, rust-react, sandbox, tutorial');
  });
});
