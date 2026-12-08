/** Where things are: the project being built, Tashfin's own install, and the state directory outside the repo. */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { sh } from './sh.ts';

/** Tashfin's own checkout (holds plugin/, presets/, schemas/). */
export const TOOL_ROOT = resolve(import.meta.dir, '..', '..');

/** The CLI's entry file, inside Tashfin's install (a checkout or a global package). */
export const CLI_PATH = join(TOOL_ROOT, 'src', 'cli.ts');

/**
 * The command line that runs this CLI again: the Bun running now (`process.execPath`), so nothing depends on a `bun`
 * found on PATH. Inside the sandbox container the host's Bun is not there: `inContainer` uses the image's `bun`.
 */
export const selfCommand = (inContainer = false): string[] => [inContainer ? 'bun' : process.execPath, CLI_PATH];

/** One argument quoted for a POSIX shell (left bare when it holds only safe characters, so logs stay readable). */
export const shq = (s: string) => /^[A-Za-z0-9_\/.,:@%+=-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`;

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
