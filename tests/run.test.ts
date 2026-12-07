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
      const rec = JSON.parse(require('node:fs').readFileSync(join(run, 'runtime.json'), 'utf8'));
      const wt = rec.workdir as string;
      const real = (p: string) => {
        try {
          return require('node:fs').realpathSync(p);
        } catch {
          return p;
        }
      };
      expect(rec.image).toBe('agent:test');
      expect(rec.network).toBe('bridge');
      const sources = rec.volumes.map((v: string) => v.split(':')[0]);
      expect(sources).toContain(wt);
      expect(sources).toContain(run);
      expect(sources.map(real)).toContain(real(join(root, '.git')));
      expect(sources).not.toContain(root);
      const tool = join(import.meta.dir, '..');
      expect(rec.volumes).toContain(`${tool}:${tool}:ro`);
      expect(rec.env).toContain('FAKE_TOKEN');
      expect(rec.env).toContain('RUN');
      expect(rec.env).not.toContain('HOST_ONLY_SECRET');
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
