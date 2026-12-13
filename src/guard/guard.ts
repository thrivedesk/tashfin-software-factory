/**
 * The guard: the first check of every gate, run on the diff a task made. It enforces what no agent may change on its
 * own: protected paths (the factory's config and rules, CI, whatever the project lists), added lines matching a
 * forbidden pattern (a skipped test, a silenced lint, a loosened setting), added secrets files, and merge conflicts
 * with the base branch. Removed lines in watched config files are warnings for the reviewer.
 *
 * Patterns come from the project's tashfin.yaml and its preset; the guard itself knows no language.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config, ForbidRule } from '../config/types.ts';
import { globMatch } from '../core/fsx.ts';
import { sh } from '../core/sh.ts';

export type GuardResult = { fails: string[]; warns: string[] };

/** Lines above an added line that `unless_near` may match (a reason comment, a SAFETY note). */
const NEAR = 5;

/** Line ranges (1-based, inclusive) of test regions: from each line matching `open` to the brace closing it. */
export function testRegions(lines: string[], open: RegExp): [number, number][] {
  const out: [number, number][] = [];
  lines.forEach((l, i) => {
    if (!open.test(l)) return;
    let depth = 0;
    let opened = false;
    let end = lines.length - 1;
    outer: for (let k = i; k < lines.length; k++) {
      for (const ch of lines[k].replace(/\/\/.*$/, '')) {
        if (ch === '{') (depth++, (opened = true));
        else if (ch === '}' && --depth === 0 && opened) {
          end = k;
          break outer;
        }
      }
      if (!opened && k > i && /;\s*$/.test(lines[k])) {
        end = k;
        break;
      }
    }
    out.push([i + 1, end + 1]);
  });
  return out;
}

/**
 * Checks the change from `base` to `sha` (committed), or, without `sha`, the working tree against the merge base
 * (tracked changes plus untracked files: `tashfin gate --fast`).
 */
/** Thrown when git cannot answer the guard: the guard then fails, because it judged nothing. */
class GitFailed extends Error {}

export function guard(o: { cwd: string; base: string; sha?: string; cfg: Pick<Config, 'guard'> }): GuardResult {
  try {
    return judge(o);
  } catch (e) {
    if (!(e instanceof GitFailed)) throw e;
    return { fails: [`The guard could not read the change (${e.message}), so it judged nothing: the guard fails closed`], warns: [] };
  }
}

