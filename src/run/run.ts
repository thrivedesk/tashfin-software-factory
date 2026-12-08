/**
 * The launcher: builds one task end to end in one agent session that keeps its context.
 *
 * 1. Isolation: a git worktree on feat/<id>, its own port block, its own compose project, the lane's build caches, a
 *    run directory outside the repository.
 * 2. One session builds, checks, gets reviewed and fixes. A usage-limit stop is waited out and the same session
 *    resumed, never restarted cold.
 * 3. The launcher never takes the agent's word: it requires a ready review verdict for the exact HEAD, catches up with
 *    the base branch, and runs the full gate itself (no caches) before landing. A disagreement goes back to the agent
 *    with the evidence, a bounded number of times.
 * 4. Land: `main` squashes onto the default branch (pushes when there is a remote, else moves the local branch), `pr`
 *    opens a pull request (refused before building without a remote), `none` keeps the branch.
 * 5. Human gates, both optional: `planGate` stops after the plan, `approveGate` before landing; `approve` continues.
 */
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Config } from '../config/types.ts';
import { buildAgents, drive as driveSession, runSettings, SandboxTampered, sessionCost, type Session } from '../agent/claude.ts';
import { adminChanged, adminFacts, hardenHostGit, restoreAdmin, wrap } from '../agent/sandbox.ts';
import { readJson } from '../core/fsx.ts';
import { baseRef, fetchBase, hasRemote, refExists } from '../core/git.ts';
import { selfCommand, shq } from '../core/paths.ts';
import { must, notify as notifyAs, sh } from '../core/sh.ts';
import { sweepLanes } from '../lanes/disk.ts';
import { laneEnv, laneOf } from '../lanes/env.ts';
import { claimBlock, claimFreeBlock, portBusy, releaseBlock } from '../lanes/ports.ts';
import { ensureWorktree } from '../lanes/worktree.ts';
import { brief as briefOf } from '../plan/brief.ts';
import { highLenses, loadPlan, riskOf, type Plan, type Task } from '../plan/plan.ts';
import { landTask, type LandContext } from './land.ts';

/** The CLI as the agent's shell runs it: in the container when the project has a sandbox, else this Bun. */
export const agentCli = (cfg: Config) => selfCommand(!!cfg.sandbox).map(shq).join(' ');
const LAUNCHER_FIXES = 2;
const MAX_CATCH_UPS = 3;

export type RunOptions = {
  land?: 'pr' | 'main' | 'none';
  guidance?: string;
  briefFile?: string;
  port?: number;
  force?: boolean;
  planGate?: boolean;
  approveGate?: boolean;
  decide?: 'auto' | 'owner';
  reviewRounds?: number;
  fixRounds?: number;
  thorough?: boolean;
  risk?: 'high' | 'normal';
};

/** Everything a later `approve` needs to pick the run up again. */
export type State = {
  id: string;
  title: string;
  land: 'pr' | 'main' | 'none';
  branch: string;
  wt: string;
  RUN: string;
  session: string;
  planGate: boolean;
  approveGate: boolean;
  mode: 'lean' | 'thorough';
  tier: 'high' | 'normal';
  port?: number;
  pid?: number;
};

export const runsDir = (state: string) => join(state, 'runs');
export const runDirs = (state: string) => (existsSync(runsDir(state)) ? readdirSync(runsDir(state)).sort() : []);

const alive = (pid?: number) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** One line per run: directory, outcome, minutes, where it landed. */
export function runsStatus(state: string, id?: string): string[] {
  return runDirs(state)
    .filter((x) => !id || x.startsWith(id + '_'))
    .map((r) => {
      const res = readJson(join(runsDir(state), r, 'result.json'));
      const fin = readJson(join(runsDir(state), r, 'final.json'));
      return `${r.padEnd(34)} ${fin?.outcome ?? res?.status ?? 'running/unknown'}${fin?.minutes !== undefined ? ` · ${fin.minutes} min` : ''}${typeof fin?.cost_usd === 'number' ? ` · ~$${fin.cost_usd.toFixed(2)}` : ''}${fin?.landed ? ` · ${fin.landed}` : ''}`;
    });
}

