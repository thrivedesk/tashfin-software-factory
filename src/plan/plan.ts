/**
 * The plan: plan/tasks.yaml (schemas/tasks.schema.json), checked; what is done, what is next, the review tier, and the
 * milestone allow-list the queue honours. A task counts as done when its land commit (`land.commit`, by default
 * `<ID>: <title>`) is on the base branch, or the ledger says it landed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { validate } from '../config/schema.ts';
import { globMatch } from '../core/fsx.ts';
import { baseRef, refExists } from '../core/git.ts';
import { readLedger } from '../core/ledger.ts';
import { TOOL_ROOT } from '../core/paths.ts';
import { sh } from '../core/sh.ts';

export type Milestone = { id: string; title: string; closer?: string; held?: string };
export type Task = {
  id: string;
  title: string;
  milestone?: string;
  deps: string[];
  risk?: 'normal' | 'high';
  problem: string;
  outcome: string;
  invariants?: string[];
  acceptance: string[];
  files?: string[];
  docs?: string[];
  deferred?: string | null;
};
export type Plan = { milestones: Milestone[]; tasks: Task[] };

const SCHEMA = join(TOOL_ROOT, 'schemas', 'tasks.schema.json');

/** plan/tasks.yaml, checked: the schema, unique ids, every dependency earlier in the list (the build order), every
 * milestone a task names declared, every closer a task of its milestone. Throws listing every problem. */
