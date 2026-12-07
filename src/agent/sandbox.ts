/**
 * The optional container sandbox (`sandbox:` in tashfin.yaml) for a task's agent session and for the launcher's final
 * check. Inside, at the same absolute paths as on the host:
 *   - the task's worktree (read-write);
 *   - the repository's git directory read-only, with only what a commit writes made writable: `objects`, `refs`,
 *     `logs` and this worktree's own admin directory. Hooks, config and `info` stay read-only, so nothing the session
 *     does can make a later git command on the host run its code;
 *   - the run directory (read-write; the session's home lives in it, so --resume works);
 *   - the lane directory (build caches) and the machine-wide lock directory (read-write);
 *   - Tashfin itself (read-only: the gate runs from it).
 * The container's environment travels in an env file written in a directory the container cannot see; the runtime
 * itself runs with the host's own environment (its config and credential helpers are never under the container's
 * control). Not inside: the home directory, the main checkout's working files (where .env files live), and every
 * host variable but the lane's, the git identity and `pass_env`.
 *
 * What it does not do: a hostile session can still write a test that lies about its result inside the container. The
 * sandbox keeps the agent's code off the host and away from secrets; landing as a pull request keeps a person in the
 * loop (docs/sandbox.md).
 */
import { createHash } from 'node:crypto';
import { chmodSync, closeSync, constants, fstatSync, openSync, readSync, existsSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Config } from '../config/types.ts';
import { machineDir, TOOL_ROOT } from '../core/paths.ts';
import { sh } from '../core/sh.ts';

export type Wrapped = { argv: string[]; env: Record<string, string>; envFile: string; vars: Record<string, string>; cleanup: () => void };

const gitPath = (wt: string, what: '--git-common-dir' | '--git-dir') => resolve(wt, sh(['git', 'rev-parse', what], { cwd: wt }).out.trim() || '.git');
/** The git directory every worktree of the repository shares. */
export const gitCommonDir = (wt: string) => gitPath(wt, '--git-common-dir');
/** This worktree's own admin directory (its HEAD and index). */
export const worktreeAdminDir = (wt: string) => gitPath(wt, '--git-dir');

/** The runtime command line. Pure apart from the facts passed in. */
export function sandboxArgv(
  sb: NonNullable<Config['sandbox']>,
  o: { args: string[]; cwd: string; run: string; gitDir: string; adminDir: string; envFile: string; gitReadOnly?: boolean; lane?: string; machine: string; roFiles?: [string, string][]; uid?: number; gid?: number; socket?: string },
): string[] {
  const vol = (src: string, dst = src, ro = false) => ['-v', `${src}:${dst}${ro ? ':ro' : ''}`];
  const argv = [...sb.runtime.split(' '), 'run', '--rm', '-i', '--init', '--network', sb.network, '-w', o.cwd, '--env-file', o.envFile];
  if (o.uid !== undefined && o.gid !== undefined) argv.push('--user', `${o.uid}:${o.gid}`);
  argv.push(...vol(o.cwd), ...vol(o.run));
  argv.push(...vol(o.gitDir, o.gitDir, true));
  if (!o.gitReadOnly) {
    for (const d of ['objects', 'refs', 'logs']) argv.push(...vol(join(o.gitDir, d)));
    if (o.adminDir !== o.gitDir) argv.push(...vol(o.adminDir));
  }
  argv.push(...vol(TOOL_ROOT, TOOL_ROOT, true));
  if (o.lane) argv.push(...vol(o.lane));
  argv.push(...vol(o.machine));
  for (const [src, dst] of o.roFiles ?? []) argv.push(...vol(src, dst, true));
  for (const m of sb.mounts) argv.push(...vol(m.source.replace(/^~(?=\/)/, process.env.HOME ?? '~'), m.target ?? m.source, m.readonly !== false));
  if (sb.docker_socket && o.socket) argv.push(...vol(o.socket, '/var/run/docker.sock'));
  argv.push(...sb.extra_args, sb.image, ...o.args);
  return argv;
}