/** How the agent re-checks its work after a change, by flow. */
const regate = (mode: string) =>
  mode === 'lean'
    ? 'get `$GATE --task <id> --fast` clean, commit, then run `$GATE --task <id> --skip e2e --out $RUN/gate-<n>.json` on HEAD (when the launcher\'s e2e failed, first make the failing specs pass against your own stack)'
    : 're-run the full gate';

/**
 * A review that ran out right after a correction was committed: the last verdict asks for a correction (not a replan)
 * on a strict ancestor of `head`, the tree is clean, and a full gate in `dir` is green on `head`.
 */
export function pendingVerification(dir: string, cwd: string, head: string) {
  const verdict = readJson(join(dir, 'review', 'verdict.json'));
  if (!verdict?.head || verdict.ready || verdict.action === 'replan' || verdict.head === head) return undefined;
  if (sh(['git', 'merge-base', '--is-ancestor', verdict.head, head], { cwd }).code !== 0) return undefined;
  if (sh(['git', 'status', '--porcelain'], { cwd }).out.trim()) return undefined;
  const gate = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => /^gate-\d+\.json$/.test(f))
    .map((f) => join(dir, f))
    .find((f) => {
      const g = readJson(f);
      return g?.green === true && g.full !== false && g.sha === head;
    });
  if (!gate) return undefined;
  const round = Number(verdict.round ?? 0);
  const named = join(dir, 'review', `report-round-${round}.md`);
  return { verdict, round, gate, report: existsSync(named) ? named : join(dir, 'review', 'report.md') };
}

