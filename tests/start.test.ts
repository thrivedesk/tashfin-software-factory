import { afterAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { sh } from '../src/core/sh.ts';
import { tempDir, tempRepo } from './helpers.ts';

const CLI = join(import.meta.dir, '..', 'src', 'cli.ts');
const FAKE = join(import.meta.dir, 'fixtures', 'fake-agent.ts');
const PORT = 47900 + Math.floor(Math.random() * 90);

describe('tashfin start → status → completed', () => {
  const root = tempRepo({
    'README.md': '# x\n',
    'AGENTS.md': 'rules\n',
    'tashfin.yaml': `version: 1\nproject: { name: startdemo }\nland: { mode: main, trailer: "" }\nlanes: { max: 1, ports: { base: 47600, block: 3 }, disk: { min_free_gb: 0, lane_max_gb: 0 } }\nchecks: [{ name: ok, run: "true" }]\n`,
    'plan/tasks.yaml': 'version: 1\nmilestones: [{ id: ONE, title: First, closer: S-2 }]\ntasks:\n  - { id: S-1, title: One, milestone: ONE, deps: [], problem: p, outcome: o, acceptance: [a] }\n  - { id: S-2, title: Two, milestone: ONE, deps: [S-1], problem: p, outcome: o, acceptance: [a] }\n',
  });
  const env = { ...process.env, TASHFIN_HOME: tempDir(), TASHFIN_MACHINE_DIR: tempDir(), TASHFIN_AGENT_CMD: `bun ${FAKE}`, TASHFIN_QUIET: '1', TASHFIN_RETRY_PAUSE_MS: '10', TASHFIN_QUEUE_TICK_MS: '200' } as Record<string, string>;
  const cli = (...args: string[]) => sh(['bun', CLI, ...args], { cwd: root, env, timeoutMs: 60_000 });
  afterAll(() => cli('stop', '--all'));

  test('one command starts the build and the dashboard; status ends completed', async () => {
    const s = cli('start', '--port', String(PORT));
    if (s.code) console.log(s.out, s.err);
    expect(s.code).toBe(0);
    expect(s.out).toContain(`open http://127.0.0.1:${PORT}`);
    let last: any;
    for (let i = 0; i < 120; i++) {
      const r = cli('status', '--json');
      try {
        last = JSON.parse(r.out);
      } catch {
        throw new Error(`status --json printed no JSON (exit ${r.code}): ${r.out.slice(0, 300)} | ${r.err.slice(0, 1500)}`);
      }
      if (last.state === 'completed') {
        expect(r.code).toBe(0);
        break;
      }
      expect([10, 12]).toContain(r.code);
      await Bun.sleep(1000);
    }
    expect(last.state).toBe('completed');
    expect(last.headline).toBe('Completed · all 2 tasks landed');
    expect(cli('status').out).toStartWith('Completed · all 2 tasks landed · 2/2 landed');
    let api: any;
    for (let i = 0; i < 20 && !api; i++) {
      api = await fetch(`http://127.0.0.1:${PORT}/api`).then((r) => r.json()).catch(() => undefined);
      if (!api) await Bun.sleep(500);
    }
    expect(api.completed).toBe(true);
    expect(api.health.level).toBe('ok');
    expect(cli('start', '--port', String(PORT)).out).toContain('dashboard: already running');
    const w = sh(['bun', CLI, 'wait', '--timeout', '1'], { cwd: root, env: { ...env, TASHFIN_WAIT_MS: '100' }, timeoutMs: 60_000 });
    expect(w.code).toBe(0);
    expect(w.out).toContain('Completed · all 2 tasks landed');
  }, 180_000);

  test('a bad plan is reported, not a false start', () => {
    const bad = tempRepo({ 'tashfin.yaml': 'version: 1\nproject: { name: baddemo }\n', 'plan/tasks.yaml': 'version: 1\ntasks: []\n' });
    const r = sh(['bun', CLI, 'start', '--no-dashboard'], { cwd: bad, env: { ...env, TASHFIN_HOME: tempDir() }, timeoutMs: 60_000 });
    expect(r.code).toBe(1);
    expect(r.out).toContain('queue: did not start');
  }, 60_000);
});
