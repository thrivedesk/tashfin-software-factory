/**
 * Which end-to-end specs a task's final gate runs: the specs related to the change (the project's e2e map), and every
 * spec for a milestone's closer task or once `e2e.full_every` tasks have landed since the last full run that passed.
 *
 * The map (tashfin/e2e-map.yaml by default; spec paths relative to `e2e.specs`), first rule that applies per file:
 *   none      nothing to run for it (docs, unit tests, the factory's own files)
 *   (a changed spec runs itself)
 *   all       ground every spec stands on (the stack, shared helpers, dependencies): every spec
 *   paths     [{files: [globs], specs: [specs]}]
 *   keywords  {word: [specs]}: a word of the file's path names a feature
 *   core      otherwise this spread of the main flows
 * Every non-empty selection adds `always`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { globMatch, readJson } from '../core/fsx.ts';
import { sh } from '../core/sh.ts';

type Rule = { files: string[]; specs: string[] };
export type E2eMap = { always?: string[]; none?: string[]; all?: string[]; paths?: Rule[]; keywords?: Record<string, string[]>; core?: string[] };
export type Selection = { scope: 'all' | 'related' | 'none'; specs: string[]; why: string[] };

export const DEFAULT_MAP = 'tashfin/e2e-map.yaml';

const words = (f: string) =>
  f
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .flatMap((w) => (w.length > 3 && w.endsWith('s') ? [w, w.slice(0, -1)] : [w]));

export function loadMap(cfg: Pick<Config, 'root' | 'e2e'>): E2eMap {
  const f = join(cfg.root, cfg.e2e?.map ?? DEFAULT_MAP);
  return existsSync(f) ? ((Bun.YAML.parse(readFileSync(f, 'utf8')) as E2eMap) ?? {}) : {};
}

/** The specs related to a list of changed repo paths. `specDir`: where spec files live; `suffix`: their ending. */
export function related(files: string[], map: E2eMap, specDir = '', suffix = '.spec.ts'): Selection {
  const specs = new Set<string>();
  const why: string[] = [];
  let all = false;
  const prefix = specDir ? specDir.replace(/\/?$/, '/') : '';
  for (const f of files) {
    if (globMatch(map.none, f)) continue;
    if (f.endsWith(suffix) && f.startsWith(prefix)) {
      specs.add(f.slice(prefix.length));
      why.push(`${f}: changed spec`);
      continue;
    }
    if (globMatch(map.all, f)) {
      all = true;
      why.push(`${f}: every spec stands on it`);
      continue;
    }
    const rule = (map.paths ?? []).find((r) => globMatch(r.files, f));
    if (rule) {
      rule.specs.forEach((s) => specs.add(s));
      why.push(`${f}: ${rule.files[0]}`);
      continue;
    }
    const hits = words(f).filter((w) => map.keywords?.[w]);
    if (hits.length) {
      hits.forEach((w) => map.keywords![w].forEach((s) => specs.add(s)));
      why.push(`${f}: ${[...new Set(hits)].join(', ')}`);
      continue;
    }
    (map.core ?? []).forEach((s) => specs.add(s));
    why.push(`${f}: no rule, the core set`);
  }
  if (all) return { scope: 'all', specs: [], why };
  if (!specs.size) return { scope: 'none', specs: [], why };
  (map.always ?? []).forEach((s) => specs.add(s));
  return { scope: 'related', specs: [...specs].sort(), why };
}

const fullRecord = (state: string) => join(state, 'e2e-full.json');

/** Tasks landed on `base` since the last full run that passed; Infinity when there is no usable record. */
export function landedSinceFull(cwd: string, base: string, state: string): number {
  const rec = readJson(fullRecord(state));
  if (!rec?.sha) return Infinity;
  const r = sh(['git', 'rev-list', '--count', '--first-parent', `${rec.sha}..${base}`], { cwd, timeoutMs: 60_000 });
  return r.code === 0 ? Number(r.out.trim()) : Infinity;
}

export function recordFull(state: string, sha: string, task: string) {
  writeFileSync(fullRecord(state), JSON.stringify({ sha, task, at: new Date().toISOString() }, null, 2) + '\n');
}

/** The whole decision for a task's final gate. `closer`: the task closes its milestone. */
export function selectE2e(o: { cfg: Pick<Config, 'root' | 'e2e'>; base: string; files: string[]; state: string; task?: string; closer?: boolean }): Selection {
  const e = o.cfg.e2e;
  if (!e) return { scope: 'none', specs: [], why: ['no e2e block in tashfin.yaml'] };
  if (process.env.TASHFIN_E2E === 'all') return { scope: 'all', specs: [], why: ['TASHFIN_E2E=all'] };
  if (o.closer && e.full_on_milestone_close) return { scope: 'all', specs: [], why: [`${o.task} closes its milestone: every spec`] };
  const every = Number(process.env.TASHFIN_E2E_FULL_EVERY ?? e.full_every);
  const since = landedSinceFull(o.cfg.root, o.base, o.state);
  if (since >= every) {
    return {
      scope: 'all',
      specs: [],
      why: [`${since === Infinity ? 'no full e2e run recorded' : `${since} tasks landed since the last full e2e run`} (every ${every}): every spec; a failure may come from an earlier task and is still this run's to fix`],
    };
  }
  return related(o.files, loadMap(o.cfg), e.specs, e.spec_suffix);
}
