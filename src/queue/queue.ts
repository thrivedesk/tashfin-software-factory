/**
 * `tashfin queue`: builds the plan's tasks in list order, unattended, up to `lanes.max` at once. Each task is a
 * `tashfin run <ID>` child process (with the project's `flow.decide`) with its own worktree, port block and lane; the launcher lands them
 * one at a time, each only after catching up with the base branch and passing the full gate on it.
 *
 * A task that does not land is retried once, at its place in the list, with the reason as guidance; then the queue
 * moves on to tasks that don't depend on it. With `land: pr`, a task's pull request must be merged before the tasks
 * that depend on it start (they build on the base branch).
 *
 * Files in the state directory:
 *   queue.json        the ledger: task → status, attempts, reason, where it landed, run directory
 *   queue.log         one JSON line per event; progress.md and report.md, rewritten as tasks end
 *   allow             (tashfin plan milestone) only these tasks may start; absent = every ready task
 *   queue.rearm       task ids to give fresh attempts once you fixed what blocked them; read and deleted each loop
 *   queue.pause       (tashfin queue --pause [--only A,B]) nothing new starts but the ids listed; running tasks finish
 *                     and the queue waits until --resume removes the file
 *   queue.pid, queue.heartbeat, queue.launch.json   for the dashboard's watchdog (watchdog.ts)
 *
 * Self-healing: every child the loop waits on has a timeout, every wait is bounded, a wall-clock jump across a wait
 * (the machine slept) is logged as `queue.wake`, and the watchdog restarts a queue whose heartbeat is older than 5
 * minutes as long as queue.pid exists. Stop the queue with SIGTERM or Ctrl-C (it removes queue.pid) to keep it
 * stopped; running tasks carry on and a new queue adopts them.
 *
 * Disk: a new lane starts only when free disk covers `lanes.disk.min_free_gb` plus, beside running lanes, one lane's
 * footprint (the median lane size at the end of recent tasks, else `lane_max_gb`). Short of that, the queue trims idle
 * lanes, then removes them, and runs fewer lanes until space comes back.
 */
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Config } from '../config/types.ts';
import { readJson } from '../core/fsx.ts';
import { fetchBase, hasRemote } from '../core/git.ts';
import { readLedger, type LedgerEntry } from '../core/ledger.ts';
import { selfCommand } from '../core/paths.ts';
import { aliveAs, killTree, notify, setShDefaults, sh, sleep } from '../core/sh.ts';
import { duGb, freeGb, laneNames, sweepLanes } from '../lanes/disk.ts';
import { laneDir, laneOf } from '../lanes/env.ts';
import { landedOnBase, loadPlan, notStartable, readAllow, type Plan, type Task } from '../plan/plan.ts';
import { runDirs, runsDir, type State } from '../run/run.ts';

export const MAX_ATTEMPTS = 2;
export const RUN_NEEDLE = 'src/cli.ts run';
export const QUEUE_NEEDLE = 'src/cli.ts queue';

