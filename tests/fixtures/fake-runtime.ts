/**
 * A stand-in container runtime for tests: `run [options] <image> <command…>`. Records what it was asked into
 * $RUN/runtime.json, then runs the command on this machine in the -w directory with only the -e variables, so a test
 * sees exactly the environment a real container would.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const a = process.argv.slice(2);
if (a[0] !== 'run') process.exit(125);
const withValue = new Set(['-w', '-v', '-e', '--network', '--user', '--cpus']);
const rec: { workdir?: string; volumes: string[]; env: string[]; network?: string; user?: string; image?: string; command: string[] } = { volumes: [], env: [], command: [] };
let i = 1;
for (; i < a.length; i++) {
  const o = a[i];
  if (!o.startsWith('-')) break;
  if (!withValue.has(o)) continue;
  const v = a[++i];
  if (o === '-w') rec.workdir = v;
  else if (o === '-v') rec.volumes.push(v);
  else if (o === '-e') rec.env.push(v);
  else if (o === '--network') rec.network = v;
  else if (o === '--user') rec.user = v;
}
rec.image = a[i];
rec.command = a.slice(i + 1);
const env: Record<string, string> = {};
for (const k of rec.env) if (process.env[k] !== undefined) env[k] = process.env[k]!;
env.PATH = process.env.PATH ?? '/usr/bin:/bin';
if (env.RUN) writeFileSync(join(env.RUN, 'runtime.json'), JSON.stringify(rec, null, 2));
const p = Bun.spawnSync(rec.command, { cwd: rec.workdir, env, stdout: 'inherit', stderr: 'inherit' });
process.exit(p.exitCode ?? 1);
