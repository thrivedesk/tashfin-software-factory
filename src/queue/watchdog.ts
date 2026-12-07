/**
 * The queue's watchdog: restarts a queue whose heartbeat is stale, whether the process hung or died. The dashboard
 * calls `watchdogTick()` every minute.
 *
 * Rules: it acts only while `queue.pid` exists (the queue removes it when it ends or is stopped, so a queue you
 * stopped stays stopped); only when the heartbeat is older than 5 minutes; never in the first 3 minutes after the
 * watchdog itself started or woke from sleep (the queue needs one turn to write its heartbeat); at most once per 10
 * minutes; and only under `queue.watchdog.lock`, re-checking inside the lock. The new queue adopts the running tasks.
 * It starts the queue with the arguments and TASHFIN_* settings the old one recorded in `queue.launch.json`.
 */
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from '../core/fsx.ts';
import { TOOL_ROOT } from '../core/paths.ts';
import { keepAwakePrefix } from '../core/host.ts';
import { aliveAs, notify, sh, sleep } from '../core/sh.ts';
import { QUEUE_NEEDLE } from './queue.ts';

export const STALE_MS = 5 * 60_000;
export const GRACE_MS = 3 * 60_000;
export const COOLDOWN_MS = 10 * 60_000;
export const TICK_MS = 60_000;

const paths = (state: string) => ({
  pid: join(state, 'queue.pid'),
  beat: join(state, 'queue.heartbeat'),
  launch: join(state, 'queue.launch.json'),
  lock: join(state, 'queue.watchdog.lock'),
  record: join(state, 'queue.watchdog.json'),
  log: join(state, 'queue.log'),
  out: join(state, 'queue.out'),
});

export type Facts = { pid?: number; alive: boolean; beatAgeMs: number; awakeMs: number; lastRestartAgeMs: number };
export type Verdict = { act: boolean; reason: string };

/** The decision alone, from facts. */
export function decide(f: Facts): Verdict {
  if (!f.pid) return { act: false, reason: 'no queue.pid: the queue ended or was stopped; nothing to watch' };
  if (f.beatAgeMs <= STALE_MS) return { act: false, reason: `healthy: heartbeat ${Math.round(f.beatAgeMs / 1000)} s old` };
  const age = `heartbeat ${Number.isFinite(f.beatAgeMs) ? `${Math.round(f.beatAgeMs / 60_000)} min old` : 'never written'}`;
  if (f.awakeMs < GRACE_MS) return { act: false, reason: `${age}, but the watchdog started or woke ${Math.round(f.awakeMs / 1000)} s ago: giving the queue a turn` };
  if (f.lastRestartAgeMs < COOLDOWN_MS) return { act: false, reason: `${age}, but restarted ${Math.round(f.lastRestartAgeMs / 60_000)} min ago: waiting` };
  return { act: true, reason: `${age}; queue pid ${f.pid} ${f.alive ? 'alive but stalled' : 'dead'}` };
}

export function facts(state: string, awakeMs: number, now = Date.now()): Facts {
  const p = paths(state);
  const pid = existsSync(p.pid) ? Number(readFileSync(p.pid, 'utf8').trim()) || undefined : undefined;
  const beatAgeMs = existsSync(p.beat) ? now - statSync(p.beat).mtimeMs : Infinity;
  const last = Number(readJson(p.record)?.lastRestart ?? 0);
  return { pid, alive: aliveAs(pid, QUEUE_NEEDLE), beatAgeMs, awakeMs, lastRestartAgeMs: now - last };
}

const QUEUE_FLAGS = new Set(['--thorough']);
const QUEUE_OPTS = new Set(['--lanes', '--only', '--land']);

