/**
 * The gate: the project's checks run on the current checkout, deterministically (no AI decides whether it passed).
 *
 * Full run (what lands): every applicable check on the committed HEAD; the tree must be clean. Only a full run is
 * green. `skip`: a full run without the named checks; the result says `partial: true`. `fast` (iterating): the checks
 * marked `fast`, on the working tree as it is, with their `fast_run` command, stopping after the first red stage.
 * Stages run in order and the checks of a stage in parallel. Built-in checks: `guard` (stage 0: nothing else runs when
 * it fails), `rules` (stage 1, when tashfin/rules/ exists) and `e2e` (stage 9, when tashfin.yaml has an e2e block).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Check, Config } from '../config/types.ts';
import { loadPreset } from '../config/load.ts';
import { selectE2e, type Selection } from '../e2e/select.ts';
import { baseRef, changedFiles, fetchBase, headSha, refExists } from '../core/git.ts';
import { killTree, sh } from '../core/sh.ts';
import { guard } from '../guard/guard.ts';
import { laneEnv } from '../lanes/env.ts';
import type { Plan } from '../plan/plan.ts';
import { RULES_DIR, runRules } from '../rules/rules.ts';
import { lock } from './lock.ts';

export type CheckResult = {
  name: string;
  status: 'pass' | 'fail' | 'skip';
  code: number;
  seconds: number;
  stage: number;
  waited?: number;
  reason?: string;
  command?: string;
  /** The rerun of its failures ran and failed too: running the gate again on the same commit repeats it. */
  retried?: boolean;
  /** Where it failed: its `setup` (the environment did not come up) or the check itself. */
  phase?: 'setup' | 'run';
  e2e?: Selection;
};
export type GateResult = {
  green: boolean;
  sha: string | null;
  full: boolean;
  partial: boolean;
  skipped: string[];
  task: string | null;
  base: string | null;
  at: string;
  seconds: number;
  e2e: Selection | null;
  failed: string[];
  warnings: string[];
  gates: CheckResult[];
};
export type GateOptions = {
  cfg: Config;
  state: string;
  cwd?: string;
  task?: string;
  plan?: Plan;
  fast?: boolean;
  keepGoing?: boolean;
  only?: string[];
  skip?: string[];
  out?: string;
  logDir?: string;
  /** Ignore `cache` and run every check: the launcher's own gate, which must not trust stamps in the checkout. */
  noCache?: boolean;
  log?: (s: string) => void;
};

type Def = Check & { builtin?: 'guard' | 'rules' | 'e2e' };

/** Every check in stage order: the built-ins and the project's. */
export function checkDefs(cfg: Config, cwd: string): Def[] {
  const defs: Def[] = [{ name: 'guard', builtin: 'guard', run: '(built in)', stage: 0, fast: true, timeout_s: 300 }];
  if (existsSync(join(cwd, RULES_DIR))) defs.push({ name: 'rules', builtin: 'rules', run: '(built in)', stage: 1, fast: true, timeout_s: 300 });
  defs.push(...cfg.checks);
  const e = cfg.e2e;
  if (e) defs.push({ name: 'e2e', builtin: 'e2e', run: e.run, retry: e.retry, setup: e.setup, teardown: e.teardown, cwd: e.cwd, when: e.when, needs: e.needs, stage: 9, fast: false, timeout_s: e.timeout_s, exclusive: e.exclusive });
  return defs.sort((a, b) => a.stage - b.stage);
}

const tail = (s: string, n: number) => s.trim().split('\n').slice(-n).join('\n');

