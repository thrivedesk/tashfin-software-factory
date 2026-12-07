/**
 * What the host machine offers, the same way on macOS and Linux: free disk, swap in use, and a way to keep the
 * machine awake while the queue runs. Parsers are pure so both systems are tested on either.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { sh } from './sh.ts';

/** Available GB from `df -Pk` output (POSIX format: one line per file system, never wrapped). */
export const parseDf = (out: string) => Number(out.trim().split('\n').pop()?.split(/\s+/)[3] ?? 0) / 1048576;
export const freeGb = (path = homedir()) => parseDf(sh(['df', '-Pk', path], { timeoutMs: 20_000 }).out);

/** Swap in use, GB, from macOS `sysctl -n vm.swapusage`. */
export const parseSwapusage = (out: string) => {
  const m = out.match(/used = ([\d.]+)M/);
  return m ? Number(m[1]) / 1024 : undefined;
};
/** Swap in use, GB, from Linux /proc/meminfo. */
export const parseMeminfo = (text: string) => {
  const kb = (k: string) => Number(text.match(new RegExp(`^${k}:\\s+(\\d+) kB`, 'm'))?.[1]);
  const total = kb('SwapTotal');
  const free = kb('SwapFree');
  return Number.isFinite(total) && Number.isFinite(free) ? (total - free) / 1048576 : undefined;
};
/** Swap in use on this machine, GB; undefined where it cannot be read. */
export function swapUsedGb(): number | undefined {
  if (process.platform === 'darwin') return parseSwapusage(sh(['sysctl', '-n', 'vm.swapusage']).out);
  if (process.platform === 'linux' && existsSync('/proc/meminfo')) return parseMeminfo(readFileSync('/proc/meminfo', 'utf8'));
  return undefined;
}

/** A command prefix that keeps the machine from sleeping while it runs, where the system has one. */
export function keepAwakePrefix(platform = process.platform, has = (b: string) => !!Bun.which(b)): string {
  if (platform === 'darwin') return 'caffeinate -i ';
  if (platform === 'linux' && has('systemd-inhibit')) return "systemd-inhibit --what=idle:sleep --why='tashfin queue' ";
  return '';
}
