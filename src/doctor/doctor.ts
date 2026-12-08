/**
 * `tashfin doctor`: is this machine ready to build, and is this project ready to be built? One line per probe, with
 * the command that fixes a failure. Every probe runs with stdin closed and a time limit, so a tool that waits for
 * input or hangs is reported, never waited on.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE, loadConfig } from '../config/load.ts';
import type { Config } from '../config/types.ts';
import { freeGb } from '../core/host.ts';
import { loadPlan } from '../plan/plan.ts';

export type DoctorLine = { status: 'ok' | 'warn' | 'fail'; name: string; detail: string; fix?: string };
export type DoctorOptions = { env?: Record<string, string | undefined>; timeoutMs?: number; bunVersion?: string };

const MIN_BUN = '1.3.0';
const newer = (a: string, b: string) => {
  const pa = a.split(/[.-]/).map(Number);
  const pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return true;
};

type Probe = { code: number; out: string; timedOut: boolean; missing: boolean };

export async function doctor(cwd: string, o: DoctorOptions = {}): Promise<{ lines: DoctorLine[]; ok: boolean }> {
  const env = { ...process.env, ...o.env } as Record<string, string>;
  const limit = o.timeoutMs ?? 10_000;
  const secs = Math.round(limit / 1000);
  const lines: DoctorLine[] = [];
  const add = (l: DoctorLine) => lines.push(l);

  const run = (cmd: string[], dir = cwd): Probe => {
    const bin = Bun.which(cmd[0], { PATH: env.PATH ?? '' });
    if (!bin) return { code: 127, out: '', timedOut: false, missing: true };
    const started = Date.now();
    const r = Bun.spawnSync([bin, ...cmd.slice(1)], { cwd: dir, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: limit, killSignal: 'SIGKILL' });
    const timedOut = r.exitCode === null && Date.now() - started >= limit - 100;
    return { code: r.exitCode ?? 124, out: (r.stdout.toString() + r.stderr.toString()).trim(), timedOut, missing: false };
  };
  const firstLine = (s: string) => s.split('\n')[0]?.trim() ?? '';
  const oneLine = (e: unknown) => (e as Error).message.split('\n').map((l) => l.trim()).filter(Boolean).join(' ');

  // The machine.
  const bun = o.bunVersion ?? Bun.version;
  add(newer(bun, MIN_BUN) ? { status: 'ok', name: 'bun', detail: bun } : { status: 'fail', name: 'bun', detail: `${bun} is older than ${MIN_BUN}`, fix: 'bun upgrade' });

  const git = run(['git', '--version']);
  add(git.missing ? { status: 'fail', name: 'git', detail: 'not found on PATH', fix: 'install git: https://git-scm.com/downloads' } : { status: 'ok', name: 'git', detail: firstLine(git.out) });

  // The project, when there is one: it may name another agent command, a sandbox, pull requests.
  const top = git.missing ? undefined : run(['git', 'rev-parse', '--show-toplevel']);
  const root = top && top.code === 0 ? top.out.split('\n')[0].trim() : undefined;
  let cfg: Config | undefined;
  if (root && existsSync(join(root, CONFIG_FILE))) {
    try {
      cfg = loadConfig(root);
      add({ status: 'ok', name: CONFIG_FILE, detail: `project ${cfg.project.name}, preset ${cfg.preset}, ${cfg.checks.length} check(s), lands by ${cfg.land.mode}` });
    } catch (e) {
      add({ status: 'fail', name: CONFIG_FILE, detail: oneLine(e), fix: 'fix the key it names (docs/design/configuration.md)' });
    }
  }

  const agentCmd = (cfg?.agent.command ?? 'claude').split(/\s+/)[0];
  const agent = run([agentCmd, '--version']);
  if (agent.missing) add({ status: 'fail', name: agentCmd, detail: 'not found on PATH', fix: agentCmd === 'claude' ? 'install Claude Code: https://docs.claude.com/en/docs/claude-code/setup, then run `claude` once to sign in' : `install ${agentCmd}` });
  else if (agent.timedOut) add({ status: 'fail', name: agentCmd, detail: `did not answer in ${secs} s`, fix: `run \`${agentCmd} --version\` yourself and see what it waits for` });
  else if (agent.code !== 0) add({ status: 'fail', name: agentCmd, detail: `--version exited ${agent.code}: ${firstLine(agent.out)}`, fix: `run \`${agentCmd} --version\` yourself` });
  else add({ status: 'ok', name: agentCmd, detail: firstLine(agent.out) });

  if (!root) {
    add({ status: 'warn', name: 'project', detail: 'not inside a git repository: only the machine was checked', fix: 'run `tashfin doctor` in your project' });
    return { lines, ok: !lines.some((l) => l.status === 'fail') };
  }
  if (!existsSync(join(root, CONFIG_FILE))) {
    add({ status: 'warn', name: CONFIG_FILE, detail: `none in ${root}`, fix: 'tashfin init (or tashfin init --example tutorial to try it)' });
    return { lines, ok: !lines.some((l) => l.status === 'fail') };
  }
  if (!cfg) return { lines, ok: false };

  try {
    const plan = loadPlan(cfg);
    add({ status: 'ok', name: 'plan', detail: `${cfg.plan.tasks}: ${plan.tasks.length} task(s) in ${plan.milestones.length} milestone(s)` });
  } catch (e) {
    add({ status: 'fail', name: 'plan', detail: oneLine(e), fix: 'tashfin plan check, then fix what it names (docs/writing-tasks.md)' });
  }

  const branch = cfg.project.default_branch;
  const hasBranch = run(['git', 'rev-parse', '--verify', '-q', `refs/heads/${branch}`], root).code === 0;
  add(hasBranch ? { status: 'ok', name: 'branch', detail: `${branch} exists` } : { status: 'fail', name: 'branch', detail: `no local branch ${branch} (project.default_branch)`, fix: `commit on ${branch}, or set project.default_branch` });

  const remote = run(['git', 'remote', 'get-url', 'origin'], root).code === 0;
  if (cfg.land.mode === 'pr') {
    if (!remote) add({ status: 'fail', name: 'landing', detail: 'land.mode is pr but the repository has no origin remote', fix: 'add a remote (git remote add origin …), or set land.mode: main to land on the local main' });
    else {
      const gh = run(['gh', 'auth', 'status']);
      if (gh.missing) add({ status: 'fail', name: 'gh', detail: 'not found on PATH; pull requests need it', fix: 'install the GitHub CLI: https://cli.github.com, then gh auth login' });
      else if (gh.timedOut) add({ status: 'fail', name: 'gh', detail: `did not answer in ${secs} s`, fix: 'gh auth status' });
      else if (gh.code !== 0) add({ status: 'fail', name: 'gh', detail: 'not signed in', fix: 'gh auth login' });
      else add({ status: 'ok', name: 'gh', detail: 'signed in; tasks land as pull requests' });
    }
  } else add({ status: 'ok', name: 'landing', detail: cfg.land.mode === 'main' ? `tasks land on ${branch}${remote ? ' and are pushed' : ' (local only)'}` : 'tasks stay on their branches' });

  if (cfg.sandbox || cfg.services.compose) {
    const runtime = (cfg.sandbox?.runtime ?? 'docker').split(' ')[0];
    const why = cfg.sandbox ? 'the sandbox' : 'services.compose';
    const d = run([runtime, 'info']);
    if (d.missing) add({ status: 'fail', name: runtime, detail: `not found on PATH; ${why} needs it`, fix: `install ${runtime}` });
    else if (d.timedOut || d.code !== 0) add({ status: 'fail', name: runtime, detail: `${runtime} info ${d.timedOut ? `did not answer in ${secs} s` : `exited ${d.code}`}; ${why} needs it`, fix: `start the ${runtime} daemon` });
    else add({ status: 'ok', name: runtime, detail: `answering (${why})` });
  }

  const free = freeGb(root);
  const min = cfg.lanes.disk.min_free_gb;
  add(free >= min ? { status: 'ok', name: 'disk', detail: `${free.toFixed(0)} GB free` } : { status: 'warn', name: 'disk', detail: `${free.toFixed(1)} GB free, under lanes.disk.min_free_gb (${min}); lanes will wait for space`, fix: 'free some space, or lower lanes.disk.min_free_gb' });

  return { lines, ok: !lines.some((l) => l.status === 'fail') };
}

export function doctorText(lines: DoctorLine[]): string[] {
  const width = Math.max(...lines.map((l) => l.name.length));
  const out: string[] = [];
  for (const l of lines) {
    out.push(`${l.status.padEnd(4)} ${l.name.padEnd(width)}  ${l.detail}`);
    if (l.fix && l.status !== 'ok') out.push(`     ${' '.repeat(width)}  → ${l.fix}`);
  }
  return out;
}
