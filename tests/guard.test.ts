import { describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { guard } from '../src/guard/guard.ts';
import { must } from '../src/core/sh.ts';
import { commit, tempRepo } from './helpers.ts';

const branch = (files: Record<string, string>, base: Record<string, string> = {}) => {
  const root = tempRepo({ 'README.md': '# x\n', 'tsconfig.json': '{\n  "strict": true\n}\n', ...base });
  must(['git', 'checkout', '-q', '-b', 'feat/x'], { cwd: root });
  const sha = commit(root, files);
  return { root, sha };
};

describe('guard', () => {
  const node = fromObject({ version: 1, project: { name: 'x' }, preset: 'node', guard: { protected: ['.github/**'] } }, '/x');
  const rust = fromObject({ version: 1, project: { name: 'x' }, preset: 'rust' }, '/x');

  test('a clean change passes', () => {
    const { root, sha } = branch({ 'src/a.ts': 'export const a = 1;\n' });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node })).toEqual({ fails: [], warns: [] });
  });
  test('protected paths fail, the core ones included', () => {
    const { root, sha } = branch({ '.github/workflows/ci.yml': 'x', 'tashfin.yaml': 'version: 1' });
    const r = guard({ cwd: root, base: 'main', sha, cfg: node });
    expect(r.fails).toEqual(['Edits protected path .github/workflows/ci.yml', 'Edits protected path tashfin.yaml']);
  });
  test('a focused test fails with its reason', () => {
    const { root, sha } = branch({ 'src/a.test.ts': "test.only('x', () => {});\n" });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails[0]).toMatch(/src\/a\.test\.ts:1: skipped or focused test/);
  });
  test('an added secrets file fails', () => {
    const { root, sha } = branch({ '.env.local': 'TOKEN=x\n' });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails.some((f) => f.includes('secrets pattern'))).toBe(true);
  });
  test('a removed config line warns', () => {
    const { root, sha } = branch({ 'tsconfig.json': '{\n}\n' });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).warns[0]).toMatch(/tsconfig\.json: removes `"strict": true`/);
  });
  test('unless_near lets a reason comment through', () => {
    const ok = branch({ 'src/lib.rs': '// allow-reason: generated code\n#[allow(dead_code)]\nfn a() {}\n' });
    expect(guard({ cwd: ok.root, base: 'main', sha: ok.sha, cfg: rust }).fails).toEqual([]);
    const bad = branch({ 'src/lib.rs': '#[allow(dead_code)]\nfn a() {}\n' });
    expect(guard({ cwd: bad.root, base: 'main', sha: bad.sha, cfg: rust }).fails[0]).toMatch(/allow-reason/);
  });
  test('outside_tests skips test regions', () => {
    const src = 'fn a() {}\n#[cfg(test)]\nmod tests {\n    fn b() { todo!() }\n}\n';
    const { root, sha } = branch({ 'src/lib.rs': src });
    expect(guard({ cwd: root, base: 'main', sha, cfg: rust }).fails).toEqual([]);
    const bad = branch({ 'src/lib.rs': 'fn a() { todo!() }\n' });
    expect(guard({ cwd: bad.root, base: 'main', sha: bad.sha, cfg: rust }).fails).toHaveLength(1);
  });
  test('a conflict with the base fails', () => {
    const { root, sha } = branch({ 'README.md': '# branch\n' });
    must(['git', 'checkout', '-q', 'main'], { cwd: root });
    commit(root, { 'README.md': '# main\n' });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails[0]).toMatch(/Conflicts with main: README\.md/);
  });
  test('the working tree mode sees untracked files', () => {
    const { root } = branch({ 'src/a.ts': '1\n' });
    require("node:fs").writeFileSync(`${root}/src/b.test.ts`, "it.skip('x', () => {});\n");
    expect(guard({ cwd: root, base: 'main', cfg: node }).fails[0]).toMatch(/src\/b\.test\.ts:1/);
  });
});

describe('guard: ways around it', () => {
  const node = fromObject({ version: 1, project: { name: 'x' }, preset: 'node' }, '/x');
  test('an added line that looks like a diff header is still checked', () => {
    const { root, sha } = branch({ 'src/a.test.ts': "x\n++ b/README.md\ntest.only('x', () => {});\n" });
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails.some((f) => f.includes('src/a.test.ts:3'))).toBe(true);
  });
  test('a rename into a protected or secrets path is seen', () => {
    const { root, sha } = branch({ 'x.txt': '1\n' }, { 'notes.txt': 'TOKEN=x\n' });
    must(['git', 'mv', 'notes.txt', '.env'], { cwd: root });
    const s2 = commit(root, {}, 'rename');
    expect(guard({ cwd: root, base: 'main', sha: s2, cfg: node }).fails.some((f) => f.includes('Adds .env'))).toBe(true);
    void sha;
  });
  test('git attributes are protected and cannot hide a file as binary', () => {
    const { root, sha } = branch({ '.gitattributes': '*.ts -diff\n', 'src/a.test.ts': "test.only('x', () => {});\n" });
    const r = guard({ cwd: root, base: 'main', sha, cfg: node });
    expect(r.fails).toContain('Edits protected path .gitattributes');
    expect(r.fails.some((f) => f.includes('src/a.test.ts:1'))).toBe(true);
  });
  test('a path with spaces and non-ASCII characters is matched unquoted', () => {
    const cfg = fromObject({ version: 1, project: { name: 'x' }, guard: { protected: ['ci files/**'] } }, '/x');
    const { root, sha } = branch({ 'ci files/büild.yml': 'x\n' });
    expect(guard({ cwd: root, base: 'main', sha, cfg }).fails).toEqual(['Edits protected path ci files/büild.yml']);
  });
});

test('a file name with pathspec magic is diffed literally', () => {
  const node = fromObject({ version: 1, project: { name: 'x' }, preset: 'node' }, '/x');
  const { root, sha } = branch({ ':(glob)x.test.ts': "test.only('x', () => {});\n" });
  expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails.some((f) => f.startsWith(':(glob)x.test.ts:1'))).toBe(true);
});

describe('guard: fails closed when git cannot answer', () => {
  const node = fromObject({ version: 1, project: { name: 'x' }, preset: 'node' }, '/x');
  test('an unknown base fails instead of judging an empty diff', () => {
    const { root, sha } = branch({ 'src/a.test.ts': "test.only('x', () => {});\n" });
    expect(guard({ cwd: root, base: 'no-such-branch', sha, cfg: node }).fails).toEqual([expect.stringMatching(/fails closed/)]);
  });
  test('a missing object fails instead of hiding a forbidden line', () => {
    const { root, sha } = branch({ 'src/a.test.ts': "test.only('x', () => {});\n" });
    const blob = must(['git', 'rev-parse', `${sha}:src/a.test.ts`], { cwd: root });
    rmSync(join(root, '.git', 'objects', blob.slice(0, 2), blob.slice(2)));
    expect(guard({ cwd: root, base: 'main', sha, cfg: node }).fails).toEqual([expect.stringMatching(/fails closed/)]);
  });
});
