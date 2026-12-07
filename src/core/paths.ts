/** Where things are: the project being built, Tashfin's own install, and the state directory outside the repo. */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { sh } from './sh.ts';

/** Tashfin's own checkout (holds plugin/, presets/, schemas/). */
export const TOOL_ROOT = resolve(import.meta.dir, '..', '..');

/** The git top level of `cwd`: the project Tashfin builds. */
export function projectRoot(cwd = process.cwd()): string {
  const r = sh(['git', 'rev-parse', '--show-toplevel'], { cwd });
  if (r.code !== 0) throw new Error(`${cwd} is not inside a git repository; run tashfin from your project's checkout`);
  return r.out.trim();
}

/**
 * Run artifacts, worktrees, lane caches, the queue ledger: never inside the repo. One directory per project name,
 * under `~/.tashfin/projects/` (TASHFIN_HOME overrides the whole path).
 */
export const stateDir = (projectName: string) => process.env.TASHFIN_HOME ?? join(homedir(), '.tashfin', 'projects', projectName);

/** Machine-wide locks shared by every project (one exclusive end-to-end run at a time on this machine). */
export const machineDir = () => process.env.TASHFIN_MACHINE_DIR ?? join(homedir(), '.tashfin', 'machine');
