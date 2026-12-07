import { expect, test } from 'bun:test';
import { resetWait, runSettings } from '../src/agent/claude.ts';
import { fromObject } from '../src/config/load.ts';

test('usage-limit waits', () => {
  const now = new Date(2026, 11, 7, 13, 0, 0);
  expect(resetWait('all fine', now)).toBeUndefined();
  expect(resetWait('You hit your session limit · resets 3pm', now)).toBe(2 * 3600_000 + 2 * 60_000);
  expect(resetWait('usage limit reached, resets 1:30pm', now)).toBe(32 * 60_000);
  expect(resetWait('weekly usage limit · resets Dec 9 at 3pm', now)).toBe(30 * 60_000);
  expect(resetWait('API overloaded', now)).toBe(15 * 60_000);
});

test('secrets are denied to the agent', () => {
  const s = runSettings(fromObject({ version: 1, project: { name: 'x' }, guard: { secrets: ['config/prod.key'] } }, '/x'));
  expect(s.permissions.deny).toContain('Read(**/.env)');
  expect(s.permissions.deny).toContain('Read(./config/prod.key)');
  expect(s.permissions.deny).toContain('Edit(**/*.pem)');
});
