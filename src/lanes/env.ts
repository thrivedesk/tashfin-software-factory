/**
 * A lane's environment: its port block, its lane directory (build caches survive between its tasks), its compose
 * project, the project's `lanes.env` with placeholders filled, and the preset's build settings.
 */
import { cpus } from 'node:os';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { loadPreset } from '../config/load.ts';

export const laneOf = (cfg: Pick<Config, 'lanes'>, portBase: number) => String(Math.max(0, Math.round((portBase - cfg.lanes.ports.base) / cfg.lanes.ports.block)));
export const laneDir = (state: string, lane: string) => join(state, 'lanes', lane);

/** `{port}`, `{port.N}`, `{lane}`, `{lane_dir}`, `{project}` in a value. */
export function fill(value: string, v: { port: number; lane: string; laneDir: string; project: string }): string {
  return value
    .replace(/\{port\.(\d+)\}/g, (_, n) => String(v.port + Number(n)))
    .replaceAll('{port}', String(v.port))
    .replaceAll('{lane}', v.lane)
    .replaceAll('{lane_dir}', v.laneDir)
    .replaceAll('{project}', v.project);
}

/** How many CPUs one lane's builds may use: an even share, at least 2. */
export const cpuShare = (lanes: number) => Math.max(2, Math.floor(cpus().length / Math.max(1, lanes)));

export function laneEnv(cfg: Config, state: string, portBase: number, o: { task?: string; lanes?: number } = {}): Record<string, string> {
  const lane = laneOf(cfg, portBase);
  const dir = laneDir(state, lane);
  const v = { port: portBase, lane, laneDir: dir, project: cfg.project.name };
  const env: Record<string, string> = {
    TASHFIN_PORT_BASE: String(portBase),
    TASHFIN_PORT_BLOCK: String(cfg.lanes.ports.block),
    TASHFIN_LANE: lane,
    TASHFIN_LANE_DIR: dir,
    TASHFIN_STATE: state,
  };
  if (cfg.services.compose) env.COMPOSE_PROJECT_NAME = `tashfin-${cfg.project.name}-${(o.task ?? `lane${lane}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
  for (const [k, val] of Object.entries(cfg.lanes.env)) env[k] = fill(val, v);
  const preset = loadPreset(cfg.preset);
  Object.assign(env, preset.laneEnv?.(dir, cpuShare(o.lanes ?? cfg.lanes.max)) ?? {});
  return env;
}
