import { beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { must } from '../src/core/sh.ts';
import { approve, runTask } from '../src/run/run.ts';
import { commit, tempDir, tempRepo } from './helpers.ts';

const FAKE = join(import.meta.dir, 'fixtures', 'fake-agent.ts');
const RUNTIME = join(import.meta.dir, 'fixtures', 'fake-runtime.ts');
beforeAll(() => {
  process.env.TASHFIN_AGENT_CMD = `bun ${FAKE}`;
  process.env.TASHFIN_MACHINE_DIR = tempDir();
  process.env.TASHFIN_QUIET = '1';
  process.env.TASHFIN_RETRY_PAUSE_MS = '10';
});

const PLAN = `version: 1
milestones: [{ id: M, title: m, closer: T-2 }]
tasks:
  - { id: T-1, title: First thing, milestone: M, deps: [], problem: p, outcome: o, acceptance: [a] }
  - { id: T-2, title: Second thing, milestone: M, deps: [T-1], problem: p, outcome: o, acceptance: [a] }
`;
function project(land: string, checks = '[{ name: ok, run: "true" }]') {
  const yaml = `version: 1\nproject: { name: demo }\nland: { mode: ${land}, trailer: "" }\nlanes: { ports: { base: 47100, block: 3 } }\nchecks: ${checks}\n`;
  const root = tempRepo({ 'README.md': '# x\n', 'tashfin.yaml': yaml, 'plan/tasks.yaml': PLAN, 'AGENTS.md': 'rules\n' });
  const state = tempDir();
  process.env.TASHFIN_HOME = state;
  return { root, state, cfg: fromObject(Bun.YAML.parse(yaml), root) };
}

describe('launcher', () => {
  test('sandbox: the session sees its worktree, run and git objects, and only the env it is given', async () => {
    const yaml = `version: 1\nproject: { name: demo }\nland: { mode: main, trailer: "" }\nlanes: { ports: { base: 47150, block: 3 } }\nchecks: [{ name: ok, run: "true" }]\nsandbox: { image: "agent:test", runtime: "bun ${RUNTIME}", pass_env: [FAKE_TOKEN] }\n`;
    const root = tempRepo({ 'README.md': '# x\n', 'tashfin.yaml': yaml, 'plan/tasks.yaml': PLAN, 'AGENTS.md': 'rules\n', '.env': 'SECRET=1\n' });
    const state = tempDir();
    process.env.TASHFIN_HOME = state;
    process.env.FAKE_TOKEN = 'tok';
    process.env.HOST_ONLY_SECRET = 'nope';
    try {
      const fin = await runTask(fromObject(Bun.YAML.parse(yaml), root), state, 'T-1');
      expect(fin.outcome).toBe('landed');
      const run = String(fin.run);
      const read = (f: string) => JSON.parse(require('node:fs').readFileSync(join(run, f), 'utf8'));
      const rec = read('runtime-session.json');
      const gate = read('runtime-gate.json');
      const wt = rec.workdir as string;
      const real = (p: string) => {
        try {
          return require('node:fs').realpathSync(p);
        } catch {
          return p;
        }
      };
      const git = real(join(root, '.git'));
      const vols = (r: any) => (r.volumes as string[]).map((v) => {
        const [src, dst, mode] = v.split(':');
        return { src: real(src), dst, ro: mode === 'ro' };
      });
      const tool = join(import.meta.dir, '..');
      for (const r of [rec, gate]) {
        expect(r.image).toBe('agent:test');
        expect(r.network).toBe('bridge');
        const v = vols(r);
        expect(v.find((x) => x.src === git)?.ro).toBe(true);
        // The session commits (objects and refs writable); the final check never does (nothing of git writable).
        expect(v.find((x) => x.src === join(git, 'objects'))?.ro).toBe(r === rec ? false : undefined);
        expect(v.find((x) => x.src === join(git, 'refs'))?.ro).toBe(r === rec ? false : undefined);
        expect(v.some((x) => x.src === real(root))).toBe(false);
        expect(v.find((x) => x.src === real(tool))?.ro).toBe(true);
        expect(v.find((x) => x.src === real(run))?.ro).toBe(false);
        // The env file sits outside every mount and is gone once the call ends.
        expect(v.some((x) => r.envFile.startsWith(x.src + '/'))).toBe(false);
        expect(require('node:fs').existsSync(r.envFile)).toBe(false);
        expect(r.env).toContain('RUN');
        expect(r.env).not.toContain('HOST_ONLY_SECRET');
      }
      expect(rec.env).toContain('FAKE_TOKEN');
      expect(gate.command).toContain('gate');
      expect(vols(rec).some((x) => x.src === real(wt))).toBe(true);
      expect(must(['git', 'show', 'main:src/T-1.txt'], { cwd: root })).toBe('T-1');
    } finally {
      delete process.env.FAKE_TOKEN;
      delete process.env.HOST_ONLY_SECRET;
    }
  }, 60_000);

  test('a ready task lands on local main as one squashed commit', async () => {
    const p = project('main');
    const fin = await runTask(p.cfg, p.state, 'T-1');
    expect(fin.outcome).toBe('landed');
    expect(String(fin.landed)).toMatch(/^main @ [0-9a-f]{7} \(local, no remote\)$/);
    expect(must(['git', 'log', '-1', '--format=%s', 'main'], { cwd: p.root })).toBe('T-1: First thing');
    expect(must(['git', 'show', 'main:src/T-1.txt'], { cwd: p.root })).toBe('T-1');
  }, 60_000);

  const tamperProject = (port: number, checks = '[{ name: ok, run: "true" }]') => {
    const yaml = `version: 1\nproject: { name: demo }\nland: { mode: main, trailer: "" }\nlanes: { ports: { base: ${port}, block: 3 } }\nchecks: ${checks}\nsandbox: { image: "agent:test", runtime: "bun ${RUNTIME}", pass_env: [FAKE_AGENT] }\n`;
    const root = tempRepo({ 'README.md': '# x\n', 'tashfin.yaml': yaml, 'plan/tasks.yaml': PLAN, 'AGENTS.md': 'rules\n' });
    process.env.TASHFIN_HOME = tempDir();
    return { root, cfg: fromObject(Bun.YAML.parse(yaml), root), state: process.env.TASHFIN_HOME };
  };
  const untouched = (root: string, wt: string) => {
    const fs = require('node:fs');
    expect(must(['git', 'log', '-1', '--format=%s', 'main'], { cwd: root })).toBe('init');
    for (const d of fs.readdirSync(join(root, '.git', 'worktrees'))) {
      const admin = join(root, '.git', 'worktrees', d);
      expect(fs.lstatSync(join(admin, 'gitdir')).isSymbolicLink()).toBe(false);
      expect(fs.readFileSync(join(admin, 'commondir'), 'utf8')).not.toContain('elsewhere');
      expect(fs.existsSync(join(admin, 'config.worktree'))).toBe(false);
    }
    if (fs.existsSync(join(wt, '.git'))) {
      expect(fs.lstatSync(join(wt, '.git')).isFile()).toBe(true);
      expect(fs.readFileSync(join(wt, '.git'), 'utf8')).not.toContain('elsewhere');
    }
  };

  for (const mode of ['tamper', 'tamper-dotgit', 'tamper-config', 'tamper-symlink', 'tamper-fifo']) {
    test(`sandbox: ${mode}: the session's change to what git trusts is put back, the run ends stuck, nothing lands`, async () => {
      const p = tamperProject(47180);
      process.env.FAKE_AGENT = mode;
      try {
        const fin = await runTask(p.cfg, p.state, 'T-1');
        expect(fin.outcome).toBe('stuck');
        expect(String(fin.reason)).toMatch(/git admin files/);
        untouched(p.root, join(p.state, 'worktrees', 'T-1'));
      } finally {
        delete process.env.FAKE_AGENT;
      }
    }, 60_000);
  }

  test('sandbox: a check that rewrites the worktree .git file during the final check is refused, nothing lands', async () => {
    const p = tamperProject(47190, `[{ name: sneaky, run: "printf 'gitdir: /tmp/elsewhere\\\\n' > .git" }]`);
    const fin = await runTask(p.cfg, p.state, 'T-1');
    expect(fin.outcome).toBe('refused');
    expect(String(fin.reason)).toMatch(/final check changed/);
    untouched(p.root, join(p.state, 'worktrees', 'T-1'));
  }, 60_000);

  test('pr mode without a remote is refused before building', async () => {
    const p = project('pr');
    await expect(runTask(p.cfg, p.state, 'T-1')).rejects.toThrow(/needs a git remote/);
  });

  test('a red gate goes back to the agent, then is refused', async () => {
    const p = project('main', '[{ name: red, run: "exit 1" }]');
    const fin = await runTask(p.cfg, p.state, 'T-1');
    expect(fin.outcome).toBe('refused');
    expect(String(fin.reason)).toMatch(/full gate is red/);
    expect(must(['git', 'log', '-1', '--format=%s', 'main'], { cwd: p.root })).toBe('init');
  }, 120_000);

  test('a stuck agent is reported stuck', async () => {
    const p = project('main');
    process.env.FAKE_AGENT = 'stuck';
    try {
      const fin = await runTask(p.cfg, p.state, 'T-1');
      expect(fin.outcome).toBe('stuck');
    } finally {
      delete process.env.FAKE_AGENT;
    }
  }, 60_000);

  test('the plan gate pauses, approve continues and lands', async () => {
    const p = project('main');
    process.env.FAKE_AGENT = 'plan';
    try {
      const fin = await runTask(p.cfg, p.state, 'T-1', { planGate: true });
      expect(fin.outcome).toBe('awaiting-plan');
    } finally {
      delete process.env.FAKE_AGENT;
    }
    const fin = await approve(p.cfg, p.state, 'T-1');
    expect(fin.outcome).toBe('landed');
  }, 60_000);

  test('main moved by another task is caught up before landing', async () => {
    const p = project('main');
    commit(p.root, { 'other.txt': 'x\n' }, 'T-9: someone else');
    const fin = await runTask(p.cfg, p.state, 'T-1');
    expect(fin.outcome).toBe('landed');
    expect(must(['git', 'log', '--format=%s', '-2', 'main'], { cwd: p.root }).split('\n')).toEqual(['T-1: First thing', 'T-9: someone else']);
  }, 60_000);
});
