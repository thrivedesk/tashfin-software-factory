/**
 * The optional container sandbox for an agent session (`sandbox:` in tashfin.yaml). The session sees, at the same
 * absolute paths as on the host:
 *   - the task's worktree (read-write) and the repository's git directory (read-write: commits write objects there),
 *   - the run directory (read-write; the agent's home for the session lives in it, so --resume works),
 *   - the lane directory (build caches) and the machine-wide lock directory (read-write),
 *   - Tashfin itself (read-only: the gate runs from it),
 * and nothing else of the host: not the main checkout's working files (where .env files live), not the home
 * directory, not the host's environment beyond the lane's variables and the names in `pass_env`. The launcher still
 * runs the final check and lands outside the container: the sandbox narrows what a session can reach, it does not
 * move the trust boundary (ADR 3).
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Config } from '../config/types.ts';
import { machineDir, TOOL_ROOT } from '../core/paths.ts';
import { sh } from '../core/sh.ts';

export type Wrapped = { argv: string[]; env: Record<string, string> };

/** The git directory every worktree of the repository shares. */
export const gitCommonDir = (wt: string) => resolve(wt, sh(['git', 'rev-parse', '--git-common-dir'], { cwd: wt }).out.trim() || '.git');

/** The runtime command that runs `args` in the sandbox. Pure apart from the host facts passed in. */
export function sandboxArgv(
  sb: NonNullable<Config['sandbox']>,
  o: { args: string[]; cwd: string; run: string; gitDir: string; env: Record<string, string>; hostEnv: Record<string, string | undefined>; uid?: number; gid?: number; socket?: string },
): Wrapped {
  const home = join(o.run, 'sandbox-home');
  const vol = (src: string, dst = src, ro = false) => ['-v', `${src}:${dst}${ro ? ':ro' : ''}`];
  const argv = [...sb.runtime.split(' '), 'run', '--rm', '-i', '--init', '--network', sb.network, '-w', o.cwd];
  if (o.uid !== undefined && o.gid !== undefined) argv.push('--user', `${o.uid}:${o.gid}`);
  argv.push(...vol(o.cwd), ...vol(o.run), ...vol(o.gitDir), ...vol(TOOL_ROOT, TOOL_ROOT, true));
  const lane = o.env.TASHFIN_LANE_DIR;
  if (lane) argv.push(...vol(lane));
  argv.push(...vol(o.env.TASHFIN_MACHINE_DIR ?? machineDir()));
  for (const m of sb.mounts) argv.push(...vol(m.source, m.target ?? m.source, m.readonly !== false));
  if (sb.docker_socket && o.socket) argv.push(...vol(o.socket, '/var/run/docker.sock'));
  const env: Record<string, string> = { ...o.env, HOME: home, TASHFIN_HOME: join(o.run, 'sandbox-state') };
  for (const k of sb.pass_env) if (o.hostEnv[k] !== undefined) env[k] = o.hostEnv[k]!;
  // Values travel in the runtime's environment, not on its command line (where `ps` would show a credential).
  for (const k of Object.keys(env).sort()) argv.push('-e', k);
  argv.push(...sb.extra_args, sb.image, ...o.args);
  return { argv, env: { PATH: o.hostEnv.PATH ?? '/usr/bin:/bin', ...(o.hostEnv.DOCKER_HOST ? { DOCKER_HOST: o.hostEnv.DOCKER_HOST } : {}), ...env } };
}

/** Wraps an agent call for the sandbox when the project configured one; otherwise runs it as it is. */
export function wrap(cfg: Config, args: string[], s: { cwd: string; run: string; env: Record<string, string> }): Wrapped | undefined {
  if (!cfg.sandbox) return undefined;
  mkdirSync(join(s.run, 'sandbox-home'), { recursive: true });
  mkdirSync(join(s.run, 'sandbox-state'), { recursive: true });
  // The host's git config is not in the container: commits keep the identity they would have had outside.
  const ident: Record<string, string> = {};
  for (const [who, key] of [['NAME', 'user.name'], ['EMAIL', 'user.email']] as const) {
    const v = process.env[`GIT_AUTHOR_${who}`] ?? sh(['git', 'config', key], { cwd: s.cwd }).out.trim();
    if (v) ident[`GIT_AUTHOR_${who}`] = ident[`GIT_COMMITTER_${who}`] = process.env[`GIT_COMMITTER_${who}`] ?? v;
    if (v) ident[`GIT_AUTHOR_${who}`] = v;
  }
  const socket = process.env.DOCKER_HOST?.startsWith('unix://') ? process.env.DOCKER_HOST.slice(7) : '/var/run/docker.sock';
  return sandboxArgv(cfg.sandbox, {
    args,
    cwd: s.cwd,
    run: s.run,
    gitDir: gitCommonDir(s.cwd),
    env: { ...ident, ...s.env },
    hostEnv: process.env,
    uid: process.getuid?.(),
    gid: process.getgid?.(),
    socket,
  });
}