/** The container's variables: the session's, a home and state inside the run directory, the git identity, pass_env. */
export function sandboxVars(sb: NonNullable<Config['sandbox']>, o: { run: string; env: Record<string, string>; ident: Record<string, string>; hostEnv: Record<string, string | undefined> }) {
  const vars: Record<string, string> = { ...o.ident, ...o.env, HOME: join(o.run, 'sandbox-home'), TASHFIN_HOME: join(o.run, 'sandbox-state') };
  for (const k of sb.pass_env) if (o.hostEnv[k] !== undefined) vars[k] = o.hostEnv[k]!;
  return vars;
}

/** An env file: one KEY=value a line. A value with a line break cannot be written and is refused by name. */
export function envFileText(vars: Record<string, string>): string {
  const bad = Object.entries(vars).filter(([, v]) => /[\r\n]/.test(v)).map(([k]) => k);
  if (bad.length) throw new Error(`sandbox: these variables hold a line break and cannot be passed to the container: ${bad.join(', ')}`);
  return Object.keys(vars).sort().map((k) => `${k}=${vars[k]}`).join('\n') + '\n';
}

function identity(cwd: string): Record<string, string> {
  const ident: Record<string, string> = {};
  for (const [who, key] of [['NAME', 'user.name'], ['EMAIL', 'user.email']] as const) {
    const author = process.env[`GIT_AUTHOR_${who}`] ?? sh(['git', 'config', key], { cwd }).out.trim();
    const committer = process.env[`GIT_COMMITTER_${who}`] ?? author;
    if (author) ident[`GIT_AUTHOR_${who}`] = author;
    if (committer) ident[`GIT_COMMITTER_${who}`] = committer;
  }
  return ident;
}

let calls = 0;
/** Wraps a command for the sandbox when the project configured one; otherwise undefined (run it as it is). */
export function wrap(cfg: Config, args: string[], s: { cwd: string; run: string; env: Record<string, string>; roFiles?: [string, string][]; gitReadOnly?: boolean }): Wrapped | undefined {
  const sb = cfg.sandbox;
  if (!sb) return undefined;
  for (const d of ['sandbox-home', 'sandbox-state']) mkdirSync(join(s.run, d), { recursive: true });
  const gitDir = gitCommonDir(s.cwd);
  for (const d of ['objects', 'refs', 'logs']) mkdirSync(join(gitDir, d), { recursive: true });
  // Outside every mount: the run directory's parent's parent is the state directory, which the container never sees.
  const dir = join(dirname(dirname(s.run)), 'sandbox-env');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const envFile = join(dir, `${basename(s.run)}-${process.pid}-${++calls}.env`);
  const vars = sandboxVars(sb, { run: s.run, env: s.env, ident: identity(s.cwd), hostEnv: process.env });
  writeFileSync(envFile, envFileText(vars), { mode: 0o600 });
  chmodSync(envFile, 0o600);
  const socket = process.env.DOCKER_HOST?.startsWith('unix://') ? process.env.DOCKER_HOST.slice(7) : '/var/run/docker.sock';
  const argv = sandboxArgv(sb, {
    args,
    cwd: s.cwd,
    run: s.run,
    gitDir,
    adminDir: worktreeAdminDir(s.cwd),
    envFile,
    gitReadOnly: s.gitReadOnly,
    lane: s.env.TASHFIN_LANE_DIR,
    machine: s.env.TASHFIN_MACHINE_DIR ?? machineDir(),
    roFiles: s.roFiles?.filter(([src]) => existsSync(src)),
    uid: process.getuid?.(),
    gid: process.getgid?.(),
    socket,
  });
  return { argv, env: { ...process.env } as Record<string, string>, envFile, vars, cleanup: () => rmSync(envFile, { force: true }) };
}

/**
 * What git on the host trusts about a worktree: its `.git` file (which names the admin directory) and, in the admin
 * directory, `commondir`, `gitdir` and `config.worktree`. Each as its kind (`none`, `file`, `symlink`, `dir`) and, for
 * a file, its content. Recorded before a sandboxed command from paths found while nothing untrusted had run, and
 * compared after it from the same paths (never re-derived through the possibly changed `.git` file).
 */
