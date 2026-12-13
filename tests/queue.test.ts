import { beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { must } from '../src/core/sh.ts';
import { readLedger } from '../src/core/ledger.ts';
import { checkPlan } from '../src/plan/plan.ts';
import { control, laneBudget, MAX_ATTEMPTS, queue, readPause, runArgs, startable } from '../src/queue/queue.ts';
import { COOLDOWN_MS, decide, GRACE_MS, launchCommand, STALE_MS } from '../src/queue/watchdog.ts';
import { tempDir, tempRepo } from './helpers.ts';

const FAKE = join(import.meta.dir, 'fixtures', 'fake-agent.ts');
const t = (id: string, deps: string[] = [], extra = {}) => ({ id, title: id, deps, problem: 'p', outcome: 'o', acceptance: ['a'], ...extra });

describe('startable', () => {
  const plan = checkPlan({ version: 1, milestones: [{ id: 'H', title: 'h', held: 'later' }], tasks: [t('A-1'), t('B-1', ['A-1']), t('C-1'), t('D-1', [], { milestone: 'H' }), t('E-1', [], { deferred: 'v2' })] });
  const base = { plan, done: new Set<string>(), merged: new Set<string>(), ledger: {}, running: new Set<string>() };
  const ids = (x: Parameters<typeof startable>[0]) => startable(x).map((x) => x.id);

  test('list order, dependencies on the base, held and deferred left out', () => {
    expect(ids(base)).toEqual(['A-1', 'C-1']);
    expect(ids({ ...base, done: new Set(['A-1']), merged: new Set(['A-1']) })).toEqual(['B-1', 'C-1']);
  });
  test('an opened pull request is done but does not unblock its dependents', () => {
    expect(ids({ ...base, done: new Set(['A-1']) })).toEqual(['C-1']);
  });
  test('running, out of attempts, allow-list and --only', () => {
    expect(ids({ ...base, running: new Set(['A-1']) })).toEqual(['C-1']);
    expect(ids({ ...base, ledger: { 'A-1': { status: 'failed', attempts: MAX_ATTEMPTS } } })).toEqual(['C-1']);
    expect(ids({ ...base, ledger: { 'A-1': { status: 'failed', attempts: 1 } } })).toEqual(['A-1', 'C-1']);
    expect(ids({ ...base, allow: new Set(['C-1']) })).toEqual(['C-1']);
    expect(ids({ ...base, only: ['A-1'] })).toEqual(['A-1']);
  });
});

describe('laneBudget', () => {
  test('the first lane needs only the floor; more need a footprint each', () => {
    expect(laneBudget({ free: 20, running: 0, minFree: 15, footprint: 10 }).ok).toBe(true);
    expect(laneBudget({ free: 20, running: 1, minFree: 15, footprint: 10 })).toEqual({ ok: false, free: 20, need: 25 });
  });
});

describe('watchdog', () => {
  const f = { pid: 42, alive: true, beatAgeMs: STALE_MS + 1, awakeMs: GRACE_MS + 1, lastRestartAgeMs: COOLDOWN_MS + 1 };
  test('acts only on a stale heartbeat of a queue that was not stopped, outside grace and cooldown', () => {
    expect(decide(f).act).toBe(true);
    expect(decide({ ...f, pid: undefined }).act).toBe(false);
    expect(decide({ ...f, beatAgeMs: 1000 }).act).toBe(false);
    expect(decide({ ...f, awakeMs: 1000 }).act).toBe(false);
    expect(decide({ ...f, lastRestartAgeMs: 1000 }).act).toBe(false);
    expect(decide({ ...f, alive: false }).reason).toMatch(/dead/);
  });
  test('restarts with the recorded options only, never arbitrary arguments', () => {
    const state = tempDir();
    writeFileSync(join(state, 'queue.launch.json'), JSON.stringify({ cwd: '/x', argv: ['--lanes', '2', '--thorough', '--only', 'A;rm -rf ~', '--evil'], env: { TASHFIN_LANES: '2', PATH: '/bad' } }));
    const c = launchCommand(state);
    expect(c.cmd).toContain(' queue --lanes 2 --thorough >>');
    expect(c.cmd).not.toContain('rm -rf');
    expect(c.env).toEqual({ TASHFIN_LANES: '2' });
    expect(c.cwd).toBe('/x');
  });
});

test("a queued run carries the project's decide setting", () => {
  expect(runArgs('T-1', 'pr', 'owner', false)).toEqual(['run', 'T-1', '--land', 'pr', '--decide', 'owner']);
  expect(runArgs('T-2', 'main', 'auto', true)).toEqual(['run', 'T-2', '--land', 'main', '--decide', 'auto', '--thorough']);
});

describe('queue', () => {
  beforeAll(() => {
    process.env.TASHFIN_AGENT_CMD = `bun ${FAKE}`;
    process.env.TASHFIN_MACHINE_DIR = tempDir();
    process.env.TASHFIN_QUIET = '1';
    process.env.TASHFIN_RETRY_PAUSE_MS = '10';
    process.env.TASHFIN_QUEUE_TICK_MS = '200';
  });

  test('builds the plan in order and lands every task on local main', async () => {
    const yaml = 'version: 1\nproject: { name: q }\nland: { mode: main, trailer: "" }\nlanes: { max: 2, ports: { base: 47300, block: 3 }, disk: { min_free_gb: 0, lane_max_gb: 0 } }\nchecks: [{ name: ok, run: "true" }]\n';
    const plan = 'version: 1\ntasks:\n  - { id: T-1, title: One, deps: [], problem: p, outcome: o, acceptance: [a] }\n  - { id: T-2, title: Two, deps: [T-1], problem: p, outcome: o, acceptance: [a] }\n';
    const root = tempRepo({ 'README.md': '# x\n', 'tashfin.yaml': yaml, 'plan/tasks.yaml': plan, 'AGENTS.md': 'rules\n' });
    const state = tempDir();
    process.env.TASHFIN_HOME = state;
    const cfg = fromObject(Bun.YAML.parse(yaml), root);
    expect(await queue(cfg, state, {})).toBe(0);
    expect(must(['git', 'log', '--format=%s', '-3', 'main'], { cwd: root }).split('\n')).toEqual(['T-2: Two', 'T-1: One', 'init']);
    const ledger = readLedger(state);
    expect(ledger['T-1'].status).toBe('landed');
    expect(ledger['T-2'].status).toBe('landed');
    expect(existsSync(join(state, 'queue.pid'))).toBe(false);
    expect(readFileSync(join(state, 'progress.md'), 'utf8')).toContain('**2 of 2 tasks done.**');
  }, 120_000);

  test('pause lets only the listed tasks start; --max-tasks ends the queue', async () => {
    const yaml = 'version: 1\nproject: { name: q }\nland: { mode: main, trailer: "" }\nlanes: { max: 1, ports: { base: 47400, block: 3 }, disk: { min_free_gb: 0, lane_max_gb: 0 } }\nchecks: [{ name: ok, run: "true" }]\n';
    const plan = 'version: 1\ntasks:\n  - { id: T-1, title: One, deps: [], problem: p, outcome: o, acceptance: [a] }\n  - { id: T-2, title: Two, deps: [], problem: p, outcome: o, acceptance: [a] }\n';
    const root = tempRepo({ 'README.md': '# x\n', 'tashfin.yaml': yaml, 'plan/tasks.yaml': plan, 'AGENTS.md': 'rules\n' });
    const state = tempDir();
    process.env.TASHFIN_HOME = state;
    expect(control(state, 'pause', ['T-2'])).toContain('no queue is running: start one with `tashfin queue`');
    expect(readPause(state)).toEqual(new Set(['T-2']));
    expect(await queue(fromObject(Bun.YAML.parse(yaml), root), state, { maxTasks: 1 })).toBe(0);
    expect(Object.keys(readLedger(state))).toEqual(['T-2']);
    control(state, 'resume');
    expect(readPause(state)).toBeUndefined();
    expect(control(state, 'stop')[0]).toBe('no queue was running');
  }, 120_000);

  test('refuses land none, and pr without a remote', async () => {
    const root = tempRepo({ 'a.txt': 'a' });
    mkdirSync(join(root, 'plan'));
    const cfg = fromObject({ version: 1, project: { name: 'q' }, land: { mode: 'none' } }, root);
    await expect(queue(cfg, tempDir(), {})).rejects.toThrow(/lands what it builds/);
    await expect(queue(cfg, tempDir(), { land: 'pr' })).rejects.toThrow(/needs a git remote/);
    await expect(queue(cfg, tempDir(), { land: 'none' as any })).rejects.toThrow(/must be pr or main/);
  });
});
