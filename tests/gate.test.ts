import { beforeAll, describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { must } from '../src/core/sh.ts';
import { listChecks, runGate } from '../src/gate/gate.ts';
import { commit, tempDir, tempRepo } from './helpers.ts';

beforeAll(() => {
  process.env.TASHFIN_MACHINE_DIR = tempDir();
});
const quiet = () => {};

function project(checks: any[], extra: any = {}) {
  const root = tempRepo({ 'README.md': '# x\n' });
  const cfg = fromObject({ version: 1, project: { name: 'x' }, checks, ...extra }, root);
  must(['git', 'checkout', '-q', '-b', 'feat/x'], { cwd: root });
  commit(root, { 'src/a.ts': '1\n' });
  return { root, cfg, state: tempDir() };
}

describe('gate', () => {
  test('stages run in order; a red stage still lets later stages run in a full run', async () => {
    const order = tempDir();
    const p = project([
      { name: 'one', stage: 1, run: `echo one >> ${order}/log` },
      { name: 'two', stage: 2, run: `echo two >> ${order}/log; exit 3` },
      { name: 'three', stage: 3, run: `echo three >> ${order}/log` },
    ]);
    const r = await runGate({ cfg: p.cfg, state: p.state, log: quiet });
    expect(r.green).toBe(false);
    expect(r.gates.map((g) => `${g.name}:${g.status}`)).toEqual(['guard:pass', 'one:pass', 'two:fail', 'three:pass']);
    expect(require('node:fs').readFileSync(`${order}/log`, 'utf8')).toBe('one\ntwo\nthree\n');
    expect(r.failed[0]).toMatch(/Check "two" .* exited 3/s);
  });

  test('checks of one stage run in parallel', async () => {
    const p = project([
      { name: 'a', run: 'sleep 1' },
      { name: 'b', run: 'sleep 1' },
      { name: 'c', run: 'sleep 1' },
    ]);
    const t = Date.now();
    const r = await runGate({ cfg: p.cfg, state: p.state, log: quiet });
    expect(r.green).toBe(true);
    expect(Date.now() - t).toBeLessThan(2500);
  });

  test('when, needs, requires and the fast filter', async () => {
    const p = project([
      { name: 'needs file', run: 'true', when: ['missing.txt'] },
      { name: 'base', run: 'false', fast: true },
      { name: 'after', run: 'true', needs: ['base'], stage: 2, fast: true },
      { name: 'tool', run: 'true', requires: 'no-such-tool-xyz', fallback: 'true', stage: 2 },
      { name: 'slow', run: 'true', stage: 2 },
    ]);
    const full = await runGate({ cfg: p.cfg, state: p.state, log: quiet });
    const by = Object.fromEntries(full.gates.map((g) => [g.name, g]));
    expect(by['needs file'].reason).toBe('not applicable: no missing.txt');
    expect(by.after.reason).toBe('blocked: base failed');
    expect(by.tool.reason).toMatch(/ran the fallback/);
    const fast = await runGate({ cfg: p.cfg, state: p.state, fast: true, log: quiet });
    const f = Object.fromEntries(fast.gates.map((g) => [g.name, g]));
    expect(f.slow.reason).toMatch(/skipped: base failed first/);
    expect(fast.green).toBe(false);
  });

  test('a dirty tree fails a full run at once', async () => {
    const p = project([{ name: 'a', run: 'true' }]);
    writeFileSync(join(p.root, 'src/a.ts'), '2\n');
    const r = await runGate({ cfg: p.cfg, state: p.state, log: quiet });
    expect(r.green).toBe(false);
    expect(r.failed[0]).toMatch(/^Uncommitted changes/);
    expect(r.gates).toEqual([]);
  });

  test('a guard failure stops everything else', async () => {
    const p = project([{ name: 'a', run: 'true' }], { guard: { protected: ['src/**'] } });
    const r = await runGate({ cfg: p.cfg, state: p.state, log: quiet });
    expect(r.gates.map((g) => `${g.name}:${g.status}`)).toEqual(['guard:fail', 'a:skip']);
  });

  test('cache skips a check while its key files are unchanged', async () => {
    const p = project([{ name: 'install', run: 'echo installed', cache: { key: ['README.md'], stamp: '.cache/stamp' } }]);
    writeFileSync(join(p.root, '.gitignore'), '.cache/\n');
    commit(p.root, {}, 'ignore');
    expect((await runGate({ cfg: p.cfg, state: p.state, log: quiet })).gates[1].reason).toBeUndefined();
    expect((await runGate({ cfg: p.cfg, state: p.state, log: quiet })).gates[1].reason).toMatch(/cached/);
  });

  test('skip makes a partial run; retry reruns failures once', async () => {
    const flag = join(tempDir(), 'ran');
    const p = project([
      { name: 'flaky', run: `test -f ${flag}`, retry: `touch ${flag}` },
      { name: 'slow', run: 'true' },
    ]);
    const r = await runGate({ cfg: p.cfg, state: p.state, skip: ['slow'], log: quiet });
    expect(r.partial).toBe(true);
    expect(r.skipped).toEqual(['slow']);
    expect(r.gates.find((g) => g.name === 'flaky')?.reason).toBe('passed on the rerun of its failures');
  });

  test('list shows what applies', () => {
    const p = project([{ name: 'a', run: 'true', when: ['nope'] }]);
    expect(listChecks(p.cfg)).toEqual(['0 guard            applies', '1 a                not applicable: no nope']);
  });

  test('list honours when_contains, as the gate does', () => {
    const p = project([{ name: 'build', run: 'true', when_contains: { file: 'README.md', pattern: 'build' } }]);
    expect(listChecks(p.cfg)[1]).toBe('1 build            not applicable: README.md has no build');
  });
});

test('noCache ignores a stamp in the checkout', async () => {
  const root = tempRepo({ 'README.md': '# x\n', '.gitignore': '.cache/\n' });
  const cfg = fromObject({ version: 1, project: { name: 'x' }, checks: [{ name: 'install', run: 'true', cache: { key: ['README.md'], stamp: '.cache/stamp' } }] }, root);
  const state = tempDir();
  await runGate({ cfg, state, log: () => {} });
  expect((await runGate({ cfg, state, log: () => {} })).gates[1].reason).toMatch(/cached/);
  expect((await runGate({ cfg, state, noCache: true, log: () => {} })).gates[1].reason).toBeUndefined();
});