export type AdminFacts = { paths: string[]; state: string };
const TRUSTED = ['commondir', 'gitdir', 'config.worktree'];
const MAX_ADMIN_BYTES = 64 * 1024;
/**
 * A regular file's content (small) or SHA-256 (large), read through one descriptor that follows no link and never
 * blocks on a pipe, so a file swapped after lstat cannot hang or mislead the check.
 */
function readTrusted(p: string): [string, string] {
  const fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) return ['other', `${st.mode}:${st.dev}:${st.ino}:${st.mtimeMs}`];
    const h = createHash('sha256');
    const chunks: Buffer[] = [];
    const buf = Buffer.alloc(1 << 20);
    let total = 0;
    for (let n; (n = readSync(fd, buf)) > 0; ) {
      h.update(buf.subarray(0, n));
      total += n;
      if (total <= MAX_ADMIN_BYTES) chunks.push(Buffer.from(buf.subarray(0, n)));
    }
    return total > MAX_ADMIN_BYTES ? ['large', h.digest('hex')] : ['file', Buffer.concat(chunks).toString('utf8')];
  } finally {
    closeSync(fd);
  }
}
function factsOf(paths: string[]): string {
  return JSON.stringify(
    paths.map((p) => {
      let st;
      try {
        st = lstatSync(p);
      } catch {
        return [p, 'none'];
      }
      // Never throws: a path that cannot be read (changed under us, no permission) is recorded as such, which
      // differs from what git wrote, so it counts as a change and goes through the tamper path.
      try {
        if (st.isSymbolicLink()) return [p, 'symlink', readlinkSync(p)];
        if (st.isDirectory()) return [p, 'dir'];
        // A pipe, socket or device is never read (it would block the launcher): recorded by its identity.
        if (!st.isFile()) return [p, 'other', `${st.mode}:${st.dev}:${st.ino}:${st.mtimeMs}`];
        return [p, ...readTrusted(p)];
      } catch (e) {
        return [p, 'unreadable', String((e as NodeJS.ErrnoException).code ?? e)];
      }
    }),
  );
}
export function adminFacts(wt: string): AdminFacts {
  const admin = worktreeAdminDir(wt);
  const paths = [join(wt, '.git'), ...TRUSTED.map((f) => join(admin, f))];
  return { paths, state: factsOf(paths) };
}
export const adminChanged = (before: AdminFacts) => factsOf(before.paths) !== before.state;

/** Puts back what adminFacts recorded: each path removed first (a planted symlink is never followed), then rewritten. */
export function restoreAdmin(before: AdminFacts) {
  for (const [p, kind, content] of JSON.parse(before.state) as [string, string, string?][]) {
    // What was not a small file, a link or a folder before cannot be rewritten: leave it rather than delete it.
    // The run ends with nothing landed either way.
    if (kind === 'large' || kind === 'other' || kind === 'unreadable') continue;
    rmSync(p, { recursive: true, force: true });
    if (kind === 'file') writeFileSync(p, content ?? '', { flag: 'wx' });
    else if (kind === 'symlink') symlinkSync(content!, p);
    else if (kind === 'dir') mkdirSync(p);
  }
}

/**
 * Git on the host never runs a hook or fsmonitor while a sandboxed task runs: belt and braces over the read-only git
 * directory. Applies to every git command this process and its children start.
 */
export function hardenHostGit(env: NodeJS.ProcessEnv = process.env) {
  if (env.TASHFIN_GIT_HARDENED) return;
  env.TASHFIN_GIT_HARDENED = '1';
  const n = Number(env.GIT_CONFIG_COUNT ?? 0) || 0;
  const add: [string, string][] = [['core.hooksPath', '/dev/null'], ['core.fsmonitor', 'false']];
  add.forEach(([k, v], i) => {
    env[`GIT_CONFIG_KEY_${n + i}`] = k;
    env[`GIT_CONFIG_VALUE_${n + i}`] = v;
  });
  env.GIT_CONFIG_COUNT = String(n + add.length);
}

