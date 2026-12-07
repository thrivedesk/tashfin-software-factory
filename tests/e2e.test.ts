import { describe, expect, test } from 'bun:test';
import { related, selectE2e } from '../src/e2e/select.ts';
import { tempDir, tempRepo } from './helpers.ts';

const map = {
  always: ['smoke.spec.ts'],
  none: ['docs/**'],
  all: ['compose.yaml'],
  paths: [{ files: ['src/billing/**'], specs: ['billing.spec.ts'] }],
  keywords: { login: ['login.spec.ts'] },
  core: ['home.spec.ts'],
};

describe('e2e selection', () => {
  test('rules apply in order', () => {
    expect(related(['docs/a.md'], map).scope).toBe('none');
    expect(related(['e2e/x.spec.ts'], map, 'e2e').specs).toEqual(['smoke.spec.ts', 'x.spec.ts']);
    expect(related(['compose.yaml'], map).scope).toBe('all');
    expect(related(['src/billing/a.ts'], map).specs).toEqual(['billing.spec.ts', 'smoke.spec.ts']);
    expect(related(['src/pages/logins.tsx'], map).specs).toEqual(['login.spec.ts', 'smoke.spec.ts']);
    expect(related(['src/other.ts'], map).specs).toEqual(['home.spec.ts', 'smoke.spec.ts']);
  });
  test('a closer and a missing full-run record select every spec', () => {
    const root = tempRepo();
    const e2e = { run: 'x', spec_suffix: '.spec.ts', full_every: 5, full_on_milestone_close: true, exclusive: true, timeout_s: 60 };
    const cfg = { root, e2e };
    expect(selectE2e({ cfg, base: 'main', files: [], state: tempDir(), task: 'M-1', closer: true }).why[0]).toMatch(/closes its milestone/);
    expect(selectE2e({ cfg, base: 'main', files: [], state: tempDir() }).why[0]).toMatch(/no full e2e run recorded/);
  });
});
