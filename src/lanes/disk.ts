/**
 * Disk: lanes keep their build caches between tasks (warm builds), within the limits in `lanes.disk`. A lane's cache
 * first loses what its preset calls superseded; still over `lane_max_gb`, the whole lane directory goes. Below
 * `clean_below_gb` free, a finished lane's directory goes at once. The queue starts no lane below `min_free_gb`.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { loadPreset } from '../config/load.ts';
import { sh } from '../core/sh.ts';

export const freeGb = (path = homedir()) => Number(sh(['df', '-k', path], { timeoutMs: 20_000 }).out.trim().split('\n').pop()?.split(/\s+/)[3] ?? 0) / 1048576;
export const duGb = (p: string) => (existsSync(p) ? Number(sh(['du', '-sk', p], { timeoutMs: 300_000 }).out.trim().split(/\s+/)[0] || 0) / 1048576 : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

export type Sweep = { lane: string; beforeGb: number; afterGb: number; action: string };

/** Trims the given lanes' directories (lanes no build is using). `all`: remove them whole. */
export function sweepLanes(cfg: Config, state: string, lanes: string[], o: { all?: boolean } = {}): Sweep[] {
  const root = join(state, 'lanes');
  const out: Sweep[] = [];
  const preset = loadPreset(cfg.preset);
  for (const lane of lanes) {
    const dir = join(root, lane);
    if (!existsSync(dir)) continue;
    const beforeGb = duGb(dir);
    let action = '';
    if (o.all || freeGb() < cfg.lanes.disk.clean_below_gb) {
      rmSync(dir, { recursive: true, force: true });
      out.push({ lane, beforeGb: r1(beforeGb), afterGb: 0, action: o.all ? 'idle lane removed' : 'low disk: lane removed' });
      continue;
    }
    const pruned = preset.prune?.(dir) ?? 0;
    if (pruned) action = `superseded build output removed (${pruned} GB)`;
    if (duGb(dir) > cfg.lanes.disk.lane_max_gb) {
      rmSync(dir, { recursive: true, force: true });
      action = `over ${cfg.lanes.disk.lane_max_gb} GB: lane removed`;
    }
    if (action) out.push({ lane, beforeGb: r1(beforeGb), afterGb: r1(duGb(dir)), action });
  }
  return out;
}

export const laneNames = (state: string) => (existsSync(join(state, 'lanes')) ? readdirSync(join(state, 'lanes')) : []);
