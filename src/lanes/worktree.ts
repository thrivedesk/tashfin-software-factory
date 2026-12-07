/** One git worktree per task, on `feat/<id>`, outside the repository. */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { GIT_NET_ENV, must, sh } from '../core/sh.ts';

export const branchOf = (id: string) => `feat/${id.toLowerCase()}`;
export const worktreeOf = (state: string, id: string) => join(state, 'worktrees', id);

/**
 * The task's worktree, made when missing: from the existing local branch, else a branch an earlier attempt pushed,
 * else the base. Returns the commits it already holds beyond the base (an earlier attempt's work).
 */
export function ensureWorktree(o: { root: string; state: string; id: string; base: string; remote: boolean }): { wt: string; branch: string; ahead: string } {
  const branch = branchOf(o.id);
  const wt = worktreeOf(o.state, o.id);
  if (!existsSync(wt)) {
    mkdirSync(join(o.state, 'worktrees'), { recursive: true });
    sh(['git', 'worktree', 'prune'], { cwd: o.root });
    const exists = sh(['git', 'rev-parse', '--verify', '-q', branch], { cwd: o.root }).code === 0;
    const pushed = o.remote && !exists && sh(['git', 'fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd: o.root, env: GIT_NET_ENV, timeoutMs: 120_000 }).code === 0;
    must(exists ? ['git', 'worktree', 'add', '-q', wt, branch] : ['git', 'worktree', 'add', '-q', '-b', branch, wt, pushed ? `origin/${branch}` : o.base], { cwd: o.root });
  }
  const ahead = sh(['git', 'log', '--oneline', `${o.base}..HEAD`], { cwd: wt }).out.trim();
  // A worktree an earlier attempt left with nothing of its own starts from the current base.
  if (!ahead && !sh(['git', 'status', '--porcelain'], { cwd: wt }).out.trim()) sh(['git', 'merge', '--ff-only', '-q', o.base], { cwd: wt });
  return { wt, branch, ahead };
}

export function removeWorktree(root: string, wt: string, branch: string) {
  sh(['git', 'worktree', 'remove', '--force', wt], { cwd: root });
  sh(['git', 'branch', '-D', branch], { cwd: root });
}
