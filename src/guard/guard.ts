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
export function guard(o: { cwd: string; base: string; sha?: string; cfg: Pick<Config, 'guard'> }): GuardResult {
  const g = o.cfg.guard;
  const fails: string[] = [];
  const warns: string[] = [];
  const git = (args: string[]) => sh(['git', ...args], { cwd: o.cwd, timeoutMs: 120_000 });
  const rules = g.forbid_added.map((r: ForbidRule) => ({ ...r, re: new RegExp(r.pattern), near: r.unless_near ? new RegExp(r.unless_near) : undefined }));
  const testOpen = g.test_region ? new RegExp(g.test_region) : undefined;

  let names: string[];
  let diff: string;
  const untracked: string[] = [];
  if (o.sha) {
    names = git(['diff', '--name-only', `${o.base}...${o.sha}`]).out.split('\n').filter(Boolean);
    diff = git(['diff', '--unified=0', '--no-color', '--no-ext-diff', `${o.base}...${o.sha}`]).out;
  } else {
    const mb = git(['merge-base', o.base, 'HEAD']).out.trim() || o.base;
    names = git(['diff', '--name-only', mb]).out.split('\n').filter(Boolean);
    diff = git(['diff', '--unified=0', '--no-color', '--no-ext-diff', mb]).out;
    untracked.push(...git(['ls-files', '--others', '--exclude-standard']).out.split('\n').filter(Boolean));
    names.push(...untracked);
  }
  const added = new Set(o.sha ? git(['diff', '--name-only', '--diff-filter=A', `${o.base}...${o.sha}`]).out.split('\n').filter(Boolean) : untracked);
  for (const n of names) {
    if (globMatch(g.protected, n)) fails.push(`Edits protected path ${n}`);
    if (added.has(n) && globMatch(g.secrets, n)) fails.push(`Adds ${n}, which matches a secrets pattern; secrets never go in the repository`);
  }

  const cache = new Map<string, string[]>();
  const post = (f: string) => {
    if (!cache.has(f)) {
      let text = '';
      if (o.sha) text = git(['show', `${o.sha}:${f}`]).out;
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

  let file = '';
  let n = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line === '+++ /dev/null' ? '' : line.replace(/^\+\+\+ (b\/)?/, '');
      continue;
    }
    if (line.startsWith('--- ')) continue;
    const h = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) {
      n = Number(h[1]);
      continue;
    }
    if (!file) continue;
    if (line.startsWith('+')) {
      check(file, n, line.slice(1));
      n++;
      continue;
    }
    const removed = line.slice(1).trim();
    if (line.startsWith('-') && removed && !/^(#|\/\/)/.test(removed) && globMatch(g.forbid_removed_lines_in, file)) {
      warns.push(`${file}: removes \`${removed.slice(0, 120)}\`; make sure no check got looser`);
    }
  }
  for (const f of untracked) post(f).forEach((l, i) => check(f, i + 1, l));

  if (o.sha) {
    const mt = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', o.base, o.sha]);
    if (mt.code === 1) fails.push(`Conflicts with ${o.base}: ${mt.out.split('\n').slice(1).filter(Boolean).join(', ') || 'see git merge-tree'}; merge ${o.base} into the branch and resolve them`);
  }
  return { fails, warns };
}
