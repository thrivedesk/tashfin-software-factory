/**
 * Port blocks, claimed atomically and machine-wide: each lane (and each project on the machine) gets its own block,
 * so two runs started a moment apart never share ports, compose ports or build caches. A claim is a directory
 * <machine>/port-claims/<port> (mkdir is atomic) holding the claimant's pid; a dead claimant's claim is removed.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { machineDir } from '../core/paths.ts';
import { sh } from '../core/sh.ts';

const claims = () => join(machineDir(), 'port-claims');

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** The live pid holding a block, -1 for a claim being written, else 0 (a dead holder's claim is removed). */
export function claimHolder(port: number): number {
  const dir = join(claims(), String(port));
  if (!existsSync(dir)) return 0;
  let pid = 0;
  try {
    pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
  } catch {
    /* being written */
  }
  let young = false;
  try {
    young = Date.now() - statSync(dir).mtimeMs < 60_000;
  } catch {
    return 0;
  }
  if (pid > 0 && alive(pid)) return pid;
  if (pid === 0 && young) return -1;
  rmSync(dir, { recursive: true, force: true });
  return 0;
}

/** Claims a block for `pid` (this process by default); true when it is ours, also when we already held it. */
export function claimBlock(port: number, pid = process.pid): boolean {
  mkdirSync(claims(), { recursive: true });
  const dir = join(claims(), String(port));
  for (let i = 0; i < 2; i++) {
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, 'pid'), String(pid));
      return true;
    } catch {
      /* held */
    }
    const h = claimHolder(port);
    if (h === pid) return true;
    if (h !== 0) return false;
  }
  return false;
}

export function releaseBlock(port: number, pid = process.pid) {
  const dir = join(claims(), String(port));
  try {
    if (readFileSync(join(dir, 'pid'), 'utf8') === String(pid)) rmSync(dir, { recursive: true, force: true });
  } catch {
    /* not ours */
  }
}

/** Something listens on the port (we cannot bind it), or a container has published it. */
export function portBusy(port: number): boolean {
  try {
    const s = Bun.listen({ hostname: '127.0.0.1', port, socket: { data() {} } });
    s.stop(true);
  } catch {
    return true;
  }
  if (Bun.which('docker')) return sh(['docker', 'ps', '-a', '--filter', `publish=${port}`, '-q'], { timeoutMs: 20_000 }).out.trim() !== '';
  return false;
}

/** The first free block from `from` (not skipped, not claimed, no port of it busy), claimed for this process. */
export function claimFreeBlock(o: { from: number; block: number; skip?: number[]; tries?: number; busy?: (p: number) => boolean }): number {
  const busy = o.busy ?? portBusy;
  for (let p = o.from, n = 0; n < (o.tries ?? 50); p += o.block, n++) {
    if (o.skip?.includes(p) || claimHolder(p) !== 0) continue;
    if (Array.from({ length: o.block }, (_, k) => p + k).some(busy)) continue;
    if (claimBlock(p)) return p;
  }
  throw new Error(`No free port block of ${o.block} from ${o.from}`);
}
