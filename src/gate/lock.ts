/**
 * Machine-wide locks (directories under ~/.tashfin/machine/locks): one exclusive end-to-end run at a time on this
 * machine, across lanes and projects, because two Docker stacks and browsers at once time out at random. A lock whose
 * holder process is gone is taken over.
 */
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { machineDir } from '../core/paths.ts';
import { sleep } from '../core/sh.ts';

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

const releases = new Set<() => void>();
process.on('exit', () => releases.forEach((r) => r()));

export async function lock(name: string, o: { giveUpMs?: number; pollMs?: number; log?: (s: string) => void } = {}): Promise<() => void> {
  const dir = join(machineDir(), 'locks', `${name.replace(/[^a-z0-9-]+/gi, '-')}.lock`);
  mkdirSync(join(machineDir(), 'locks'), { recursive: true });
  const giveUp = Date.now() + (o.giveUpMs ?? 3 * 3600_000);
  for (let said = false; ; ) {
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, 'pid'), String(process.pid));
      break;
    } catch {
      /* held */
    }
    let holder = 0;
    try {
      holder = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    } catch {
      /* not written yet */
    }
    let young = false;
    try {
      young = Date.now() - statSync(dir).mtimeMs < 60_000;
    } catch {
      continue;
    }
    if ((holder > 0 && !alive(holder)) || (holder <= 0 && !young)) {
      rmSync(dir, { recursive: true, force: true });
      continue;
    }
    if (Date.now() > giveUp) {
      o.log?.(`${name}: lock held for too long by pid ${holder}; running anyway`);
      return () => {};
    }
    if (!said) (o.log?.(`${name}: waiting for the machine-wide lock (pid ${holder})`), (said = true));
    await sleep(o.pollMs ?? 15_000);
  }
  const release = () => {
    try {
      if (readFileSync(join(dir, 'pid'), 'utf8') === String(process.pid)) rmSync(dir, { recursive: true, force: true });
    } catch {
      /* not ours */
    }
    releases.delete(release);
  };
  releases.add(release);
  return release;
}
