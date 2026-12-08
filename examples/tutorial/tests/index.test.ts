import { expect, test } from 'bun:test';
import * as textkit from '../src/index.ts';

test('the library loads', () => {
  expect(typeof textkit).toBe('object');
});
