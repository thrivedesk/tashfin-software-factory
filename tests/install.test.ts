/** The package installs with `bun add -g` from its packed tarball and runs from there, not from a checkout. */
import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { selfCommand, TOOL_ROOT } from '../src/core/paths.ts';
import { sh } from '../src/core/sh.ts';
import { tempDir, tempRepo } from './helpers.ts';

describe('selfCommand', () => {
  test('runs this CLI through the Bun running now', () => {
    const [bin, cli] = selfCommand();
    expect(bin).toBe(process.execPath);
    expect(existsSync(cli)).toBe(true);
    expect(selfCommand(true)[0]).toBe('bun');
  });
});

describe('install', () => {
  test('bun add -g of the packed tarball gives a working tashfin', () => {
    const work = tempDir('tashfin-pack-');
    const pack = sh([process.execPath, 'pm', 'pack', '--destination', work, '--quiet'], { cwd: TOOL_ROOT, timeoutMs: 120_000 });
    expect(pack.code, pack.err).toBe(0);
    const tgz = readdirSync(work).find((f) => f.endsWith('.tgz'));
    expect(tgz).toBeDefined();

    // A PATH without the checkout: the global bin, a directory holding only the Bun binary, and git's directory.
    const home = join(work, 'bun-home');
    const bin = join(work, 'path');
    mkdirSync(bin, { recursive: true });
    symlinkSync(process.execPath, join(bin, 'bun'));
    const git = sh(['bash', '-c', 'command -v git']).out.trim();
    const env = { ...process.env, BUN_INSTALL: home, PATH: `${join(home, 'bin')}:${bin}:${dirname(git)}`, TASHFIN_HOME: join(work, 'state') } as Record<string, string>;
    const add = sh([process.execPath, 'add', '-g', join(work, tgz!)], { env, timeoutMs: 180_000 });
    expect(add.code, add.err).toBe(0);

    const version = JSON.parse(readFileSync(join(TOOL_ROOT, 'package.json'), 'utf8')).version;
    const v = sh(['tashfin', '--version'], { env, timeoutMs: 30_000 });
    expect(v.out.trim(), v.err).toBe(version);

    const repo = tempRepo();
    const init = sh(['tashfin', 'init', '--preset', 'none'], { cwd: repo, env, timeoutMs: 30_000 });
    expect(init.code, init.err).toBe(0);
    expect(existsSync(join(repo, 'tashfin.yaml'))).toBe(true);
    const check = sh(['tashfin', 'plan', 'check'], { cwd: repo, env, timeoutMs: 30_000 });
    expect(check.out, check.err).toContain('valid');

    // Installed, the CLI runs from the package, not from this checkout.
    const installed = realpathSync(Bun.which('tashfin', { PATH: env.PATH }) ?? 'tashfin not on PATH');
    expect(installed.startsWith(realpathSync(TOOL_ROOT))).toBe(false);
    expect(installed.startsWith(realpathSync(home))).toBe(true);
  }, 300_000);
});
