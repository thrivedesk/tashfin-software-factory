/**
 * Local CI: what the GitHub workflow runs, on this machine. GitHub Actions are paused while the repository is private
 * (see .github/workflows/ci.yml); run this on macOS and on Linux before pushing.
 *
 *   bun run ci
 */
import { platform, arch } from 'node:os';

const steps: [string, string[]][] = [
  ['install', ['bun', 'install', '--frozen-lockfile']],
  ['types', ['bunx', 'tsc', '--noEmit']],
  ['tests', ['bun', 'test']],
];

const git = (args: string[]) => Bun.spawnSync(['git', ...args], { stdout: 'pipe', stderr: 'ignore' }).stdout.toString().trim();
const head = git(['rev-parse', '--short', 'HEAD']);
const dirty = git(['status', '--porcelain']) !== '';
console.log(`ci: ${platform()} ${arch()}, bun ${Bun.version}, ${head || 'no commit'}${dirty ? ' (uncommitted changes)' : ''}`);

for (const [name, cmd] of steps) {
  const t = Date.now();
  const r = Bun.spawnSync(cmd, { stdout: 'inherit', stderr: 'inherit' });
  const s = ((Date.now() - t) / 1000).toFixed(1);
  if (r.exitCode !== 0) {
    console.error(`ci: ${name} failed after ${s} s`);
    process.exit(1);
  }
  console.log(`ci: ${name} passed in ${s} s`);
}
console.log(`ci: green on ${platform()} at ${head}${dirty ? ' plus uncommitted changes' : ''}`);