/** Starts a new run of task `id`. Resolves with the outcome (the process is not exited). */
export async function runTask(cfg: Config, state: string, id: string, o: RunOptions = {}): Promise<Final> {
  if (cfg.sandbox) hardenHostGit();
  const remote = hasRemote(cfg.root);
  const BASE_REF = baseRef(cfg.root, cfg.project.default_branch);
  const land = o.land ?? cfg.land.mode;
  if (land === 'pr' && !remote) {
    throw new Error(`land mode "pr" needs a git remote, and this repository has none. Use --land main to squash onto local ${cfg.project.default_branch}, or --land none to keep the branch.`);
  }
  fetchBase(cfg.root, cfg.project.default_branch);
  if (!refExists(BASE_REF, cfg.root)) throw new Error(`${BASE_REF} has no commits yet. Make the first commit on ${cfg.project.default_branch} before building a task.`);
  const decide = o.decide ?? cfg.flow.decide;

  let plan: Plan | undefined;
  let task: Task | undefined;
  let brief: string;
  let title: string;
  if (o.briefFile) {
    brief = readFileSync(o.briefFile, 'utf8');
    title = brief.match(/^#+\s*(.+)$/m)?.[1]?.replace(new RegExp(`^${id}:\\s*`), '') ?? id;
  } else {
    plan = loadPlan(cfg);
    task = plan.tasks.find((x) => x.id === id);
    if (!task) throw new Error(`${id} is not in ${cfg.plan.tasks} (use --brief-file for ad-hoc work)`);
    title = task.title;
    brief = briefOf(task, plan, cfg);
  }
  const twin = runDirs(state)
    .filter((d) => d.startsWith(id + '_'))
    .map((d) => readJson(join(runsDir(state), d, 'state.json')) as State | undefined)
    .find((s) => s?.pid && alive(s.pid) && !existsSync(join(s.RUN, 'final.json')));
  if (twin && !o.force) throw new Error(`${id} is already building (pid ${twin.pid}, ${twin.RUN}). Stop it or pass --force.`);

  const { wt, branch, ahead } = ensureWorktree({ root: cfg.root, state, id, base: BASE_REF, remote });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const RUN = join(runsDir(state), `${id}_${stamp}`);
  mkdirSync(RUN, { recursive: true });

  // The previous attempt ran out of review rounds right after committing the correction its last review asked for,
  // with a green gate on it: verify that first instead of re-reviewing or re-implementing.
  const wtHead = must(['git', 'rev-parse', 'HEAD'], { cwd: wt });
  const prevRun = runDirs(state)
    .filter((d) => d.startsWith(id + '_') && d !== basename(RUN))
    .reverse()
    .find((d) => existsSync(join(runsDir(state), d, 'final.json')));
  const pv = ahead && prevRun ? pendingVerification(join(runsDir(state), prevRun), wt, wtHead) : undefined;
  if (pv) copyFileSync(pv.gate, join(RUN, 'gate-0.json'));
  const earlier = pv
    ? `\nVERIFY FIRST: the previous attempt (${join(runsDir(state), prevRun!)}) ran out of review rounds right after committing the correction its last review asked for. Its round-${pv.round} verdict was on ${pv.verdict.head.slice(0, 7)} with open ${JSON.stringify(pv.verdict.open ?? [])}; HEAD ${wtHead.slice(0, 7)} commits the correction, and its full gate is green on HEAD (copied to $RUN/gate-0.json, which counts as your AGENT_GATE for this HEAD). Do NOT merge ${BASE_REF}, re-implement or change code first. Your first step: review round 1 of this attempt = ONE reviewer with LENS=continuation (the agent type REVIEW names for rounds 2+), ROUND=1, HEAD=${wtHead}, prior report ${pv.report}, prior head ${pv.verdict.head}. Ready on HEAD: run Phase 4 and declare ready. Not ready: merge ${BASE_REF} and continue the normal flow; this round counts toward MAX_REVIEW_ROUNDS.\n`
    : ahead
      ? `\nEARLIER WORK: ${branch} already holds commits from an earlier attempt. Merge ${BASE_REF} into it first, then judge them against the brief like any other code: keep what is right, fix or replace what isn't.\n${ahead}\n`
      : '';

  const mode = o.thorough || cfg.flow.mode === 'thorough' ? 'thorough' : 'lean';
  const risk = o.risk ? { tier: o.risk, why: '--risk' } : riskOf(task, cfg);
  if (!o.risk && risk.tier === 'normal' && (o.planGate || o.approveGate)) Object.assign(risk, { tier: 'high', why: 'human gates requested' });
  const [l1, l2] = highLenses(cfg);
  const st: State = { id, title, land, branch, wt, RUN, session: crypto.randomUUID(), planGate: !!o.planGate, approveGate: !!o.approveGate, mode, tier: risk.tier };
  const review =
    mode === 'thorough'
      ? 'round 1 = the full lens fan-out of Phase 3 (thorough), every lens a `tashfin-reviewer`, then ONE `tashfin-reviewer` with LENS=synthesize. Rounds 2+ = ONE `tashfin-reviewer` with LENS=continuation.'
      : risk.tier === 'high'
        ? `round 1 = \`tashfin-reviewer-fast\` with LENS=code, LENS=${l1} and LENS=${l2}, in parallel in one message, then ONE \`tashfin-reviewer\` with LENS=synthesize. Rounds 2+ = ONE \`tashfin-reviewer\` with LENS=continuation. No other lens.`
        : 'round 1 = ONE `tashfin-reviewer` with LENS=combined (it writes report.md and verdict.json itself; no synthesize). Rounds 2+ = ONE `tashfin-reviewer-fast` with LENS=continuation. No other lens.';
  const e2eLine = cfg.e2e
    ? `$GATE --task ${id} --skip e2e --out $RUN/gate-<n>.json   (your pre-review gate; the launcher runs the e2e specs related to your change on the caught-up HEAD, and every spec when the task closes its milestone or after ${cfg.e2e.full_every} landings without a full run, where a failure an earlier task caused is still yours to fix; run the specs you add or change against your own stack)`
    : `$GATE --task ${id} --out $RUN/gate-<n>.json`;
  const prompt = `TASK: ${id}
RUN: ${RUN}
WORKTREE: ${wt}
BRANCH: ${branch}
BASE: ${BASE_REF}
RULES: ${cfg.project.rules}   (the project's rules file: read it first)
DECISIONS_FILE: ${cfg.plan.decisions}
GATE: ${agentCli(cfg)} gate   (run it from the worktree; full runs check the worktree's HEAD, --fast the working tree)
MODE: ${mode}   (${mode === 'lean' ? 'the lean flow; its rules in your instructions are hard rules, not defaults' : 'the full flow'})
TIER: ${risk.tier}   (${risk.why})
AGENT_GATE: ${mode === 'lean' ? e2eLine : `$GATE --task ${id} --out $RUN/gate-<n>.json   (every check, e2e included)`}
REVIEW: ${review}
MAX_REVIEW_ROUNDS: ${o.reviewRounds ?? cfg.flow.review_rounds}
MAX_FIX_ROUNDS: ${o.fixRounds ?? (mode === 'lean' ? cfg.flow.fix_rounds : cfg.flow.fix_rounds + 1)}
RESTART: ${mode === 'lean' ? 'off (no ladder restart: investigate once, then stuck)' : 'on (once, after the investigation)'}
PLAN_MAX_LINES: ${cfg.flow.plan_max_lines}
PLAN_GATE: ${st.planGate ? 'on' : 'off'}
DECISIONS: ${decide}
STACK: {{STACK}}
${o.guidance ? `GUIDANCE (from the owner): ${o.guidance}\n` : ''}${earlier}
BRIEF:

${brief}
`;
  return execute(cfg, state, st, { prompt, resuming: false, landNow: false, port: o.port, plan });
}

/** Continues a run paused at a human gate. */
export async function approve(cfg: Config, state: string, id: string, revise?: string): Promise<Final> {
  const dir = runDirs(state)
    .filter((x) => x.startsWith(id + '_'))
    .reverse()
    .find((d) => String(readJson(join(runsDir(state), d, 'final.json'))?.outcome ?? '').startsWith('awaiting-'));
  if (!dir) throw new Error(`No run of ${id} is waiting for approval (see: tashfin runs ${id})`);
  const st = readJson(join(runsDir(state), dir, 'state.json')) as State;
  const paused = readJson(join(runsDir(state), dir, 'final.json')).outcome;
  let prompt = '';
  let landNow = false;
  if (paused === 'awaiting-plan') {
    prompt = revise
      ? `The owner reviewed $RUN/plan.md and asks for changes:\n\n${revise}\n\nRevise plan.md accordingly${st.planGate ? ', then pause at the plan gate again (Phase 0.5)' : ' and continue from Phase 1'}.`
      : 'The owner approved $RUN/plan.md. Continue from Phase 1 and finish the task.';
  } else if (revise) {
    prompt = `The owner reviewed the finished work on ${st.branch} and asks for changes:\n\n${revise}\n\nMake them inside the contract, ${regate(st.mode)}, run one continuation review round (owner changes may take one round beyond MAX_REVIEW_ROUNDS), then write $RUN/result.json.`;
  } else landNow = true;
  rmSync(join(st.RUN, 'result.json'), { force: true });
  rmSync(join(st.RUN, 'final.json'), { force: true });
  let plan: Plan | undefined;
  try {
    plan = loadPlan(cfg);
  } catch {
    /* ad-hoc task */
  }
  return execute(cfg, state, st, { prompt, resuming: true, landNow, plan });
}

export type Final = { task: string; outcome: string; head: string; branch: string; run: string; minutes: number; agent: unknown; landed?: string; reason?: string; [k: string]: unknown };

async function execute(cfg: Config, state: string, st: State, x: { prompt: string; resuming: boolean; landNow: boolean; port?: number; plan?: Plan }): Promise<Final> {
  const { id, title, land, branch, wt, RUN } = st;
  const BASE = cfg.project.default_branch;
  const BASE_REF = baseRef(cfg.root, BASE);
  const notify = (msg: string) => notifyAs('Tashfin', `${id}: ${msg}`);
  const { ports } = cfg.lanes;

  if (x.port !== undefined && (Array.from({ length: ports.block }, (_, k) => x.port! + k).some(portBusy) || !claimBlock(x.port))) {
    throw new Error(`A port in ${x.port}-${x.port + ports.block - 1} is in use or claimed`);
  }
  const port = x.port ?? claimFreeBlock({ from: ports.base, block: ports.block, skip: ports.skip });
  const releasePort = () => releaseBlock(port);
  process.on('exit', releasePort);
  st.port = port;
  st.pid = process.pid;
  writeFileSync(join(RUN, 'state.json'), JSON.stringify(st, null, 2));

  const lane = laneOf(cfg, port);
  const env: Record<string, string> = { ...laneEnv(cfg, state, port, { task: id }), TASHFIN_TASK: id, CI: 'true' };
  mkdirSync(env.TASHFIN_LANE_DIR, { recursive: true });
  const named = Object.keys(cfg.lanes.env).map((k) => `${k} ${env[k]}`);
  const stackLine = `ports ${port}-${port + ports.block - 1}${named.length ? ` (${named.join(', ')})` : ''}${env.COMPOSE_PROJECT_NAME ? `; compose project ${env.COMPOSE_PROJECT_NAME}` : ''}; lane directory ${env.TASHFIN_LANE_DIR}. All exported in your environment.`;
  let prompt = x.prompt;
  if (!x.resuming) {
    prompt = prompt.replace('{{STACK}}', stackLine);
    writeFileSync(join(RUN, 'input.md'), prompt);
  } else if (!x.landNow) prompt += `\n\nThis run now uses STACK: ${stackLine}`;

  const compose = () => (cfg.services.compose && existsSync(join(wt, cfg.services.compose)) ? ['docker', 'compose', '-p', env.COMPOSE_PROJECT_NAME, '-f', cfg.services.compose] : undefined);
  const stackDown = () => {
    const c = compose();
    if (c) sh([...c, 'down', '-v', '--remove-orphans'], { cwd: wt, env, timeoutMs: 10 * 60_000 });
  };
  let finished = false;
  const onExit = () => {
    if (!finished) stackDown();
  };
  process.on('exit', onExit);

  const t0 = Date.now();
  const log = (event: string, data: Record<string, unknown> = {}) => {
    const line = JSON.stringify({ at: new Date().toISOString(), event, ...data });
    appendFileSync(join(RUN, 'log.jsonl'), line + '\n');
    if (!process.env.TASHFIN_QUIET) console.log(line);
  };
  writeFileSync(join(RUN, 'agents.json'), JSON.stringify(buildAgents(cfg, st.mode)));
  writeFileSync(join(RUN, 'settings.json'), JSON.stringify(runSettings(cfg), null, 2));
  log(x.resuming ? 'run.resume' : 'run.start', { task: id, branch, worktree: wt, land, port, lane, remote: hasRemote(cfg.root), landNow: x.landNow, mode: st.mode, tier: st.tier });
  for (const sw of sweepLanes(cfg, state, [lane])) log('disk.sweep', sw);

  // The run's names as environment variables too, so `$RUN/…` and `$GATE …` in the agent's shell commands work.
  Object.assign(env, { RUN, TASK: id, BASE: BASE_REF, GATE: `${agentCli(cfg)} gate`, WORKTREE: wt });
  const session: Session = { id: st.session, run: RUN, cwd: wt, env, cfg, log, notify };
  // A sandboxed session that tampers with git's admin files ends the run: nothing it did is trusted or landed.
  let tampered = '';
  const drive = async (...a: Parameters<typeof driveSession>) => {
    if (tampered) return;
    try {
      await driveSession(...a);
    } catch (e) {
      if (!(e instanceof SandboxTampered)) throw e;
      tampered = e.message;
      writeFileSync(join(RUN, 'result.json'), JSON.stringify({ status: 'stuck', reason: tampered }));
    }
  };
  if (!x.landNow) await drive(session, prompt, x.resuming);

  let result: any = x.landNow ? { status: 'ready', reason: 'approved by the owner' } : (readJson(join(RUN, 'result.json')) ?? { status: 'stuck', reason: 'The session ended without writing result.json' });
  let head = must(['git', 'rev-parse', 'HEAD'], { cwd: wt });
  let landLock: (() => void) | undefined;

  const finish = (outcome: string, extra: Record<string, unknown> = {}): Final => {
    stackDown();
    finished = true;
    landLock?.();
    releasePort();
    process.off('exit', onExit);
    process.off('exit', releasePort);
    if (outcome === 'landed' && land === 'main') {
      sh(['git', 'worktree', 'remove', '--force', wt], { cwd: cfg.root });
      sh(['git', 'branch', '-D', branch], { cwd: cfg.root });
    }
    const cost = sessionCost(RUN);
    const fin: Final = { task: id, outcome, head, branch, run: RUN, minutes: Math.round((Date.now() - t0) / 60_000), ...(cost !== undefined ? { cost_usd: cost } : {}), agent: result, ...extra };
    writeFileSync(join(RUN, 'final.json'), JSON.stringify(fin, null, 2));
    log('run.end', { outcome, minutes: fin.minutes, ...extra });
    notify(`${outcome}${extra.landed ? ` (${extra.landed})` : ''}`);
    return fin;
  };

  /** The launcher's own full gate on HEAD, without caches; a red run is retried once on a fresh stack, running only
   * what failed or was blocked (plus the guard). The guard and a conflict are never retried. */
  const fullGate = (): { green: boolean; gate: any } => {
    let first: any = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const again = (first?.gates ?? []).filter((r: any) => (r.status === 'fail' && !r.retried) || (r.status === 'skip' && /^blocked/.test(r.reason ?? ''))).map((r: any) => r.name as string);
      if (attempt === 2 && first?.sha === head && !again.length) {
        log('final-gate.no-rerun', { head, reason: 'every failure already reran once on this commit' });
        break;
      }
      const rerun = attempt === 2 && first?.sha === head ? ['guard', ...again] : null;
      log('final-gate.start', { head, attempt, ...(rerun ? { only: rerun } : {}) });
      const out = join(RUN, rerun ? 'final-gate-rerun.json' : 'final-gate.json');
      const gateArgs = [...selfCommand(!!cfg.sandbox), 'gate', '--task', id, '--no-cache', '--out', out, ...(rerun ? ['--only', [...new Set(rerun)].join(',')] : [])];
      // With a sandbox, the project's checks (code the agent wrote) run in the container too, never on the host.
      // The checks never commit: the git directory is read-only for them, and the worktree's .git file is checked after.
      const boxed = wrap(cfg, gateArgs, { cwd: wt, run: RUN, env, gitReadOnly: true, roFiles: [[join(state, 'e2e-full.json'), join(RUN, 'sandbox-state', 'e2e-full.json')]] });
      const facts = boxed ? adminFacts(wt) : undefined;
      const g = boxed ? sh(boxed.argv, { cwd: wt, env: boxed.env, timeoutMs: 3 * 3600_000 }) : sh(gateArgs, { cwd: wt, env, timeoutMs: 3 * 3600_000 });
      boxed?.cleanup();
      if (facts && adminChanged(facts)) {
        restoreAdmin(facts);
        log('sandbox.tampered', { paths: facts.paths, during: 'final-gate' });
        tampered = 'The final check changed the worktree\'s git admin files (.git, commondir, gitdir or config.worktree); they were put back and nothing lands.';
        return { green: false, gate: { green: false, failed: [tampered] } };
      }
      let gate = readJson(out);
      if (rerun && gate) {
        const ran = new Map((gate.gates ?? []).filter((r: any) => r.reason !== 'not selected (--only)').map((r: any) => [r.name, r]));
        gate = { ...gate, partial: false, rerun: [...ran.keys()], gates: (first.gates ?? []).map((r: any) => ran.get(r.name) ?? r) };
        writeFileSync(join(RUN, 'final-gate.json'), JSON.stringify(gate, null, 2));
      }
      if (attempt === 1) first = gate;
      if (g.code === 0 && gate?.green && gate.sha === head) {
        log('final-gate.green', { head, gates: gate.gates });
        return { green: true, gate };
      }
      log('final-gate.red', { head, attempt, failed: gate?.failed?.map((f: string) => f.slice(-600)) });
      if ((gate?.failed ?? []).some((f: string) => /^Guard: /.test(f) || f.includes('Uncommitted changes'))) break;
      stackDown();
    }
    return { green: false, gate: readJson(join(RUN, 'final-gate.json')) };
  };

  const contains = (cwd: string) => sh(['git', 'merge-base', '--is-ancestor', BASE_REF, head], { cwd }).code === 0;
  const behind = () => (fetchBase(wt, BASE), !contains(wt));
  const landing = land === 'main' && (!st.approveGate || x.landNow);
  const takeLock = async () => {
    if (landLock) return;
    const { lock } = await import('../gate/lock.ts');
    landLock = await lock(`land-${cfg.project.name}`, { log: (s) => log('land.wait', { s }) });
  };
  const dropLock = () => {
    landLock?.();
    landLock = undefined;
  };

  let verdict: any;
  let gate: any;
  let fixes = 0;
  let catchUps = 0;
  let reviewed = head;
  let verified = false;
  const maxReviewRounds = Number(prompt.match(/^MAX_REVIEW_ROUNDS: (\d+)/m)?.[1] ?? (existsSync(join(RUN, 'input.md')) ? readFileSync(join(RUN, 'input.md'), 'utf8').match(/^MAX_REVIEW_ROUNDS: (\d+)/m)?.[1] : undefined) ?? cfg.flow.review_rounds);
  for (;;) {
    if (result.status === 'awaiting-plan') return finish('awaiting-plan', { plan: join(RUN, 'plan.md') });
    const pv = result.status === 'stuck' && !verified && !x.landNow ? pendingVerification(RUN, wt, head) : undefined;
    if (pv && pv.round >= maxReviewRounds) {
      verified = true;
      const before = head;
      log('final-verify.start', { head, reviewed: pv.verdict.head, round: pv.round + 1, open: pv.verdict.open, gate: pv.gate });
      await drive(
        session,
        `FINAL VERIFICATION: you stopped as stuck because MAX_REVIEW_ROUNDS (${maxReviewRounds}) ran out, but HEAD ${head} commits a correction after your last verdict (round ${pv.round} on ${pv.verdict.head}, open ${JSON.stringify(pv.verdict.open ?? [])}) and ${pv.gate} is green on it. Run exactly ONE more review round, verification only: ONE reviewer with LENS=continuation, of the agent type REVIEW names for rounds 2+, ROUND=${pv.round + 1}, HEAD=${head}, prior report ${pv.report}. Tell it to verify the open findings and that the delta ${pv.verdict.head.slice(0, 7)}..${head.slice(0, 7)} adds no new scope. Change no code and commit nothing. If $RUN/review/verdict.json is ready for HEAD, run Phase 4 and write $RUN/result.json with status ready and gate ${pv.gate}. Otherwise write result.json with status stuck and the remaining findings as the reason.`,
        true,
      );
      result = readJson(join(RUN, 'result.json')) ?? { status: 'stuck', reason: 'The session ended without writing result.json' };
      head = must(['git', 'rev-parse', 'HEAD'], { cwd: wt });
      log('final-verify.end', { status: result.status, head });
      if (head !== before) return finish('stuck', { reason: `Final verification changed HEAD ${before.slice(0, 7)} to ${head.slice(0, 7)}; it may only review. Last reason: ${result.reason ?? ''}` });
      reviewed = head;
      continue;
    }
    if (result.status !== 'ready') return finish(result.status ?? 'stuck', { reason: result.reason });

    let problem = '';
    let catchup = false;
    verdict = readJson(join(RUN, 'review', 'verdict.json'));
    if (!verdict?.ready || verdict.head !== reviewed) {
      problem = `The launcher found no ready review verdict for HEAD ${reviewed} (verdict.json: ${JSON.stringify(verdict)}).`;
    } else {
      if (landing && behind()) {
        if (catchUps++ >= MAX_CATCH_UPS) return finish('refused', { reason: `${BASE} kept moving: ${MAX_CATCH_UPS} catch-ups without landing` });
        const from = head;
        if (sh(['git', 'merge', '--no-edit', '-q', BASE_REF], { cwd: wt }).code === 0) {
          head = must(['git', 'rev-parse', 'HEAD'], { cwd: wt });
          log('catchup.merged', { from, head });
        } else {
          const files = sh(['git', 'diff', '--name-only', '--diff-filter=U'], { cwd: wt }).out.trim();
          sh(['git', 'merge', '--abort'], { cwd: wt });
          catchup = true;
          problem = `Another task landed on ${BASE} while you built, and merging ${BASE_REF} into ${branch} conflicts in:\n${files}\n\nMerge ${BASE_REF} and resolve the conflicts keeping both tasks' work.`;
        }
      }
      if (!problem) {
        const fg = fullGate();
        gate = fg.gate;
        if (tampered) {
          dropLock();
          return finish('refused', { reason: tampered });
        }
        if (!fg.green) {
          catchup = head !== reviewed;
          const failures = (gate?.failed ?? []).map((f: string) => f.slice(-3000)).join('\n\n');
          problem = catchup
            ? `Another task landed on ${BASE} while you built. Merging it into ${branch} was clean, but the launcher's full gate is red on the merged HEAD ${head}:\n\n${failures}`
            : `The launcher's own full gate is red on ${head}. Failures:\n\n${failures}`;
        } else if (!landing) {
          break;
        } else {
          await takeLock();
          if (!behind()) break; // holding the land lock: land exactly what the gate passed
          log('catchup.raced', { head, hint: 'another lane landed during the gate; catching up under the land lock' });
          continue;
        }
      }
    }
    dropLock();
    if (!catchup && (fixes++ >= LAUNCHER_FIXES || x.landNow)) return finish('refused', { reason: problem.slice(0, 2000) });
    log(catchup ? 'catchup.agent' : 'launcher.fix', { fix: fixes, catchUps, problem: problem.slice(0, 500) });
    await drive(
      session,
      catchup
        ? `${problem}\n\nFix it on your branch, ${regate(st.mode)}, run a continuation review round for the new HEAD, and write $RUN/result.json again.`
        : `${problem}\n\nYour result.json said ready, but the launcher checks for itself. Find the cause: if it is the code, fix it; if it is the environment, prove it in implementation.md and re-run. Then ${regate(st.mode)}, run a continuation review round for the new HEAD, and write $RUN/result.json again.`,
      true,
    );
    if (tampered) return finish('stuck', { reason: tampered });
    result = readJson(join(RUN, 'result.json')) ?? { status: 'stuck', reason: 'The session ended without writing result.json' };
    head = must(['git', 'rev-parse', 'HEAD'], { cwd: wt });
    reviewed = head;
  }

  const decided = existsSync(join(RUN, 'decisions.md')) ? readFileSync(join(RUN, 'decisions.md'), 'utf8') : '';
  if (st.approveGate && !x.landNow) return finish('awaiting-approval', { review: join(RUN, 'review', 'report.md'), decisions: decided ? join(RUN, 'decisions.md') : undefined });
  if (land === 'none') return finish('ready', { landed: 'kept local' });

  const ctx: LandContext = { cfg, state, id, title, branch, wt, RUN, head, gate, verdict, decided, log, plan: x.plan };
  const landed = await landTask(ctx, land);
  return finish(landed.ok ? 'landed' : 'refused', landed.ok ? { landed: landed.where } : { reason: landed.reason });
}
