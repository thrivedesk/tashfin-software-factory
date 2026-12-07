/**
 * `tashfin start`: the queue and the dashboard in the background, one command, then the link. `tashfin status`: one
 * line (or JSON) an agent or a person can poll while they wait. `tashfin stop`: the queue stops; the dashboard stays
 * so the result can still be read (`--all` stops it too).
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readJsonl } from '../core/fsx.ts';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { keepAwakePrefix } from '../core/host.ts';
import { TOOL_ROOT } from '../core/paths.ts';
import { aliveAs, sh, sleep } from '../core/sh.ts';
import { createDashboard } from '../dashboard/dashboard.ts';
import { control, QUEUE_NEEDLE } from '../queue/queue.ts';

export const DASHBOARD_NEEDLE = 'src/cli.ts dashboard';
const CLI = join(TOOL_ROOT, 'src', 'cli.ts');
const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
const pidAt = (f: string) => Number(existsSync(f) ? readFileSync(f, 'utf8') : 0) || undefined;

/** Starts `bun cli.ts <args>` detached from this process, output appended to `out`; returns its pid. */
function background(args: string[], out: string, cwd: string, env: Record<string, string> = {}): number {
  const cmd = `nohup ${keepAwakePrefix()}bun ${q(CLI)} ${args.map(q).join(' ')} >> ${q(out)} 2>&1 < /dev/null & echo $!`;
  return Number(sh(['bash', '-c', cmd], { cwd, env: { ...process.env, ...env } as Record<string, string> }).out.trim());
}

export type StartOptions = { port?: number; lanes?: number; land?: string; thorough?: boolean; only?: string[]; noDashboard?: boolean; wait?: number };

export async function start(cfg: Config, state: string, o: StartOptions = {}): Promise<{ lines: string[]; code: number }> {
  const lines: string[] = [];
  const port = o.port ?? Number(process.env.TASHFIN_DASHBOARD_PORT ?? 7777);
  const qpid = pidAt(join(state, 'queue.pid'));
  if (qpid && aliveAs(qpid, QUEUE_NEEDLE)) lines.push(`queue: already running (pid ${qpid})`);
  else {
    const args = ['queue'];
    if (o.lanes) args.push('--lanes', String(o.lanes));
    if (o.land) args.push('--land', o.land);
    if (o.only?.length) args.push('--only', o.only.join(','));
    if (o.thorough) args.push('--thorough');
    const out = join(state, 'queue.out');
    const from = existsSync(out) ? statSync(out).size : 0;
    const at = new Date().toISOString();
    const pid = background(args, out, cfg.root);
    // The queue refuses to start on a bad plan or config: give it a moment and report that rather than a false start.
    await sleep(o.wait ?? 3000);
    if (!aliveAs(pid, QUEUE_NEEDLE)) {
      const ended = readJsonl(join(state, 'queue.log')).some((e: any) => e.event === 'queue.end' && String(e.at) >= at);
      const tail = existsSync(out) ? readFileSync(out, 'utf8').slice(from).trim().split('\n').slice(-8).join('\n') : '';
      if (!ended) return { lines: [...lines, `queue: did not start (pid ${pid} exited). Its output:`, tail], code: 1 };
      lines.push('queue: started and already finished (nothing more it can start)');
    } else lines.push(`queue: started (pid ${pid}); log ${out}`);
  }
  if (!o.noDashboard) {
    const dfile = join(state, 'dashboard.pid');
    const dpid = pidAt(dfile);
    if (dpid && aliveAs(dpid, DASHBOARD_NEEDLE)) lines.push(`dashboard: already running (pid ${dpid})`);
    else {
      const pid = background(['dashboard', '--port', String(port)], join(state, 'dashboard.out'), cfg.root);
      writeFileSync(dfile, String(pid));
      lines.push(`dashboard: started (pid ${pid})`);
    }
    lines.push(`open http://127.0.0.1:${port}`);
  }
  lines.push('check progress: tashfin status   ·   pause: tashfin queue --pause   ·   stop: tashfin stop');
  return { lines, code: 0 };
}

export function stop(state: string, all = false): string[] {
  const out = control(state, 'stop');
  if (all) {
    const dpid = pidAt(join(state, 'dashboard.pid'));
    if (dpid && aliveAs(dpid, DASHBOARD_NEEDLE)) {
      process.kill(dpid, 'SIGTERM');
      out.push(`stopped the dashboard (pid ${dpid})`);
    }
  }
  return out;
}

export type Status = {
  state: 'completed' | 'finished' | 'running' | 'stopped';
  headline: string;
  done: number;
  total: number;
  running: { id: string; title: string; step?: string }[];
  needsYou: string[];
  dashboard?: string;
};

/** What the build is doing, from the same snapshot the dashboard draws. */
export function status(cfg: Config, state: string, port = Number(process.env.TASHFIN_DASHBOARD_PORT ?? 7777)): Status {
  const s: any = createDashboard(cfg, state).snapshot();
  const h = s.health ?? {};
  const dpid = pidAt(join(state, 'dashboard.pid'));
  return {
    state: h.completed ? 'completed' : h.needsYou?.length && !s.alive ? 'finished' : s.alive ? 'running' : 'stopped',
    headline: String(h.headline ?? ''),
    done: s.done,
    total: s.total,
    running: (s.runs ?? []).map((r: any) => ({ id: r.id, title: r.title, step: r.run?.steps?.[r.run?.active]?.label })),
    needsYou: h.needsYou ?? [],
    dashboard: dpid && aliveAs(dpid, DASHBOARD_NEEDLE) ? `http://127.0.0.1:${port}` : undefined,
  };
}

export function statusText(s: Status): string {
  const lines = [`${s.headline} · ${s.done}/${s.total} landed`];
  for (const r of s.running) lines.push(`  building ${r.id} ${r.title}${r.step ? ` (${r.step})` : ''}`);
  if (s.needsYou.length) lines.push(`  needs you: ${s.needsYou.join(', ')} (see the report: tashfin runs <ID>)`);
  if (s.dashboard) lines.push(`  dashboard: ${s.dashboard}`);
  return lines.join('\n');
}

/** Exit codes for `tashfin status`: 0 completed, 10 running, 11 finished with tasks needing you, 12 stopped. */
export const STATUS_CODE: Record<Status['state'], number> = { completed: 0, running: 10, finished: 11, stopped: 12 };

/**
 * Blocks until the build is no longer running (or `timeoutMin` passes), printing a line whenever the headline or the
 * landed count changes; returns the final status. Meant for an agent to run in the background and be woken by.
 */
export async function waitFor(cfg: Config, state: string, o: { everyMs?: number; timeoutMin?: number; print?: (l: string) => void } = {}): Promise<Status> {
  const every = o.everyMs ?? Number(process.env.TASHFIN_WAIT_MS ?? 30_000);
  const until = o.timeoutMin ? Date.now() + o.timeoutMin * 60_000 : Infinity;
  const print = o.print ?? ((l: string) => console.log(l));
  let last = '';
  let missed = 0;
  for (;;) {
    const s = status(cfg, state);
    const line = `${new Date().toISOString().slice(11, 16)} ${s.headline} · ${s.done}/${s.total} landed${s.running.length ? ` · building ${s.running.map((r) => r.id).join(', ')}` : ''}`;
    if (line.slice(6) !== last) print(line);
    last = line.slice(6);
    // A queue that just started may not have written its pid yet: "stopped" must hold for two looks in a row.
    if (s.state !== 'running') missed++;
    else missed = 0;
    if (s.state === 'completed' || s.state === 'finished' || missed >= 2 || Date.now() >= until) return s;
    await sleep(every);
  }
}
