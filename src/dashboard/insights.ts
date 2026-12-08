/**
 * Where a run spent its time, whether its review found and fixed real problems, and what its final check ran and how
 * long each check took. Read-only analysis of one run directory (log.jsonl, session.jsonl, gate-*.json, review/,
 * final-gate.json), used by the dashboard's live view and its reports.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mtimeMs as mtime, num, readJson, readJsonl as jsonl } from '../core/fsx.ts';

const ms = (t?: string) => (t ? Date.parse(t) : NaN);

export type Interval = { from: number; to: number; label: string; detail?: string };

/** What kind of work a tool call was, in plain words. */
export function category(tool: any): string {
  const i = tool.input ?? {};
  switch (tool.name) {
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': return 'Writing code';
    case 'Read': case 'Grep': case 'Glob': return 'Reading code';
    case 'WebFetch': case 'WebSearch': return 'Checking official docs';
    case 'Agent': case 'Task': return 'Helpers (research, review)';
    case 'Bash': return commandCategory(String(i.command ?? ''));
    default: return 'Organising';
  }
}

/** A shell command's kind of work, for any stack. */
export function commandCategory(c: string): string {
  if (/(\bcli\.ts'?|\btashfin) gate\b/.test(c)) return 'Running all checks (gate)';
  if (/playwright|cypress/.test(c)) return 'Browser tests';
  if (/\b(nextest|pytest|vitest|jest|mocha|rspec|phpunit)\b|\b(cargo|go|npm|pnpm|yarn|bun|dotnet|mix) (run )?test\b/.test(c)) return 'Tests';
  if (/\b(clippy|fmt|biome|eslint|prettier|ruff|black|mypy|pyright|tsc|typecheck|lint|rubocop|golangci-lint)\b/.test(c)) return 'Lint, format and types';
  if (/\b(npm|pnpm|yarn|bun) (ci|install|add)\b|\bpip install\b|\bcargo (add|update|fetch)\b|\bgo mod\b/.test(c)) return 'Dependencies';
  if (/\bbuild\b|\bcargo (check|run)\b|\bcompile\b/.test(c)) return 'Build';
  if (/docker( compose|-compose)?\b/.test(c)) return 'Stack (docker compose)';
  if (/^\s*(git|gh) / .test(c) || /git (commit|merge|diff|log|status)/.test(c)) return 'Git';
  if (/curl|wget/.test(c)) return 'Downloading and inspecting';
  return 'Other commands';
}

/** Short description of one tool call for the "slowest" list. */
function what(tool: any): string {
  const i = tool.input ?? {};
  const f = (p?: string) => String(p ?? '').replace(/^.*\/worktrees\/[^/]+\//, '').replace(/^.*\/runs\/[^/]+\//, 'run/');
  if (tool.name === 'Bash') {
    if (i.description) return String(i.description).slice(0, 140);
    const c = String(i.command ?? '').replace(/\S*\/(runs|worktrees)\/[^ /]+/g, '').replace(/\s*2>&1.*$/s, '');
    return `${category(tool)}: ${c.slice(0, 70)}`;
  }
  if (tool.name === 'Agent' || tool.name === 'Task') return String(i.description ?? '');
  if (i.file_path) return `${tool.name} ${f(i.file_path)}`;
  return `${tool.name} ${String(i.pattern ?? i.url ?? i.query ?? '').slice(0, 100)}`;
}

/** Sum each label's time over the run, highest-priority label winning where intervals overlap. */
function sweep(intervals: Interval[], priority: string[], from: number, to: number, fallback: (t: number) => string) {
  const cuts = [...new Set([from, to, ...intervals.flatMap((i) => [i.from, i.to])])].filter((t) => t >= from && t <= to).sort((a, b) => a - b);
  const total: Record<string, number> = {};
  for (let k = 0; k < cuts.length - 1; k++) {
    const mid = (cuts[k] + cuts[k + 1]) / 2;
    const here = intervals.filter((i) => i.from <= mid && i.to > mid).map((i) => i.label);
    const label = priority.find((p) => here.includes(p)) ?? fallback(mid);
    total[label] = (total[label] ?? 0) + (cuts[k + 1] - cuts[k]);
  }
  return total;
}

/** Findings and statuses in one review report (report-round-N.md). */
function reviewRound(file: string) {
  const text = readFileSync(file, 'utf8');
  const verdict = (text.match(/\*\*Verdict:([^*]+)\*\*/)?.[1] ?? '').trim();
  const ready = /^ready/i.test(verdict);
  const counts: Record<string, number> = { critical: 0, important: 0, suggestion: 0 };
  const findings: { id: string; severity: string; title: string }[] = [];
  let sev = '';
  for (const line of text.split('\n')) {
    const h = line.match(/^###\s+(Critical|Important|Suggestions?)\b/i);
    if (h) { sev = h[1].toLowerCase().replace(/s$/, ''); continue; }
    if (/^##\s/.test(line)) { sev = ''; continue; }
    // Reports write a finding as "#### R1. title", "**R1: title.**" or "- **R6** [lens] title".
    const f = line.match(/^(?:#{3,4}\s+|-\s+)?\*{0,2}(R\d+)\b\*{0,2}[.:]?\*{0,2}\s*(.*)/);
    if (f && sev) { counts[sev] = (counts[sev] ?? 0) + 1; findings.push({ id: f[1], severity: sev, title: f[2].replace(/\*\*/g, '').replace(/\s*sources:.*$/, '').slice(0, 200) }); }
  }
  // A continuation round's "## Prior findings" table: | R1 | [severity |] fixed at abc / still open | evidence |
  const section = text.split(/^## /m).find((x) => /^Prior findings/i.test(x)) ?? '';
  const prior = section.split('\n').map((l) => l.split('|').map((c) => c.replace(/\*\*/g, '').trim())).filter((c) => /^R\d+\b/.test(c[1] ?? '')).map((c) => ({
    id: c[1].match(/^R\d+/)![0],
    status: c.slice(2).find((x) => /fixed|open|regress|declined|withdrawn|not /i.test(x)) ?? c[2] ?? '',
  }));
  const fixed = prior.filter((p) => /^fixed/i.test(p.status)).length;
  const open = prior.filter((p) => /open|not fixed|regress/i.test(p.status)).length;
  return { verdict, ready, counts, findings, prior, fixed, open };
}

export function analyze(R: string) {
  const log = jsonl(join(R, 'log.jsonl'));
  const startAt = ms(log.find((e: any) => e.event === 'run.start' || e.event === 'run.resume')?.at);
  const end = log.find((e: any) => e.event === 'run.end');
  const now = Date.now();
  const endAt = end ? ms(end.at) : now;
  const fin = readJson(join(R, 'final.json'));
  const agentEnd = Math.min(mtime(join(R, 'result.json')) || endAt, endAt);
  const planAt = mtime(join(R, 'plan.md'));

  // Tool calls of the main session, and helper sessions (subagents) by their own first/last message.
  const session = jsonl(join(R, 'session.jsonl'));
  const uses = new Map<string, { tool: any; at: number }>();
  const calls: { cat: string; what: string; from: number; to: number }[] = [];
  const helperSpan = new Map<string, { from: number; to: number }>();
  for (const m of session) {
    const at = ms(m.timestamp);
    if (! Number.isFinite(at)) continue;
    if (m.parent_tool_use_id) {
      const h = helperSpan.get(m.parent_tool_use_id) ?? { from: at, to: at };
      h.from = Math.min(h.from, at); h.to = Math.max(h.to, at);
      helperSpan.set(m.parent_tool_use_id, h);
      continue;
    }
    for (const c of m.message?.content ?? []) {
      if (m.type === 'assistant' && c.type === 'tool_use') uses.set(c.id, { tool: c, at });
      if (m.type === 'user' && c.type === 'tool_result' && uses.has(c.tool_use_id)) {
        const u = uses.get(c.tool_use_id)!;
        calls.push({ cat: category(u.tool), what: what(u.tool), from: u.at, to: at });
      }
    }
  }
  const helpers = [...helperSpan.entries()].map(([id, s]) => {
    const u = uses.get(id);
    return { id, type: u?.tool.input?.subagent_type ?? '', what: u ? what(u.tool) : 'helper', from: s.from, to: s.to };
  });

  // Check runs: the agent's (gate-N) and the launcher's final one.
  const gateFiles = readdirSync(R).filter((f) => /^gate-\d+\.json$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
  const gateRun = (f: string, label: string) => {
    const g = readJson(join(R, f)) ?? {};
    // Gate files sit in a directory the agent can write: every value is coerced before it reaches a page.
    const checks = (Array.isArray(g.gates) ? g.gates : []).map((x: any) => ({
      name: String(x?.name ?? ''),
      ok: x?.code === 0,
      status: String(x?.status ?? (x?.code === 0 ? 'pass' : 'fail')),
      seconds: num(x?.seconds),
      waited: num(x?.waited),
      reason: String(x?.reason ?? ''),
    }));
    const secs = checks.reduce((a: number, x: { seconds: number }) => a + x.seconds, 0);
    const to = ms(g.at) || mtime(join(R, f));
    const slow = [...checks].sort((a, b) => b.seconds - a.seconds)[0];
    // Gates of one stage run in parallel, so a run's wall time is its own `seconds` (older files: the sum).
    const wall = num(g.seconds, secs);
    return {
      label,
      file: f,
      green: g.green === true,
      full: g.full === true,
      sha: typeof g.sha === 'string' ? g.sha : undefined,
      from: to - wall * 1000,
      to,
      seconds: wall,
      checks,
      slowest: slow ? `${slow.name} ${Math.round((slow.seconds / 60) * 10) / 10} min` : '',
      failed: (Array.isArray(g.failed) ? g.failed : []).map((x: unknown) => String(x).split('\n')[0].slice(0, 200)),
    };
  };
  const gates = gateFiles.map((f) => gateRun(f, f.replace('.json', '')));
  const finalStarts = log.filter((e: any) => e.event === 'final-gate.start');
  const finalEnds = log.filter((e: any) => e.event === 'final-gate.green' || e.event === 'final-gate.red');
  const finals = finalStarts.map((s: any, k: number) => ({ from: ms(s.at), to: finalEnds[k] ? ms(finalEnds[k].at) : endAt, green: finalEnds[k]?.event === 'final-gate.green' }));
  const finalGate = existsSync(join(R, 'final-gate.json')) ? gateRun('final-gate.json', 'final check') : undefined;

  // Review rounds.
  const rdir = join(R, 'review');
  const roundFiles = existsSync(rdir) ? readdirSync(rdir).filter((f) => /^report-round-\d+\.md$/.test(f)).sort((a, b) => parseInt(a.slice(13)) - parseInt(b.slice(13))) : [];
  const reviewers = helpers.filter((h) => /reviewer/.test(h.type) || /review|lens|synthesi|continuation/i.test(h.what));
  let prev = startAt;
  const rounds = roundFiles.map((f, k) => {
    const at = mtime(join(rdir, f));
    const mine = reviewers.filter((h) => h.to <= at + 60_000 && h.to > prev);
    const from = mine.length ? Math.min(...mine.map((h) => h.from)) : at;
    prev = at + 60_000;
    return { round: k + 1, file: `review/${f}`, from, to: at, reviewers: mine.length, ...reviewRound(join(rdir, f)) };
  });
  const firstReview = rounds.length ? rounds[0].from : Infinity;

  // Time per step (wall clock; where things overlap the higher-priority step counts).
  const intervals: Interval[] = [
    ...finals.map((f) => ({ from: f.from, to: f.to, label: 'Final check by the launcher' })),
    ...gates.map((g) => ({ from: g.from, to: g.to, label: 'Running all checks' })),
    ...rounds.map((r) => ({ from: r.from, to: r.to, label: 'Independent review' })),
    ...(Number.isFinite(planAt) ? [{ from: startAt, to: planAt, label: 'Reading the task and planning' }] : []),
 ];
  const PRIORITY = ['Final check by the launcher', 'Running all checks', 'Independent review', 'Reading the task and planning'];
  const lastFinalGreen = finals.filter((f) => f.green).map((f) => f.to).pop();
  const byStep = sweep(intervals, PRIORITY, startAt, endAt, (t) => {
    if (lastFinalGreen && t > lastFinalGreen) return 'Landing';
    if (t > agentEnd) return 'Launcher (between steps)';
    return t > firstReview ? 'Fixing what the review found' : 'Building code and tests';
  });
  const ORDER = ['Reading the task and planning', 'Building code and tests', 'Running all checks', 'Independent review', 'Fixing what the review found', 'Final check by the launcher', 'Landing', 'Launcher (between steps)'];
  const steps = ORDER.filter((l) => byStep[l]).map((l) => ({ label: l, minutes: Math.round(byStep[l] / 6000) / 10 }));
  const totalMin = Math.round((endAt - startAt) / 6000) / 10;
  const longest = [...steps].sort((a, b) => b.minutes - a.minutes)[0]?.label;

  // Where the agent's own calls went, and the slowest single operations.
  const byCat: Record<string, number> = {};
  for (const c of calls) byCat[c.cat] = (byCat[c.cat] ?? 0) + (c.to - c.from);
  const categories = Object.entries(byCat).map(([cat, t]) => ({ cat, minutes: Math.round(t / 6000) / 10, count: calls.filter((c) => c.cat === cat).length })).sort((a, b) => b.minutes - a.minutes);
  const ops = [
    ...calls.filter((c) => c.cat !== 'Helpers (research, review)').map((c) => ({ what: c.what, kind: c.cat, minutes: (c.to - c.from) / 60000 })),
    ...helpers.map((h) => ({ what: h.what, kind: 'Helper', minutes: (h.to - h.from) / 60000 })),
    ...[...gates, ...(finalGate ? [finalGate] : [])].flatMap((g) => g.checks.filter((c: any) => c.status !== 'skip').map((c: any) => ({ what: `${c.name} (${g.label})`, kind: 'Check', minutes: c.seconds / 60 }))),
 ].sort((a, b) => b.minutes - a.minutes).slice(0, 12).map((o) => ({ ...o, minutes: Math.round(o.minutes * 10) / 10 }));

  // Did the review work? Did the final check really check the landed commit?
  // A later report may restate earlier findings; each id counts once, in the round that first raised it.
  const seen = new Set<string>();
  for (const r of rounds) {
    r.findings = r.findings.filter((x) => ! seen.has(x.id) && x.title.length > 3);
    r.findings.forEach((x) => seen.add(x.id));
    r.counts = { critical: 0, important: 0, suggestion: 0 };
    r.findings.forEach((x) => { r.counts[x.severity] = (r.counts[x.severity] ?? 0) + 1; });
  }
  const raised = rounds.reduce((a, r) => a + r.findings.length, 0);
  const last = rounds[rounds.length - 1];
  const review = {
    rounds: rounds.length,
    raised,
    bySeverity: rounds.reduce((a: Record<string, number>, r) => { for (const k in r.counts) a[k] = (a[k] ?? 0) + r.counts[k]; return a; }, {}),
    fixedVerified: new Set(rounds.flatMap((r) => r.prior.filter((p) => /^fixed/i.test(p.status)).map((p) => p.id))).size,
    leftOpen: last ? last.prior.filter((p) => /open/i.test(p.status)).length + last.findings.length : 0,
    approved: !! last?.ready,
  };
  const final = finalGate ? {
    ...finalGate,
    matchesLanded: !! fin?.head && finalGate.sha === fin.head,
    landedHead: fin?.head,
    attempts: finals.length,
  } : undefined;

  // Time per gate: every check run of this run (the agent's and the launcher's), skipped gates left out.
  const perGate = new Map<string, { runs: number; seconds: number; max: number; failed: number; waited: number }>();
  for (const g of [...gates, ...(finalGate ? [finalGate] : [])]) for (const c of g.checks as any[]) {
    if (c.status === 'skip') continue;
    const e = perGate.get(c.name) ?? { runs: 0, seconds: 0, max: 0, failed: 0, waited: 0 };
    e.runs++; e.seconds += c.seconds; e.max = Math.max(e.max, c.seconds); e.failed += c.ok ? 0 : 1; e.waited += c.waited;
    perGate.set(c.name, e);
  }
  const gateTimes = [...perGate.entries()].map(([name, e]) => ({ name, runs: e.runs, avgSeconds: Math.round(e.seconds / e.runs), maxSeconds: e.max, totalSeconds: e.seconds, failed: e.failed, waitedSeconds: e.waited })).sort((x, y) => y.totalSeconds - x.totalSeconds);

  return { run: R, startAt, endAt, done: !! end, outcome: end?.outcome, totalMin, steps, longest, categories, ops, gates, rounds, review, final, gateTimes, helpers: helpers.length };
}