export async function runGate(o: GateOptions): Promise<GateResult> {
  const { cfg } = o;
  const cwd = o.cwd ?? cfg.root;
  const fast = !!o.fast;
  const keepGoing = o.keepGoing ?? !fast;
  const log = o.log ?? ((s: string) => console.error(`[gate] ${s}`));
  const defs = checkDefs(cfg, cwd);
  const skipNames = o.skip ?? [];
  const skippedByFlag: string[] = [];
  const failed: string[] = [];
  const warnings: string[] = [];
  const results = new Map<string, CheckResult>();
  const git = (args: string[]) => sh(['git', ...args], { cwd, timeoutMs: 120_000 });
  const laneBase = process.env.TASHFIN_PORT_BASE ? Number(process.env.TASHFIN_PORT_BASE) : undefined;
  const env: Record<string, string> = { ...(process.env as Record<string, string>), ...(laneBase !== undefined ? laneEnv(cfg, o.state, laneBase, { task: o.task }) : {}) };

  const head = headSha(cwd);
  fetchBase(cwd, cfg.project.default_branch);
  const base = baseRef(cwd, cfg.project.default_branch);
  const hasBase = refExists(base, cwd);
  const t0 = Date.now();

  const finish = (): GateResult => {
    const gates = defs.map((g) => results.get(g.name)).filter(Boolean) as CheckResult[];
    const result: GateResult = {
      green: failed.length === 0 && !fast,
      sha: head,
      full: !fast,
      partial: skippedByFlag.length > 0,
      skipped: skippedByFlag,
      task: o.task ?? null,
      base: hasBase ? base : null,
      at: new Date().toISOString(),
      seconds: Math.round((Date.now() - t0) / 1000),
      e2e: gates.find((g) => g.e2e)?.e2e ?? null,
      failed,
      warnings,
      gates,
    };
    if (o.out) (mkdirSync(dirname(o.out), { recursive: true }), writeFileSync(o.out, JSON.stringify(result, null, 2)));
    for (const g of gates) log(`${g.name.padEnd(16)} ${g.status.padEnd(4)} ${String(g.seconds).padStart(5)}s${g.waited ? ` (+${g.waited}s lock)` : ''}${g.reason ? `  ${g.reason}` : ''}`);
    log(`${fast ? 'fast run' : skippedByFlag.length ? `full run without ${skippedByFlag.join(', ')}` : 'full run'}: ${failed.length ? `${failed.length} failure(s)` : fast ? 'no failures (a fast run never counts as green)' : 'GREEN'} in ${result.seconds}s`);
    return result;
  };

  if (!fast) {
    if (!head) return (failed.push('No commit to check: the full gate checks HEAD. Commit first (or use --fast for the working tree).'), finish());
    const dirty = git(['status', '--porcelain']).out.trim();
    if (dirty) return (failed.push(`Uncommitted changes; commit them first, the full gate checks HEAD only:\n${tail(dirty, 30)}`), finish());
  }

  const applies = (g: Def): string | undefined => {
    if (o.only && !o.only.includes(g.name)) return 'not selected (--only)';
    for (const p of g.when ?? []) if (!existsSync(join(cwd, p))) return `not applicable: no ${p}`;
    if (g.when_contains) {
      const f = join(cwd, g.when_contains.file);
      if (!existsSync(f) || !new RegExp(g.when_contains.pattern).test(readFileSync(f, 'utf8'))) return `not applicable: ${g.when_contains.file} has no ${g.when_contains.pattern}`;
    }
    if (fast && !g.fast) return 'full runs only';
    if (skipNames.includes(g.name)) {
      if (!skippedByFlag.includes(g.name)) skippedByFlag.push(g.name);
      return 'skipped (--skip): the launcher runs it before landing';
    }
    return undefined;
  };

  let placeholders: Record<string, string> | null | undefined;
  const fills = () => {
    if (placeholders !== undefined) return placeholders;
    const files = hasBase ? changedFiles(cwd, base, false) : [];
    const p = loadPreset(cfg.preset).placeholders;
    return (placeholders = p ? p(cwd, files, env) : {});
  };

  async function exec(cmd: string, dir: string, timeoutMs: number, extra: Record<string, string> = {}) {
    const proc = Bun.spawn(['bash', '-o', 'pipefail', '-c', `exec 2>&1\n${cmd}`], { cwd: dir, env: { ...env, ...extra }, stdout: 'pipe', stderr: 'ignore' });
    let timedOut = false;
    const timer = setTimeout(() => ((timedOut = true), killTree(proc.pid)), timeoutMs);
    const text = await new Response(proc.stdout).text();
    const code = await proc.exited;
    clearTimeout(timer);
    return { code: timedOut ? 124 : code, out: `$ ${cmd}\n${text}${timedOut ? `\n[gate] timed out after ${Math.round(timeoutMs / 60_000)} min` : ''}` };
  }
  const hashOf = (files: string[]) => createHash('sha1').update(files.map((f) => (existsSync(join(cwd, f)) ? readFileSync(join(cwd, f)) : '')).join('\0')).digest('hex');

  function builtin(g: Def, stage: number): CheckResult {
    const t = Date.now();
    let fails: string[] = [];
    let reason: string | undefined;
    if (g.builtin === 'guard') {
      if (!hasBase) return { name: g.name, stage, status: 'skip', code: 0, seconds: 0, reason: `not applicable: ${base} has no commits yet` };
      const r = guard({ cwd, base, sha: fast ? undefined : head!, cfg });
      warnings.push(...r.warns);
      fails = r.fails.map((f) => `Guard: ${f}`);
      reason = r.warns.length ? `${r.warns.length} warning(s)` : undefined;
    } else {
      const r = runRules(cwd);
      fails = r.fails.map((f) => `Rules: ${f}`);
      reason = `${r.checked} rule(s)`;
    }
    failed.push(...fails);
    return { name: g.name, stage, status: fails.length ? 'fail' : 'pass', code: fails.length ? 1 : 0, seconds: Math.round((Date.now() - t) / 1000), reason };
  }

  async function runCheck(g: Def): Promise<CheckResult> {
    const stage = g.stage;
    const skip = (reason: string): CheckResult => ({ name: g.name, stage, status: 'skip', code: 0, seconds: 0, reason });
    const why = applies(g);
    if (why) return skip(why);
    for (const n of g.needs ?? []) if (results.get(n)?.status === 'fail') return skip(`blocked: ${n} failed`);
    if (g.builtin === 'guard' || g.builtin === 'rules') return builtin(g, stage);

    let cmd = (fast && g.fast_run) || g.run;
    let retryCmd = g.retry;
    let note = '';
    if (g.requires && !Bun.which(g.requires, { PATH: env.PATH })) {
      if (!g.fallback) {
        failed.push(`Check "${g.name}" needs ${g.requires}, which is not installed${g.install ? `: ${g.install}` : ''}`);
        return { name: g.name, stage, status: 'fail', code: 127, seconds: 0, reason: `${g.requires} not installed` };
      }
      cmd = g.fallback;
      note = `${g.requires} not installed; ran the fallback`;
    }
    const holes = [...cmd.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]).filter((h) => h !== 'specs');
    if (holes.length) {
      const p = fills();
      if (p === null) return skip('no package changed');
      for (const h of holes) {
        if (p[h] === undefined) return skip(`{${h}} is not provided by the ${cfg.preset} preset`);
        cmd = cmd.replaceAll(`{${h}}`, p[h]);
      }
    }
    let selection: Selection | undefined;
    if (g.builtin === 'e2e') {
      const files = hasBase && head ? changedFiles(cwd, base) : [];
      const task = o.plan?.tasks.find((t) => t.id === o.task);
      const closer = !!task?.milestone && o.plan?.milestones.find((m) => m.id === task.milestone)?.closer === task.id;
      selection = hasBase && head ? selectE2e({ cfg, base, files, state: o.state, task: o.task, closer }) : { scope: 'all', specs: [], why: ['no merge base: every spec'] };
      if (selection.scope === 'none') return { ...skip('no e2e spec relates to this change'), e2e: selection };
      const specDir = cfg.e2e?.specs ? cfg.e2e.specs.replace(/\/?$/, '/') : '';
      const args = selection.scope === 'all' ? '' : selection.specs.map((s) => `${specDir}${s}`).join(' ');
      cmd = cmd.replaceAll('{specs}', args);
      retryCmd = retryCmd?.replaceAll('{specs}', args);
      log(`e2e: ${selection.scope === 'all' ? 'every spec' : `${selection.specs.length} related spec(s)`} (${selection.why.slice(0, 3).join('; ')}${selection.why.length > 3 ? '; …' : ''})`);
    }

    // The key covers the command too; the stamp lives in the checkout, so only runs that may trust the checkout use it.
    const key = g.cache ? createHash('sha1').update(cmd + '\0' + hashOf(g.cache.key)).digest('hex') : '';
    const stamp = g.cache ? join(cwd, g.cache.stamp) : '';
    if (g.cache && !o.noCache && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === key) {
      return { name: g.name, stage, status: 'pass', code: 0, seconds: 0, reason: `cached: ${g.cache.key.join(', ')} unchanged`, command: cmd };
    }

    const w0 = Date.now();
    const release = g.exclusive ? await lock(`${g.name}`, { log }) : undefined;
    const waited = Math.round((Date.now() - w0) / 1000);
    const t = Date.now();
    const timeout = g.timeout_s * 1000;
    const dir = join(cwd, g.cwd ?? '.');
    let code = 0;
    let out = '';
    let retried = false;
    let phase: 'setup' | 'run' | undefined;
    try {
      if (g.setup) {
        const s = await exec(g.setup, cwd, timeout, g.env);
        out += s.out + '\n';
        code = s.code;
        if (code !== 0) phase = 'setup';
      }
      if (code === 0) {
        const r = await exec(cmd, dir, timeout, g.env);
        out += r.out + '\n';
        code = r.code;
        // One rerun of the failures before a red counts: a flaky browser is not a defect; red twice is red.
        if (code !== 0 && retryCmd) {
          const rr = await exec(retryCmd, dir, timeout, g.env);
          out += rr.out + '\n';
          if (rr.code === 0) (code = 0), (note = 'passed on the rerun of its failures');
          else retried = true;
        }
        if (code !== 0) phase = 'run';
      }
    } finally {
      if (g.teardown) out += (await exec(g.teardown, cwd, 10 * 60_000, g.env)).out + '\n';
      release?.();
    }
    const seconds = Math.round((Date.now() - t) / 1000);
    if (o.logDir) (mkdirSync(o.logDir, { recursive: true }), writeFileSync(join(o.logDir, `${g.name.replace(/[^a-z0-9-]+/gi, '-')}.log`), out));
    if (code === 0 && g.cache) (mkdirSync(dirname(stamp), { recursive: true }), writeFileSync(stamp, key));
    if (code !== 0) failed.push(`Check "${g.name}" (${cmd}) exited ${code}:\n${tail(out, 100)}`);
    log(`${g.name}: ${code === 0 ? 'ok' : `FAILED (${code})`} in ${seconds}s${note ? ` (${note})` : ''}`);
    return { name: g.name, stage, status: code === 0 ? 'pass' : 'fail', code, seconds, waited: waited || undefined, reason: note || undefined, command: cmd, ...(retried ? { retried } : {}), ...(phase ? { phase } : {}), ...(selection ? { e2e: selection } : {}) };
  }

  const stages = [...new Set(defs.map((g) => g.stage))].sort((a, b) => a - b);
  let stop = '';
  for (const s of stages) {
    const batch = defs.filter((g) => g.stage === s);
    if (stop) {
      for (const g of batch) results.set(g.name, { name: g.name, stage: s, status: 'skip', code: 0, seconds: 0, reason: stop });
      continue;
    }
    // A check that `needs` another of the same stage waits for it: run those after the rest of the stage.
    const later = batch.filter((g) => g.needs?.some((n) => batch.some((b) => b.name === n)));
    for (const r of await Promise.all(batch.filter((g) => !later.includes(g)).map(runCheck))) results.set(r.name, r);
    for (const g of later) results.set(g.name, await runCheck(g));
    const red = batch.filter((g) => results.get(g.name)?.status === 'fail').map((g) => g.name);
    if (red.length && (s === 0 || !keepGoing)) stop = `skipped: ${red.join(', ')} failed first`;
  }
  return finish();
}

/** One line per check: stage, name, and why it does not apply (or "applies"). */
export function listChecks(cfg: Config, cwd = cfg.root, fast = false): string[] {
  return checkDefs(cfg, cwd).map((g) => {
    let why = 'applies';
    for (const p of g.when ?? []) if (!existsSync(join(cwd, p))) why = `not applicable: no ${p}`;
    if (why === 'applies' && g.when_contains) {
      const f = join(cwd, g.when_contains.file);
      if (!existsSync(f) || !new RegExp(g.when_contains.pattern).test(readFileSync(f, 'utf8'))) why = `not applicable: ${g.when_contains.file} has no ${g.when_contains.pattern}`;
    }
    if (why === 'applies' && fast && !g.fast) why = 'full runs only';
    return `${g.stage} ${g.name.padEnd(16)} ${why}`;
  });
}