/** What the restart runs: the old queue's own options (an allow-list of them) and TASHFIN_* settings. */
export function launchCommand(state: string): { cmd: string; env: Record<string, string>; cwd: string } {
  const l = readJson(paths(state).launch) ?? {};
  const argv: string[] = l.argv ?? [];
  const args: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (QUEUE_FLAGS.has(argv[i])) args.push(argv[i]);
    else if (QUEUE_OPTS.has(argv[i]) && /^[A-Za-z0-9_.,-]+$/.test(argv[i + 1] ?? '')) args.push(argv[i], argv[++i]);
  }
  const env = Object.fromEntries(Object.entries(l.env ?? {}).filter(([k, v]) => /^TASHFIN_[A-Z0-9_]+$/.test(k) && typeof v === 'string')) as Record<string, string>;
  const keepAwake = keepAwakePrefix();
  const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
  return { cmd: `nohup ${keepAwake}bun ${q(join(TOOL_ROOT, 'src', 'cli.ts'))} queue ${args.join(' ')} >> ${q(paths(state).out)} 2>&1 &`, env, cwd: l.cwd ?? process.cwd() };
}

function lock(state: string): boolean {
  const { lock: f } = paths(state);
  for (let i = 0; i < 2; i++) {
    try {
      closeSync(openSync(f, 'wx'));
      writeFileSync(f, String(process.pid));
      return true;
    } catch {
      /* held */
    }
    if (existsSync(f) && Date.now() - statSync(f).mtimeMs > COOLDOWN_MS) rmSync(f, { force: true });
    else return false;
  }
  return false;
}

/** Checks once; with `dry`, only reports. */
export async function checkQueue(state: string, o: { awakeMs: number; dry?: boolean; log?: (m: string) => void }): Promise<Verdict & { did?: string }> {
  const v = decide(facts(state, o.awakeMs));
  if (!v.act) return v;
  const { cmd, env, cwd } = launchCommand(state);
  if (o.dry) return { ...v, did: `dry run: would start ${cmd} in ${cwd}` };
  if (!lock(state)) return { act: false, reason: `${v.reason}; another watchdog holds the lock` };
  try {
    const f = facts(state, o.awakeMs);
    const again = decide(f);
    if (!again.act) return again;
    if (f.alive && f.pid) {
      try {
        process.kill(f.pid, 'SIGTERM');
      } catch {
        /* gone */
      }
      for (let i = 0; i < 20 && aliveAs(f.pid, QUEUE_NEEDLE); i++) await sleep(500);
      if (aliveAs(f.pid, QUEUE_NEEDLE))
        try {
          process.kill(f.pid, 'SIGKILL');
        } catch {
          /* gone */
        }
      for (let i = 0; i < 10 && aliveAs(f.pid, QUEUE_NEEDLE); i++) await sleep(500);
      if (aliveAs(f.pid, QUEUE_NEEDLE)) return { act: false, reason: `${again.reason}; pid ${f.pid} survived SIGKILL, not starting a second queue` };
    }
    rmSync(paths(state).pid, { force: true });
    const r = sh(['sh', '-c', cmd], { cwd, env: { ...process.env, ...env } as Record<string, string>, timeoutMs: 15_000 });
    writeFileSync(paths(state).record, JSON.stringify({ lastRestart: Date.now(), oldPid: f.pid, reason: again.reason }));
    const line = { at: new Date().toISOString(), event: 'queue.watchdog.restart', oldPid: f.pid, wasAlive: f.alive, code: r.code };
    appendFileSync(paths(state).log, JSON.stringify(line) + '\n');
    o.log?.(JSON.stringify(line));
    notify('Tashfin queue', `Watchdog restarted the queue: ${again.reason}`);
    return { ...again, did: 'restarted' };
  } finally {
    rmSync(paths(state).lock, { force: true });
  }
}

/** For a long-lived host (the dashboard): call every TICK_MS. Tracks its own wake-ups from wall-clock jumps. */
export function watchdog(state: string, log: (m: string) => void = console.log) {
  let lastTick = Date.now();
  let awakeSince = Date.now();
  let busy = false;
  return async function tick() {
    const now = Date.now();
    if (now - lastTick > 2 * TICK_MS) awakeSince = now;
    lastTick = now;
    if (busy) return;
    busy = true;
    try {
      await checkQueue(state, { awakeMs: now - awakeSince, log });
    } catch (e) {
      log(`watchdog: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  };
}
