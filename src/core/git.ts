/** Git helpers. The project may have no remote yet: then the default branch itself is the base and landing is local. */
import { GIT_NET_ENV, sh } from './sh.ts';

export const hasRemote = (cwd: string) => sh(['git', 'remote', 'get-url', 'origin'], { cwd }).code === 0;
export const baseRef = (cwd: string, branch: string) => (hasRemote(cwd) ? `origin/${branch}` : branch);
export const refExists = (ref: string, cwd: string) =>
  sh(['git', 'rev-parse', '--verify', '-q', `${ref}^{commit}`], { cwd }).code === 0;
export const headSha = (cwd: string) => sh(['git', 'rev-parse', '--verify', '-q', 'HEAD'], { cwd }).out.trim() || null;

/** Fetch the default branch when there is a remote; a no-op otherwise. */
export function fetchBase(cwd: string, branch: string) {
  if (hasRemote(cwd)) sh(['git', 'fetch', '-q', 'origin', branch], { cwd, env: GIT_NET_ENV, timeoutMs: 120_000, killSignal: 'SIGTERM' });
}

/** The files a branch changed since it left the base (committed), or the working tree's changes plus untracked files. */
export function changedFiles(cwd: string, base: string, committedOnly = true): string[] {
  const mb = sh(['git', 'merge-base', base, 'HEAD'], { cwd }).out.trim();
  if (!mb) return [];
  const files = sh(['git', 'diff', '--name-only', mb, ...(committedOnly ? ['HEAD'] : [])], { cwd }).out.split('\n');
  if (!committedOnly) files.push(...sh(['git', 'ls-files', '--others', '--exclude-standard'], { cwd }).out.split('\n'));
  return [...new Set(files.filter(Boolean))];
}
