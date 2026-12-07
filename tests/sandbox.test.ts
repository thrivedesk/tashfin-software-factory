import { describe, expect, test } from 'bun:test';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { adminChanged, adminFacts, restoreAdmin } from '../src/agent/sandbox.ts';
import { must } from '../src/core/sh.ts';
import { tempDir, tempRepo } from './helpers.ts';

/** A real worktree, so its .git file and admin folder are what git writes. */
function worktree() {
  const root = tempRepo({ 'README.md': '# x\n' });
  const wt = join(tempDir(), 'wt');
  must(['git', 'worktree', 'add', '-q', wt, '-b', 'T-1'], { cwd: root });
  return { wt, admin: must(['git', 'rev-parse', '--absolute-git-dir'], { cwd: wt }) };
}

describe('git admin files around a sandboxed command', () => {
  test('a large file of the same size but other bytes counts as a change', () => {
    const { wt, admin } = worktree();
    writeFileSync(join(admin, 'config.worktree'), 'a'.repeat(100_000));
    const before = adminFacts(wt);
    expect(adminChanged(before)).toBe(false);
    writeFileSync(join(admin, 'config.worktree'), `${'a'.repeat(99_999)}b`);
    expect(adminChanged(before)).toBe(true);
  });

  test('restoring leaves what it cannot rewrite, and puts back the small files', () => {
    const { wt, admin } = worktree();
    writeFileSync(join(admin, 'config.worktree'), `[core]\n${'#'.repeat(100_000)}\n`);
    const before = adminFacts(wt);
    writeFileSync(join(admin, 'commondir'), '/tmp/elsewhere\n');
    writeFileSync(join(admin, 'config.worktree'), 'changed');
    expect(adminChanged(before)).toBe(true);
    restoreAdmin(before);
    expect(readFileSync(join(admin, 'commondir'), 'utf8')).not.toContain('elsewhere');
    // Not deleted: the large file stays as it is now (the run ends with nothing landed).
    expect(readFileSync(join(admin, 'config.worktree'), 'utf8')).toBe('changed');
  });

  test('a file that cannot be read counts as a change instead of throwing', () => {
    const { wt, admin } = worktree();
    const before = adminFacts(wt);
    chmodSync(join(admin, 'commondir'), 0o000);
    try {
      expect(adminChanged(before)).toBe(process.getuid?.() === 0 ? false : true);
    } finally {
      chmodSync(join(admin, 'commondir'), 0o644);
    }
  });
});