function judge(o: { cwd: string; base: string; sha?: string; cfg: Pick<Config, 'guard'> }): GuardResult {
  const g = o.cfg.guard;
  const fails: string[] = [];
  const warns: string[] = [];
  // Repository attributes must not change what the guard sees: no textconv, no external diff, binary as text.
  // File names are literal pathspecs: a name such as ":(glob)**" must not widen or empty the diff it asks for.
  // Any other exit code than the expected ones fails the guard: an empty answer must never read as "clean".
  const git = (args: string[], ok: number[] = [0]) => {
    const r = sh(['git', '-c', 'core.quotePath=false', '-c', 'core.attributesFile=/dev/null', ...args], { cwd: o.cwd, timeoutMs: 120_000, env: { GIT_LITERAL_PATHSPECS: '1' } });
    if (!ok.includes(r.code)) throw new GitFailed(`git ${args[0]} exited ${r.code}`);
    return r;
  };
  const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '--no-renames'];
  const rules = g.forbid_added.map((r: ForbidRule) => ({ ...r, re: new RegExp(r.pattern), near: r.unless_near ? new RegExp(r.unless_near) : undefined }));
  const testOpen = g.test_region ? new RegExp(g.test_region) : undefined;

  // NUL-separated status and names: no quoting, renames as delete + add, so both paths are judged.
  const range = o.sha ? [`${o.base}...${o.sha}`] : [git(['merge-base', o.base, 'HEAD'], [0, 1]).out.trim() || o.base];
  const status = git([...DIFF, '--name-status', '-z', ...range]).out.split('\0');
  const names: string[] = [];
  const added = new Set<string>();
  for (let i = 0; i + 1 < status.length; i += 2) {
    names.push(status[i + 1]);
    if (status[i] === 'A') added.add(status[i + 1]);
  }
  const untracked: string[] = [];
  if (!o.sha) {
    untracked.push(...git(['ls-files', '-z', '--others', '--exclude-standard']).out.split('\0').filter(Boolean));
    for (const f of untracked) (names.push(f), added.add(f));
  }
  for (const n of names) {
    if (globMatch(g.protected, n)) fails.push(`Edits protected path ${n}`);
    if (added.has(n) && globMatch(g.secrets, n)) fails.push(`Adds ${n}, which matches a secrets pattern; secrets never go in the repository`);
  }

  const cache = new Map<string, string[]>();
  const post = (f: string) => {
    if (!cache.has(f)) {
      let text = '';
      if (o.sha) text = git(['cat-file', 'blob', `${o.sha}:${f}`]).out;
      else {
        try {
          text = readFileSync(join(o.cwd, f), 'utf8');
        } catch {
          /* deleted */
        }
      }
      cache.set(f, text.split('\n'));
    }
    return cache.get(f)!;
  };
  const regions = new Map<string, [number, number][]>();
  const inTest = (f: string, n: number) => {
    if (globMatch(g.test_paths, f)) return true;
    if (!testOpen) return false;
    if (!regions.has(f)) regions.set(f, testRegions(post(f), testOpen));
    return regions.get(f)!.some(([a, b]) => n >= a && n <= b);
  };
  const above = (f: string, n: number) => post(f).slice(Math.max(0, n - 1 - NEAR), n - 1).join('\n');

  const check = (f: string, n: number, l: string) => {
    for (const r of rules) {
      if (r.in && !globMatch(r.in, f)) continue;
      if (!r.re.test(l)) continue;
      if (r.near && r.near.test(l + '\n' + above(f, n))) continue;
      if (r.outside_tests && inTest(f, n)) continue;
      fails.push(`${f}:${n}: ${r.reason} → ${l.trim().slice(0, 160)}`);
    }
  };

  // One diff per file, parsed by hunk counts: a content line that looks like a header is still content.
  for (const file of names.filter((n) => !untracked.includes(n))) {
    const diff = git([...DIFF, '--unified=0', ...range, '--', file]).out.split('\n');
    let i = diff.findIndex((l) => l.startsWith('@@'));
    while (i >= 0 && i < diff.length) {
      const h = diff[i].match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (!h) {
        i++;
        continue;
      }
      let oldLeft = h[1] === undefined ? 1 : Number(h[1]);
      let newLeft = h[3] === undefined ? 1 : Number(h[3]);
      let n = Number(h[2]);
      i++;
      while ((oldLeft > 0 || newLeft > 0) && i < diff.length) {
        const line = diff[i++];
        if (line.startsWith('\\')) continue; // "\ No newline at end of file"
        if (line.startsWith('-') && oldLeft > 0) {
          oldLeft--;
          const removed = line.slice(1).trim();
          if (removed && !/^(#|\/\/)/.test(removed) && globMatch(g.forbid_removed_lines_in, file)) warns.push(`${file}: removes \`${removed.slice(0, 120)}\`; make sure no check got looser`);
        } else if (line.startsWith('+') && newLeft > 0) {
          newLeft--;
          check(file, n++, line.slice(1));
        }
      }
    }
  }
  for (const f of untracked) post(f).forEach((l, i) => check(f, i + 1, l));

  if (o.sha) {
    const mt = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', o.base, o.sha], [0, 1]);
    if (mt.code === 1) fails.push(`Conflicts with ${o.base}: ${mt.out.split('\n').slice(1).filter(Boolean).join(', ') || 'see git merge-tree'}; merge ${o.base} into the branch and resolve them`);
  }
  return { fails, warns };
}
