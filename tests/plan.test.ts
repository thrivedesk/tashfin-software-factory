import { describe, expect, test } from 'bun:test';
import { allowFor, checkPlan, highLenses, landSubject, landedOnBase, nextTask, riskOf } from '../src/plan/plan.ts';
import { commit, tempRepo } from './helpers.ts';

const t = (id: string, deps: string[] = [], extra: any = {}) => ({ id, title: `t ${id}`, deps, problem: 'p', outcome: 'o', acceptance: ['a'], ...extra });
const plan = (tasks: any[], milestones: any[] = []) => checkPlan({ version: 1, milestones, tasks });

describe('plan', () => {
  test('a dependency on a later task is refused', () => {
    expect(() => plan([t('A-1', ['A-2']), t('A-2')])).toThrow(/A-1: depends on A-2, which is not earlier/);
  });
  test('duplicate ids and unknown milestones are refused', () => {
    expect(() => plan([t('A-1'), t('A-1')])).toThrow(/declared twice/);
    expect(() => plan([t('A-1', [], { milestone: 'X' })])).toThrow(/milestone X is not declared/);
  });
  test('a closer must belong to its milestone', () => {
    expect(() => plan([t('A-1')], [{ id: 'M', title: 'm', closer: 'A-1' }])).toThrow(/belongs to no milestone/);
  });
  test('next skips done, deferred and held work and waits for deps', () => {
    const p = plan(
      [t('A-1', [], { deferred: 'later' }), t('A-2'), t('A-3', ['A-2']), t('B-1', [], { milestone: 'H' })],
      [{ id: 'H', title: 'held', held: 'owner' }],
    );
    expect(nextTask(p, new Set())?.id).toBe('A-2');
    expect(nextTask(p, new Set(['A-2']))?.id).toBe('A-3');
    expect(nextTask(p, new Set(['A-2', 'A-3']))).toBeNull();
  });
  test('risk from the task or from review.high_when', () => {
    const review = { normal: ['combined'], high: ['code', 'security'], high_when: ['src/auth/**'] };
    expect(riskOf(t('A-1', [], { files: ['src/auth/login.ts'] }) as any, { review }).tier).toBe('high');
    expect(riskOf(t('A-1', [], { files: ['src/x.ts'] }) as any, { review }).tier).toBe('normal');
    expect(riskOf(t('A-1', [], { risk: 'high' }) as any, { review }).why).toMatch(/plan says/);
    expect(highLenses({ review })).toEqual(['security', 'tests']);
  });
  test('allowFor next picks the first unfinished milestone and every earlier one', () => {
    const p = plan([t('A-1', [], { milestone: 'M1' }), t('B-1', ['A-1'], { milestone: 'M2' }), t('C-1', [], { milestone: 'M3' })], [
      { id: 'M1', title: '1' },
      { id: 'M2', title: '2' },
      { id: 'M3', title: '3' },
    ]);
    expect(allowFor(p, new Set(['A-1']), 'next').ids).toEqual(['B-1']);
    expect(allowFor(p, new Set(), 'M2').ids).toEqual(['A-1', 'B-1']);
  });
  test('land commits on the base branch count as done', () => {
    expect('API-01: Health'.match(landSubject('{id}: {title}'))?.[1]).toBe('API-01');
    expect('feat(API-01): x'.match(landSubject('feat({id}): {title}'))?.[1]).toBe('API-01');
    const root = tempRepo();
    commit(root, { 'a.txt': '1' }, 'API-01: Health endpoints');
    const cfg = { root, land: { mode: 'main' as const, commit: '{id}: {title}', trailer: '' }, project: { name: 'x', default_branch: 'main', rules: 'AGENTS.md' } };
    expect([...landedOnBase(cfg)]).toEqual(['API-01']);
  });
});

import { brief } from '../src/plan/brief.ts';
import { fromObject } from '../src/config/load.ts';
test('the brief carries the plan words, rules and checks', () => {
  const cfg = fromObject({ version: 1, project: { name: 'x' }, checks: [{ name: 'lint', run: 'npm run lint' }] }, '/x');
  const p = plan([t('A-1', [], { acceptance: ['first line', 'second line'], files: ['src/a.ts'] }), t('A-2')]);
  const b = brief(p.tasks[0], p, cfg);
  for (const s of ['## A-1', 'first line', 'second line', 'src/a.ts', '`lint`', 'AGENTS.md', 'Do not start: A-2']) expect(b).toContain(s);
});
