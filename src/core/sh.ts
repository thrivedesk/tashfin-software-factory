/**
 * Child processes. Every call can carry a timeout; a long-lived loop (the queue, the dashboard's watchdog) sets a
 * default with setShDefaults so no child it waits on (git over a dead connection after the machine slept, a hung
 * container daemon) can block it for good: a synchronous spawn stops every timer in the process while it waits.
 */
export type Sh = { code: number; out: string; err: string };
export type ShOpts = { cwd?: string; env?: Record<string, string>; timeoutMs?: number; killSignal?: NodeJS.Signals };

let defaults: { timeoutMs?: number; killSignal?: NodeJS.Signals } = {};
/** The default timeout (and its kill signal) for calls that pass none. An explicit timeoutMs keeps SIGTERM. */
export const setShDefaults = (d: typeof defaults) => {
  defaults = d;
};

export function sh(cmd: string[], o: ShOpts = {}): Sh {
  const timeout = o.timeoutMs ?? defaults.timeoutMs;
  const r = Bun.spawnSync(cmd, {
    cwd: o.cwd ?? process.cwd(),
    env: { ...process.env, ...o.env } as Record<string, string>,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout,
    killSignal: o.killSignal ?? (o.timeoutMs === undefined ? defaults.killSignal : undefined),
  });
  return { code: r.exitCode ?? 124, out: r.stdout.toString(), err: r.stderr.toString() };
}

/** Like sh, but throws with the command's output when it fails; returns trimmed stdout. */
export function must(cmd: string[], o: ShOpts = {}): string {
  const r = sh(cmd, o);
  if (r.code !== 0) throw new Error(`${cmd.join(' ')} → ${r.code}\n${r.out}${r.err}`);
  return r.out.trim();
}

/** Git over the network that gives up instead of hanging: no prompts, ssh in batch mode with keep-alives. */
export const GIT_NET_ENV = {
  GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4',
  GIT_TERMINAL_PROMPT: '0',
  GIT_HTTP_LOW_SPEED_LIMIT: '1000',
  GIT_HTTP_LOW_SPEED_TIME: '60',
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A pid is a live process whose command line contains `needle` (pids get reused). */
export const aliveAs = (pid: number | undefined, needle: string) =>
  !!pid && pid > 0 && sh(['ps', '-p', String(pid), '-o', 'command=']).out.includes(needle);

/** A desktop notification where the platform has one; otherwise nothing. Never fails the caller. */
export function notify(title: string, msg: string) {
  if (process.platform === 'darwin') {
    sh(['osascript', '-e', `display notification ${JSON.stringify(msg.slice(0, 200))} with title ${JSON.stringify(title)}`], { timeoutMs: 15_000 });
  } else if (Bun.which('notify-send')) {
    sh(['notify-send', title, msg.slice(0, 200)], { timeoutMs: 15_000 });
  }
}

/** Kills a process and its children (SIGTERM). */
export function killTree(pid: number) {
  for (const k of sh(['pgrep', '-P', String(pid)]).out.split('\n').filter(Boolean)) killTree(Number(k));
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    /* gone */
  }
}
