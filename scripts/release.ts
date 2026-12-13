/**
 * Local release: what the GitHub release workflow does, from this machine. GitHub Actions are paused while the
 * repository is private (see .github/workflows/release.yml).
 *
 *   git tag v<version>            # the version in package.json, on a clean, committed HEAD
 *   bun run release               # local CI, then the tarball in dist/ with its SHA-256
 *   bun run release --publish     # also creates the GitHub release with the tarball (gh, signed in)
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const run = (cmd: string[], quiet = false) => {
  const r = Bun.spawnSync(cmd, { cwd: root, stdout: quiet ? 'pipe' : 'inherit', stderr: quiet ? 'pipe' : 'inherit' });
  return { code: r.exitCode, out: r.stdout?.toString().trim() ?? '' };
};
const fail = (msg: string): never => {
  console.error(`release: ${msg}`);
  process.exit(1);
};

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version as string;
const tag = `v${version}`;
if (run(['git', 'status', '--porcelain'], true).out) fail('uncommitted changes: commit or stash them first');
const tagged = run(['git', 'rev-list', '-n', '1', tag], true);
if (tagged.code !== 0) fail(`no tag ${tag}: git tag ${tag} (the version in package.json)`);
if (tagged.out !== run(['git', 'rev-parse', 'HEAD'], true).out) fail(`${tag} does not point at HEAD`);

if (run(['bun', join(root, 'scripts', 'ci.ts')]).code !== 0) fail('local CI is red');
if (run(['bun', 'pm', 'pack', '--destination', 'dist', '--quiet'], true).code !== 0) fail('bun pm pack failed');
const tgz = join('dist', `tashfin-${version}.tgz`);
const sha = createHash('sha256').update(readFileSync(join(root, tgz))).digest('hex');
const sums = join('dist', 'SHA256SUMS');
writeFileSync(join(root, sums), `${sha}  tashfin-${version}.tgz\n`);
console.log(`release: ${tgz}\nrelease: sha256 ${sha} (also in ${sums})`);

// The release notes are this version's section of CHANGELOG.md.
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const section = changelog.split(/^## /m).find((s) => s.startsWith(`[${version}]`));
if (!section) fail(`CHANGELOG.md has no "## [${version}]" section`);
const notes = join('dist', 'NOTES.md');
writeFileSync(join(root, notes), section!.split('\n').slice(1).join('\n').trim() + '\n');

const publish = ['gh', 'release', 'create', tag, tgz, sums, '--title', tag, '--notes-file', notes, '--verify-tag'];
if (!process.argv.includes('--publish')) {
  console.log(`release: to publish, push the tag (git push origin ${tag}) and run: bun run release --publish`);
  process.exit(0);
}
if (run(publish).code !== 0) fail('gh release create failed (is the tag pushed and gh signed in?)');
console.log(`release: ${tag} published`);
