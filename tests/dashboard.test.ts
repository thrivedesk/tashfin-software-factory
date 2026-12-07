import { describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromObject } from '../src/config/load.ts';
import { createDashboard, describe as doing } from '../src/dashboard/dashboard.ts';
import { analyze, commandCategory } from '../src/dashboard/insights.ts';
import { tempDir, tempRepo } from './helpers.ts';

const PLAN = 'version: 1\nmilestones: [{ id: M, title: First slice, closer: T-2 }]\ntasks:\n  - { id: T-1, title: One, milestone: M, deps: [], problem: p, outcome: o, acceptance: [a] }\n  - { id: T-2, title: Two, milestone: M, deps: [T-1], problem: p, outcome: o, acceptance: [a] }\n';

function fixture() {
  const root = tempRepo({ 'plan/tasks.yaml': PLAN, 'README.md': '# x\n' });
  const cfg = fromObject({ version: 1, project: { name: 'dash' }, land: { mode: 'main' } }, root);
  const state = tempDir();
  const R = join(state, 'runs', 'T-1_2026-12-01T10-00-00');
  mkdirSync(join(R, 'review'), { recursive: true });
  const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 10, m)).toISOString();
  writeFileSync(join(R, 'state.json'), JSON.stringify({ id: 'T-1', land: 'main', pid: 999999, RUN: R }));
  writeFileSync(join(R, 'log.jsonl'), [{ at: at(0), event: 'run.start' }, { at: at(20), event: 'final-gate.start' }, { at: at(25), event: 'final-gate.green' }, { at: at(26), event: 'run.end', outcome: 'landed', landed: 'main @ abc1234' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  writeFileSync(join(R, 'plan.md'), 'the plan\n');
  writeFileSync(join(R, 'gate-1.json'), JSON.stringify({ green: true, full: true, seconds: 120, gates: [{ name: 'tests', code: 0, seconds: 100 }] }));
  writeFileSync(join(R, 'review', 'report-round-1.md'), '**Verdict: not ready**\n\n### Important\n\n#### R1. A real problem\n');
  writeFileSync(join(R, 'review', 'report-round-2.md'), '**Verdict: ready**\n\n## Prior findings\n\n| R1 | fixed at abc1234 | test |\n');
  writeFileSync(join(R, 'review', 'verdict.json'), JSON.stringify({ ready: true }));
  writeFileSync(join(R, 'final.json'), JSON.stringify({ outcome: 'landed', head: 'abc' }));
  writeFileSync(join(state, 'queue.json'), JSON.stringify({ 'T-1': { status: 'landed', attempts: 1, minutes: 26, landed: 'main @ abc1234', run: R } }));
  writeFileSync(join(state, 'queue.log'), JSON.stringify({ at: at(26), event: 'task.end', task: 'T-1', status: 'landed', minutes: 26 }) + '\n');
  return { cfg, state, R, d: createDashboard(cfg, state) };
}

describe('dashboard', () => {
  test('/api reports the plan, the ledger and recent events', async () => {
    const { d } = fixture();
    const api: any = await d.fetch(new Request('http://127.0.0.1:7777/api')).json();
    expect(api.project).toBe('dash');
    expect(api.done).toBe(1);
    expect(api.total).toBe(2);
    expect(api.tasks[0]).toMatchObject({ id: 'T-1', ms: 'M · First slice', status: 'landed' });
    expect(api.recent[0].event).toBe('task.end');
    expect(api.health.headline).toBe('Queue stopped');
  });

  test('pages render, and documents are served only from the run, by allowed name', async () => {
    const { d } = fixture();
    const get = (p: string, host = '127.0.0.1:7777') => d.fetch(new Request('http://' + host + p));
    expect((await get('/')).status).toBe(200);
    expect(await (await get('/reports')).text()).toContain('Every run');
    expect(await (await get('/report?task=T-1')).text()).toContain('Fixes verified');
    expect(await (await get('/doc?task=T-1&name=plan.md')).text()).toBe('the plan\n');
    for (const p of ['/doc?task=T-1&name=state.json', '/doc?task=T-1&name=../../queue.json', '/doc?task=..%2F..&name=plan.md', '/elsewhere'])
      expect((await get(p)).status).toBe(404);
    expect((await get('/api', 'evil.example:7777')).status).toBe(403);
    expect((await get('/', 'localhost:7777')).status).toBe(200);
  });

  test('numbers from agent-written run files never reach the page as markup', async () => {
    const { R, d } = fixture();
    const evil = '<img src=x onerror=alert(1)>';
    writeFileSync(join(R, 'gate-2.json'), JSON.stringify({ green: false, full: true, seconds: evil, gates: [{ name: 'x', code: 1, seconds: evil, waited: evil }] }));
    writeFileSync(join(R, 'review', 'verdict.json'), JSON.stringify({ ready: false, counts: { critical: evil, important: evil } }));
    writeFileSync(join(R, 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), event: 'run.start' }) + '\n');
    writeFileSync(join(R, '..', '..', 'queue.json'), JSON.stringify({ 'T-1': { status: 'running', attempts: 1, minutes: evil } }));
    const api = JSON.stringify(await d.fetch(new Request('http://127.0.0.1/api')).json());
    expect(api).not.toContain('onerror');
    expect(await (await d.fetch(new Request('http://127.0.0.1/report?task=T-1'))).text()).not.toContain('<img');
  });

  test('insights: time per step, review found and fixed, final check', () => {
    const { R } = fixture();
    const a = analyze(R);
    expect(a.done).toBe(true);
    expect(a.totalMin).toBe(26);
    expect(a.review).toMatchObject({ rounds: 2, raised: 1, fixedVerified: 1, approved: true });
    expect(a.steps.find((s) => s.label === 'Final check by the launcher')?.minutes).toBe(5);
  });

  test('plain words for what the agent is doing, for any stack', () => {
    expect(doing({ name: 'Bash', input: { command: 'bun /x/src/cli.ts gate --task T-1 --fast' } })).toMatch(/quick checks/);
    expect(commandCategory('pytest -q')).toBe('Tests');
    expect(commandCategory('npm run test')).toBe('Tests');
    expect(commandCategory('ruff check .')).toBe('Lint, format and types');
    expect(commandCategory('docker compose up')).toBe('Stack (docker compose)');
  });
});