export function loadPlan(cfg: Pick<Config, 'root' | 'plan'>): Plan {
  const file = join(cfg.root, cfg.plan.tasks);
  if (!existsSync(file)) throw new Error(`No plan at ${cfg.plan.tasks}. Write one (docs/design/task-format.md) or ask your agent to run the kickoff.`);
  let raw: any;
  try {
    raw = Bun.YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${cfg.plan.tasks}: not valid YAML: ${(e as Error).message}`);
  }
  return checkPlan(raw, cfg.plan.tasks);
}

export function checkPlan(raw: any, label = 'plan'): Plan {
  const problems = validate(JSON.parse(readFileSync(SCHEMA, 'utf8')), raw ?? {});
  if (!problems.length) {
    const milestones: Milestone[] = raw.milestones ?? [];
    const ms = new Set<string>();
    for (const m of milestones) {
      if (ms.has(m.id)) problems.push(`milestone ${m.id}: declared twice`);
      ms.add(m.id);
    }
    const ids = new Set<string>();
    for (const t of raw.tasks as Task[]) {
      if (ids.has(t.id)) problems.push(`${t.id}: declared twice`);
      for (const d of t.deps) if (!ids.has(d)) problems.push(`${t.id}: depends on ${d}, which is not earlier in the plan`);
      if (t.milestone && !ms.has(t.milestone)) problems.push(`${t.id}: milestone ${t.milestone} is not declared under milestones`);
      ids.add(t.id);
    }
    for (const m of milestones) {
      const closer = m.closer && (raw.tasks as Task[]).find((t) => t.id === m.closer);
      if (m.closer && !closer) problems.push(`milestone ${m.id}: closer ${m.closer} is not a task`);
      else if (closer && closer.milestone !== m.id) problems.push(`milestone ${m.id}: closer ${m.closer} belongs to ${closer.milestone ?? 'no milestone'}`);
    }
  }
  if (problems.length) throw new Error(`${label} has ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return { milestones: raw.milestones ?? [], tasks: raw.tasks };
}

/** A regex for land commit subjects, from the template: `{id}` captures the task id. */
export function landSubject(template: string): RegExp {
  const esc = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = esc.split('\\{id\\}')[0] ?? '';
  return new RegExp(`^${head}([A-Z][A-Z0-9]*-[0-9]+)`);
}

/** Task ids whose land commit is on the base branch (the default branch, or origin's when there is a remote). */
export function landedOnBase(cfg: Pick<Config, 'root' | 'land' | 'project'>): Set<string> {
  const ref = baseRef(cfg.root, cfg.project.default_branch);
  const done = new Set<string>();
  if (!refExists(ref, cfg.root)) return done;
  const re = landSubject(cfg.land.commit);
  for (const s of sh(['git', 'log', '--format=%s', ref], { cwd: cfg.root, timeoutMs: 60_000 }).out.split('\n')) {
    const m = s.match(re);
    if (m) done.add(m[1]);
  }
  return done;
}

/** Done = on the base branch, or landed in the ledger (a PR the queue opened counts once merged, or by the ledger). */
export function doneSet(plan: Plan, cfg: Pick<Config, 'root' | 'land' | 'project'>, state: string): Set<string> {
  const done = landedOnBase(cfg);
  for (const [id, e] of Object.entries(readLedger(state))) if (e.status === 'landed') done.add(id);
  return new Set(plan.tasks.map((t) => t.id).filter((id) => done.has(id)));
}

const heldMilestones = (plan: Plan) => new Set(plan.milestones.filter((m) => m.held).map((m) => m.id));

/** Why a task cannot start now, or undefined when it can (dependencies aside). */
export function notStartable(t: Task, plan: Plan): string | undefined {
  if (t.deferred) return `deferred: ${t.deferred}`;
  if (t.milestone && heldMilestones(plan).has(t.milestone)) return `milestone ${t.milestone} is held: ${plan.milestones.find((m) => m.id === t.milestone)?.held}`;
  return undefined;
}

/** The first task in list order that is not done or excluded, can start, and whose dependencies are all done. */
export function nextTask(plan: Plan, done: Set<string>, exclude: Set<string> = new Set()): Task | null {
  return plan.tasks.find((t) => !done.has(t.id) && !exclude.has(t.id) && !notStartable(t, plan) && t.deps.every((d) => done.has(d))) ?? null;
}

/** The review tier: the task's own `risk`, else high when one of its files matches `review.high_when`. */
export function riskOf(t: Task | undefined, cfg: Pick<Config, 'review'>): { tier: 'high' | 'normal'; why: string } {
  if (!t) return { tier: 'normal', why: 'ad-hoc task' };
  if (t.risk) return { tier: t.risk, why: `the plan says risk: ${t.risk}` };
  const hit = (t.files ?? []).find((f) => globMatch(cfg.review.high_when, f));
  if (hit) return { tier: 'high', why: `${hit} matches review.high_when` };
  return { tier: 'normal', why: 'no risk set and no file in review.high_when' };
}

/** The two specialist lenses beside `code` in a high-tier review (review.high minus code; `security` and `tests`
 * fill in when the project names fewer). */
export function highLenses(cfg: Pick<Config, 'review'>): [string, string] {
  const named = cfg.review.high.filter((l) => l !== 'code');
  const fill = ['security', 'tests'].filter((l) => !named.includes(l));
  const [a, b] = [...named, ...fill];
  return [a, b];
}

// ── The allow-list (<state>/allow): while it exists, only the task ids it lists may start ──

export const allowFile = (state: string) => join(state, 'allow');
export const readAllow = (state: string): Set<string> | undefined =>
  existsSync(allowFile(state)) ? new Set(readFileSync(allowFile(state), 'utf8').split(/\s+/).filter(Boolean)) : undefined;

/** Each milestone's tasks, in plan order. Tasks without a milestone belong to none. */
export const membersOf = (plan: Plan, id: string) => plan.tasks.filter((t) => t.milestone === id);

/** The task ids a milestone (`next` = the first one with work left) and every earlier milestone still need. */
export function allowFor(plan: Plan, done: Set<string>, which: string): { milestone: Milestone | undefined; ids: string[]; blocked: string[] } {
  const left = (m: Milestone) => membersOf(plan, m.id).filter((t) => !done.has(t.id) && !notStartable(t, plan));
  const k = which === 'next' ? plan.milestones.findIndex((m) => !m.held && left(m).length > 0) : plan.milestones.findIndex((m) => m.id === which);
  if (k < 0) {
    if (which === 'next') return { milestone: undefined, ids: [], blocked: [] };
    throw new Error(`unknown milestone ${which} (milestones: ${plan.milestones.map((m) => m.id).join(', ')})`);
  }
  if (plan.milestones[k].held) throw new Error(`milestone ${which} is held: ${plan.milestones[k].held}`);
  const ids = new Set(plan.milestones.slice(0, k + 1).filter((m) => !m.held).flatMap((m) => left(m).map((t) => t.id)));
  const list = plan.tasks.filter((t) => ids.has(t.id));
  const blocked = list.filter((t) => t.deps.some((d) => !done.has(d) && !ids.has(d))).map((t) => `${t.id} (needs ${t.deps.filter((d) => !done.has(d) && !ids.has(d)).join(', ')})`);
  return { milestone: plan.milestones[k], ids: list.map((t) => t.id), blocked };
}

export const writeAllow = (state: string, ids: string[]) => writeFileSync(allowFile(state), ids.join(' ') + '\n');