export type QueueOptions = {
  dry?: boolean;
  lanes?: number;
  maxTasks?: number;
  only?: string[];
  land?: 'pr' | 'main';
  thorough?: boolean;
  /** The queue's own arguments, recorded so the watchdog restarts it the same way. */
  argv?: string[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
export const pauseFile = (state: string) => join(state, 'queue.pause');
export const readPause = (state: string): Set<string> | undefined =>
  existsSync(pauseFile(state)) ? new Set(readFileSync(pauseFile(state), 'utf8').split(/\s+/).filter(Boolean)) : undefined;

/** `tashfin queue --pause | --resume | --stop`: controls a running queue from another terminal. */
export function control(state: string, what: 'pause' | 'resume' | 'stop', only?: string[]): string[] {
  const out: string[] = [];
  const pid = Number(existsSync(join(state, 'queue.pid')) ? readFileSync(join(state, 'queue.pid'), 'utf8') : 0);
  const running = !!pid && aliveAs(pid, QUEUE_NEEDLE);
  if (what === 'pause') {
    writeFileSync(pauseFile(state), (only ?? []).join(' ') + '\n');
    out.push(only?.length ? `paused: only ${only.join(', ')} may start; running tasks finish` : 'paused: nothing new starts; running tasks finish');
  } else if (what === 'resume') {
    rmSync(pauseFile(state), { force: true });
    out.push('resumed: every ready task may start');
  } else {
    if (running) process.kill(pid, 'SIGTERM');
    for (const d of runDirs(state)) {
      const st = readJson(join(runsDir(state), d, 'state.json')) as State | undefined;
      if (st?.pid && aliveAs(st.pid, RUN_NEEDLE) && !existsSync(join(runsDir(state), d, 'final.json'))) {
        killTree(st.pid);
        out.push(`stopped ${st.id} (${d}); its branch ${st.branch} keeps the work, and the next run continues from it`);
      }
    }
    out.unshift(running ? `stopped the queue (pid ${pid})` : 'no queue was running');
    return out;
  }
  if (!running) out.push('no queue is running: start one with `tashfin queue`');
  return out;
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : undefined;
};

/** Which tasks can start now, in list order: not done, not running, attempts left, dependencies on the base. */
export function startable(o: {
  plan: Plan;
  done: Set<string>;
  merged: Set<string>;
  ledger: Record<string, LedgerEntry>;
  running: Set<string>;
  allow?: Set<string>;
  only?: string[];
}): Task[] {
  return o.plan.tasks.filter((t) => {
    const e = o.ledger[t.id];
    if (o.done.has(t.id) || o.running.has(t.id)) return false;
    if ((e?.attempts ?? 0) >= MAX_ATTEMPTS) return false;
    if (notStartable(t, o.plan)) return false;
    if (o.allow && !o.allow.has(t.id)) return false;
    if (o.only && !o.only.includes(t.id)) return false;
    return t.deps.every((d) => o.merged.has(d));
  });
}

/** The `tashfin run` arguments of a queued task: the queue's land mode and the project's `flow.decide`. */
export function runArgs(id: string, land: 'pr' | 'main', decide: 'auto' | 'owner', thorough: boolean): string[] {
  return ['run', id, '--land', land, '--decide', decide, ...(thorough ? ['--thorough'] : [])];
}

/** The disk decision for the next start: what one more lane needs and whether the disk holds it. */
export function laneBudget(o: { free: number; running: number; minFree: number; footprint: number }) {
  const need = o.running === 0 ? o.minFree : o.minFree + o.footprint;
  return { ok: o.free >= need, free: r1(o.free), need: r1(need) };
}

export async function queue(cfg: Config, state: string, o: QueueOptions = {}): Promise<number> {
  setShDefaults({ timeoutMs: 5 * 60_000, killSignal: 'SIGKILL' });
  if (o.land && !['pr', 'main'].includes(o.land)) throw new Error('The queue lands what it builds: --land must be pr or main.');
  const land = o.land ?? (cfg.land.mode === 'none' ? undefined : cfg.land.mode);
  if (!land) throw new Error('The queue lands what it builds: set land.mode to pr or main, or pass --land pr|main.');
  const remote = hasRemote(cfg.root);
  if (land === 'pr' && !remote) throw new Error('land mode "pr" needs a git remote, and this repository has none. Use --land main.');
  const LANES = Math.max(1, o.lanes ?? cfg.lanes.max);
  const thorough = o.thorough || cfg.flow.mode === 'thorough';
  const f = (name: string) => join(state, name);
  const PROGRESS_ISSUE = process.env.TASHFIN_PROGRESS_ISSUE;
  const github = remote && !!PROGRESS_ISSUE;

  const log = (event: string, data: Record<string, unknown> = {}) => {
    const line = JSON.stringify({ at: new Date().toISOString(), event, ...data });
    appendFileSync(f('queue.log'), line + '\n');
    if (!process.env.TASHFIN_QUIET) console.log(line);
  };
  const ledger = readLedger(state);
  const save = () => writeFileSync(f('queue.json'), JSON.stringify(ledger, null, 2));

  const plan = (): Plan => loadPlan(cfg);
  // On the base branch: what later tasks may build on. A pull request the queue opened is done but not merged.
  const merged = () => {
    const s = landedOnBase(cfg);
    for (const [id, e] of Object.entries(ledger)) if (e.status === 'landed' && !/^https?:/.test(e.landed ?? '')) s.add(id);
    return s;
  };
  const doneOf = (p: Plan, m: Set<string>) => {
    const s = new Set(m);
    for (const [id, e] of Object.entries(ledger)) if (e.status === 'landed') s.add(id);
    return new Set(p.tasks.map((t) => t.id).filter((id) => s.has(id)));
  };

  const lanes = new Map<string, Promise<void>>();
  let started = 0;
  let pauseUntil = 0; // no new starts before this (a launcher crash); running lanes carry on
  const latestRun = (id: string) => {
    const runs = runDirs(state).filter((d) => d.startsWith(id + '_'));
    return runs.length ? join(runsDir(state), runs[runs.length - 1]) : undefined;
  };
  const busyLanes = () =>
    new Set(
      runDirs(state)
        .map((d) => readJson(join(runsDir(state), d, 'state.json')) as State | undefined)
        .filter((s) => s?.port && aliveAs(s.pid, RUN_NEEDLE) && !existsSync(join(s.RUN, 'final.json')))
        .map((s) => laneOf(cfg, s!.port!)),
    );
  const sizes = () => (readJson(f('lane-sizes.json')) ?? []) as { task: string; gb: number }[];
  const footprint = () => median(sizes().slice(-10).map((s) => s.gb)) ?? cfg.lanes.disk.lane_max_gb;
  const budget = () => laneBudget({ free: freeGb(), running: lanes.size, minFree: cfg.lanes.disk.min_free_gb, footprint: footprint() });

  function report(p: Plan, done: Set<string>) {
    const lines = [`# Tashfin queue · ${cfg.project.name} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '', `${done.size} of ${p.tasks.length} tasks done.`, ''];
    const failed = p.tasks.filter((t) => ledger[t.id]?.status === 'failed');
    if (failed.length) lines.push('## Not landed (needs you)', '', ...failed.map((t) => `- **${t.id}** ${t.title}: ${ledger[t.id].reason ?? ''} (${ledger[t.id].run ?? ''})`), '');
    const decided: string[] = [];
    for (const t of p.tasks) {
      const run = ledger[t.id]?.run;
      if (run && existsSync(join(run, 'decisions.md'))) decided.push(`### ${t.id}: ${t.title}`, '', readFileSync(join(run, 'decisions.md'), 'utf8').trim(), '');
    }
    if (decided.length) lines.push('## Decisions Tashfin made on its own', '', ...decided);
    lines.push('## Landed by Tashfin', '', ...p.tasks.filter((t) => ledger[t.id]?.status === 'landed').map((t) => `- ${t.id} ${t.title} · ${ledger[t.id].minutes} min · ${ledger[t.id].landed}`));
    writeFileSync(f('report.md'), lines.join('\n') + '\n');
  }

  /** The checklist by milestone: progress.md always; a GitHub issue's body when TASHFIN_PROGRESS_ISSUE is set. */
  function progress(p: Plan, done: Set<string>) {
    const lines = [`# ${cfg.project.name} progress`, '', `Updated ${new Date().toISOString()} by \`tashfin queue\`; do not edit by hand.`, '', `**${done.size} of ${p.tasks.length} tasks done.**`];
    let ms: string | undefined = '\0';
    for (const t of p.tasks) {
      if (t.milestone !== ms) {
        ms = t.milestone;
        const m = p.milestones.find((x) => x.id === ms);
        lines.push('', `### ${m ? `${m.id}: ${m.title}` : '(no milestone)'}`);
      }
      const e = ledger[t.id];
      const note = lanes.has(t.id) ? ' — **in progress**' : e?.status === 'failed' ? ` — **not landed** (attempt ${e.attempts}): ${(e.reason ?? '').slice(0, 200)}` : e?.status === 'landed' ? ` (${e.landed})` : '';
      lines.push(`- [${done.has(t.id) ? 'x' : ' '}] ${t.id}: ${t.title}${note}`);
    }
    writeFileSync(f('progress.md'), lines.join('\n') + '\n');
    if (github) {
      const r = sh(['gh', 'issue', 'edit', PROGRESS_ISSUE!, '--body-file', f('progress.md')], { cwd: cfg.root, timeoutMs: 60_000 });
      if (r.code !== 0) log('progress.failed', { out: (r.out + r.err).slice(0, 300) });
    }
  }

  /** Records how a lane's run ended: landed, failed (an attempt used) or crashed (attempt kept, starts paused). */
  function settle(t: Task, prev: LedgerEntry | undefined, attempts: number) {
    lanes.delete(t.id);
    const run = latestRun(t.id);
    const st = readJson(join(run ?? '', 'state.json')) as State | undefined;
    if (cfg.services.compose && st?.wt) {
      const project = `tashfin-${cfg.project.name}-${t.id.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
      sh(['docker', 'compose', '-p', project, 'down', '-v', '--remove-orphans'], { cwd: existsSync(st.wt) ? st.wt : cfg.root, timeoutMs: 10 * 60_000 });
    }
    if (run && existsSync(join(run, 'scratch'))) rmSync(join(run, 'scratch'), { recursive: true, force: true });
    if (st?.port) {
      const lane = laneOf(cfg, st.port);
      const gb = duGb(laneDir(state, lane));
      if (gb > 0) writeFileSync(f('lane-sizes.json'), JSON.stringify([...sizes(), { task: t.id, gb: r1(gb) }].slice(-50)));
      if (!busyLanes().has(lane)) for (const sw of sweepLanes(cfg, state, [lane])) log('disk.sweep', sw);
    }
    const fin = run ? readJson(join(run, 'final.json')) : undefined;
    // No final.json: the launcher died on the environment. That says nothing about the task, so it keeps its attempts.
    if (!fin) {
      if (prev) ledger[t.id] = prev;
      else delete ledger[t.id];
      save();
      pauseUntil = Date.now() + 10 * 60_000;
      log('task.crashed', { task: t.id, run, hint: 'the launcher exited before final.json; no new starts for 10 min' });
      notify('Tashfin queue', `${t.id}: launcher crashed; retrying in 10 min`);
      return;
    }
    ledger[t.id] =
      fin.outcome === 'landed'
        ? { status: 'landed', attempts, landed: fin.landed, minutes: fin.minutes, run }
        : { status: 'failed', attempts, reason: `${fin.outcome}: ${fin.reason ?? fin.agent?.reason ?? ''}`, run, minutes: fin.minutes };
    save();
    log('task.end', { task: t.id, ...ledger[t.id] });
    const p = plan();
    progress(p, doneOf(p, merged()));
  }

  function start(t: Task) {
    const prev = ledger[t.id]?.status === 'running' ? undefined : ledger[t.id];
    const attempts = (prev?.attempts ?? 0) + 1;
    ledger[t.id] = { status: 'running', attempts };
    save();
    started++;
    log('task.start', { task: t.id, attempts, lane: lanes.size + 1, lanes: LANES });
    const args = [...selfCommand(), ...runArgs(t.id, land!, cfg.flow.decide, thorough)];
    if (prev?.reason) args.push('--guidance', `The previous attempt ended without landing: ${prev.reason.slice(0, 3000)}`);
    const proc = Bun.spawn(args, { cwd: cfg.root, stdout: 'inherit', stderr: 'inherit', env: { ...process.env, TASHFIN_LANES: String(LANES) } });
    lanes.set(
      t.id,
      proc.exited.then(() => settle(t, prev, attempts)),
    );
  }

  /** After a restart, runs still building become lanes again, and a run that finished unwatched is recorded. */
  function adopt() {
    const p = plan();
    for (const [id, e] of Object.entries(ledger)) {
      const run = e.status === 'running' ? latestRun(id) : undefined;
      const st = run ? (readJson(join(run, 'state.json')) as State | undefined) : undefined;
      const t = p.tasks.find((x) => x.id === id);
      if (t && run && existsSync(join(run, 'final.json')) && !aliveAs(st?.pid, RUN_NEEDLE)) {
        log('task.adopted', { task: id, run: basename(run), finished: true });
        settle(t, e.attempts > 1 ? { status: 'failed', attempts: e.attempts - 1 } : undefined, e.attempts);
      }
    }
    for (const d of runDirs(state)) {
      const st = readJson(join(runsDir(state), d, 'state.json')) as State | undefined;
      const t = p.tasks.find((x) => x.id === st?.id);
      if (!t || !st || lanes.has(t.id) || !aliveAs(st.pid, RUN_NEEDLE) || existsSync(join(runsDir(state), d, 'final.json'))) continue;
      const attempts = ledger[t.id]?.attempts ?? 1;
      const prev: LedgerEntry | undefined = attempts > 1 ? { status: 'failed', attempts: attempts - 1 } : undefined;
      ledger[t.id] = { status: 'running', attempts };
      save();
      log('task.adopted', { task: t.id, pid: st.pid, run: d });
      lanes.set(
        t.id,
        (async () => {
          while (aliveAs(st.pid, RUN_NEEDLE)) await sleep(30_000);
        })().then(() => settle(t, prev, attempts)),
      );
    }
  }

  function rearm() {
    if (!existsSync(f('queue.rearm'))) return;
    const ids = readFileSync(f('queue.rearm'), 'utf8').split(/\s+/).filter(Boolean);
    rmSync(f('queue.rearm'), { force: true });
    for (const id of ids) {
      if (ledger[id]?.status !== 'failed') {
        log('task.rearm.skipped', { task: id, status: ledger[id]?.status ?? 'none' });
        continue;
      }
      delete ledger[id];
      log('task.rearm', { task: id });
    }
    save();
  }

  const next = () => {
    const p = plan();
    const m = merged();
    const done = doneOf(p, m);
    const allow = readAllow(state);
    const paused = readPause(state);
    const ready = startable({ plan: p, done, merged: m, ledger, running: new Set(lanes.keys()), allow, only: o.only }).filter((t) => !paused || paused.has(t.id));
    return { p, done, m, allow, paused, ready };
  };

  if (o.dry) {
    const { p, done, m, allow, paused, ready } = next();
    const b = budget();
    console.log(`done ${done.size}/${p.tasks.length}; ready now: ${ready.map((t) => t.id).join(', ') || '-'}`);
    console.log(`next: ${ready[0] ? `${ready[0].id} (${ready[0].title})` : '-'}; lanes: ${LANES}; flow: ${thorough ? 'thorough' : 'lean'}; lands as: ${land === 'pr' ? 'pull requests' : remote ? `pushes to origin/${cfg.project.default_branch}` : `local ${cfg.project.default_branch}`}`);
    const waiting = p.tasks.filter((t) => !done.has(t.id) && t.deps.some((d) => !m.has(d)));
    console.log(`waiting on dependencies: ${waiting.length ? waiting.map((t) => `${t.id} (needs ${t.deps.filter((d) => !m.has(d)).join(', ')})`).join(', ') : 0}`);
    const failed = p.tasks.filter((t) => ledger[t.id]?.status === 'failed' && ledger[t.id].attempts >= MAX_ATTEMPTS);
    if (failed.length) console.log(`needs you: ${failed.map((t) => t.id).join(', ')} (fix the blocker, then: echo ${failed[0].id} >> ${f('queue.rearm')})`);
    if (allow) console.log(`allow-list: only ${[...allow].join(', ') || 'nothing'} may start (tashfin plan milestone)`);
    if (paused) console.log(`paused: ${paused.size ? `only ${[...paused].join(', ')} may start` : 'nothing new starts'} (tashfin queue --resume)`);
    console.log(`disk: ${b.free} GB free; the first lane needs ${cfg.lanes.disk.min_free_gb} GB, each more ${r1(cfg.lanes.disk.min_free_gb + footprint())} GB`);
    return 0;
  }

  // One queue at a time: two would start the same task twice.
  const pidFile = f('queue.pid');
  const other = Number(existsSync(pidFile) ? readFileSync(pidFile, 'utf8') : 0);
  const otherAlive = () => !!other && other !== process.pid && aliveAs(other, QUEUE_NEEDLE);
  for (let i = 0; otherAlive() && i < 60; i++) await sleep(1000);
  if (otherAlive()) throw new Error(`Another queue is running for ${cfg.project.name} (pid ${other}).`);
  writeFileSync(pidFile, String(process.pid));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^TASHFIN_[A-Z0-9_]+$/.test(k)));
  writeFileSync(f('queue.launch.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString(), cwd: cfg.root, argv: o.argv ?? [], env }, null, 2));
  const dropPid = () => {
    try {
      if (Number(readFileSync(pidFile, 'utf8')) === process.pid) rmSync(pidFile, { force: true });
    } catch {
      /* gone */
    }
  };
  let stopping = false;
  let wakeStop: () => void = () => {};
  const stopped = new Promise<void>((r) => (wakeStop = r));
  const onSignal = (sig: string) => {
    log('queue.stop', { signal: sig, lanes: [...lanes.keys()] });
    dropPid();
    stopping = true;
    wakeStop();
  };
  process.once('SIGTERM', () => onSignal('SIGTERM'));
  process.once('SIGINT', () => onSignal('SIGINT'));
  const beat = () => writeFileSync(f('queue.heartbeat'), new Date().toISOString());
  async function nap(ms: number, wake: Promise<unknown>[] = []) {
    const t0 = Date.now();
    await Promise.race([...wake, stopped, sleep(ms)]);
    const took = Date.now() - t0;
    if (took > 2 * ms) log('queue.wake', { sleptMin: Math.round(took / 60_000), expectedS: Math.round(ms / 1000), lanes: [...lanes.keys()] });
  }
  const tick = Number(process.env.TASHFIN_QUEUE_TICK_MS ?? 60_000);

  beat();
  adopt();
  let lastWait = '';
  let lastDeepClean = 0;
  while (!stopping) {
    beat();
    fetchBase(cfg.root, cfg.project.default_branch);
    rearm();
    const { p, done, allow, paused, ready } = next();
    report(p, done);
    const capped = o.maxTasks !== undefined && started >= o.maxTasks;
    const candidate = capped ? undefined : ready[0];
    if (!candidate && !lanes.size && paused && !capped) {
      if (lastWait !== 'pause') log('wait.pause', { allowed: [...paused], hint: 'tashfin queue --resume' });
      lastWait = 'pause';
      await nap(tick);
      continue;
    }
    if (!candidate && !lanes.size) {
      const left = p.tasks.filter((t) => !done.has(t.id)).map((t) => t.id);
      log('queue.end', { done: done.size, total: p.tasks.length, left, allowList: allow ? [...allow] : undefined });
      progress(p, done);
      notify('Tashfin queue', `${done.size}/${p.tasks.length} tasks done${left.length ? `, ${left.length} left` : ''}`);
      dropPid();
      return p.tasks.some((t) => ledger[t.id]?.status === 'failed' && ledger[t.id].attempts >= MAX_ATTEMPTS) ? 1 : 0;
    }
    let wait = '';
    if (candidate && lanes.size < LANES) {
      let b = budget();
      if (!b.ok) {
        const idle = laneNames(state).filter((l) => !busyLanes().has(l));
        for (const sw of sweepLanes(cfg, state, idle)) log('disk.sweep', sw);
        b = budget();
        if (!b.ok && Date.now() - lastDeepClean > 10 * 60_000) {
          lastDeepClean = Date.now();
          for (const sw of sweepLanes(cfg, state, idle, { all: true })) log('disk.sweep', sw);
          b = budget();
        }
      }
      if (Date.now() < pauseUntil) wait = 'pause';
      else if (!b.ok) {
        wait = lanes.size ? 'adaptive' : 'disk';
        if (lastWait !== wait) {
          log(wait === 'disk' ? 'wait.disk' : 'lanes.adaptive', { freeGb: b.free, needGb: b.need, lanes: lanes.size, max: LANES, next: candidate.id });
          if (wait === 'disk') notify('Tashfin queue', `Only ${b.free} GB free; waiting before ${candidate.id}`);
        }
      } else {
        start(candidate);
        lastWait = '';
        progress(p, done);
        await nap(Math.min(tick, 30_000)); // let it claim its ports before another lane looks for a free block
        continue;
      }
    }
    lastWait = wait;
    await nap(tick, [...lanes.values()]);
  }
  return 0;
}
