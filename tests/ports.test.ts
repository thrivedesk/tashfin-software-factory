import { beforeAll, expect, test } from 'bun:test';
import { claimBlock, claimFreeBlock, claimHolder, releaseBlock } from '../src/lanes/ports.ts';
import { tempDir } from './helpers.ts';

beforeAll(() => {
  process.env.TASHFIN_MACHINE_DIR = tempDir();
});

test('two claims of the same moment get different blocks', () => {
  const a = claimFreeBlock({ from: 41000, block: 10, busy: () => false });
  const b = claimFreeBlock({ from: 41000, block: 10, busy: () => false });
  expect(a).toBe(41000);
  expect(b).toBe(41010);
  releaseBlock(a);
  releaseBlock(b);
});

test('a dead holder loses its claim; a live other holder keeps it', () => {
  expect(claimBlock(42000, 999_999)).toBe(true); // a pid nobody has
  expect(claimHolder(42000)).toBe(0);
  expect(claimBlock(42010, process.ppid)).toBe(true); // our parent: alive
  expect(claimBlock(42010)).toBe(false);
  expect(claimFreeBlock({ from: 42010, block: 10, skip: [42020], busy: () => false })).toBe(42030);
});
