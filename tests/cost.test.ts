import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sessionCost } from '../src/agent/claude.ts';
import { tempDir } from './helpers.ts';

test('sessionCost: the largest running total of the result lines, partial lines ignored', () => {
  const run = tempDir();
  writeFileSync(
    join(run, 'session.jsonl'),
    [
      JSON.stringify({ type: 'assistant', total_cost_usd: 99 }),
      JSON.stringify({ type: 'result', total_cost_usd: 0.41 }),
      '{"type":"result","total_cost_usd":',
      JSON.stringify({ type: 'result', total_cost_usd: 0.62874 }),
      JSON.stringify({ type: 'result', total_cost_usd: 'x' }),
    ].join('\n') + '\n',
  );
  expect(sessionCost(run)).toBe(0.6287);
});

test('sessionCost: undefined without a session file or a cost', () => {
  const run = tempDir();
  expect(sessionCost(run)).toBeUndefined();
  writeFileSync(join(run, 'session.jsonl'), JSON.stringify({ type: 'result' }) + '\n');
  expect(sessionCost(run)).toBeUndefined();
});
