/** tashfin doctor: each probe's verdict, with stub tools on a PATH of their own. */
import { describe, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { doctor, doctorText } from '../src/doctor/doctor.ts';
import { must, sh } from '../src/core/sh.ts';
import { tempDir, tempRepo } from './helpers.ts';

const PLAN = `version: 1
milestones: [{ id: M, title: One }]
tasks:
  - { id: T-1, title: One, milestone: M, deps: [], problem: p, outcome: o, acceptance: [a] }
`;
const config = (land: string, extra = '') => `version: 1
project: { name: demo }
land: { mode: ${land} }
checks:
  - { name: ok, run: "true", fast: true }
${extra}`;

/** A PATH holding git and the stubs given (name → shell body). */
function stubPath(stubs: Record<string, string>): string {
  const dir = tempDir('tashfin-path-');
  symlinkSync(sh(['bash', '-c', 'command -v git']).out.trim(), join(dir, 'git'));
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
}
const project = (land: string, extra = '') => tempRepo({ 'tashfin.yaml': config(land, extra), 'plan/tasks.yaml': PLAN });
const line = (lines: { name: string }[], name: string) => lines.find((l) => l.name === name) as any;

describe('doctor', () => {
  test('a ready project: every line ok', async () => {
    const r = await doctor(project('main'), { env: { PATH: stubPath({ claude: 'echo "2.1.0 (Claude Code)"' }) } });
    expect(r.lines.filter((l) => l.status === 'fail')).toEqual([]);
    expect(r.ok).toBe(true);
    expect(line(r.lines, 'claude').detail).toContain('2.1.0');
    expect(line(r.lines, 'plan').detail).toContain('1 task(s)');
    expect(line(r.lines, 'landing').detail).toContain('local only');
  });

  test('no agent CLI: a failure naming it, with how to install it', async () => {
    const r = await doctor(project('main'), { env: { PATH: stubPath({}) } });
    expect(r.ok).toBe(false);
    expect(line(r.lines, 'claude')).toMatchObject({ status: 'fail', detail: 'not found on PATH' });
    expect(line(r.lines, 'claude').fix).toContain('install Claude Code');
    expect(doctorText(r.lines).join('\n')).toMatch(/fail claude +not found on PATH\n +→ install Claude Code/);
  });

  test('pull requests with gh signed out: fail with gh auth login', async () => {
    const root = project('pr');
    must(['git', 'remote', 'add', 'origin', 'https://example.invalid/x.git'], { cwd: root });
    const r = await doctor(root, { env: { PATH: stubPath({ claude: 'echo 2.1.0', gh: 'exit 1' }) } });
    expect(line(r.lines, 'gh')).toMatchObject({ status: 'fail', fix: 'gh auth login' });
  });

  test('pull requests without a remote: fail, pointing at land.mode: main', async () => {
    const r = await doctor(project('pr'), { env: { PATH: stubPath({ claude: 'echo 2.1.0' }) } });
    expect(line(r.lines, 'landing').status).toBe('fail');
    expect(line(r.lines, 'landing').fix).toContain('land.mode: main');
  });

  test('an agent CLI that hangs is reported, not waited on', async () => {
    const started = Date.now();
    const r = await doctor(project('main'), { env: { PATH: stubPath({ claude: 'exec /bin/sleep 60' }) }, timeoutMs: 1_000 });
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(line(r.lines, 'claude')).toMatchObject({ status: 'fail', detail: 'did not answer in 1 s' });
  }, 30_000);

  test('an agent CLI that reads stdin gets none and does not hang', async () => {
    const r = await doctor(project('main'), { env: { PATH: stubPath({ claude: 'read x; echo "got $x"' }) }, timeoutMs: 5_000 });
    expect(line(r.lines, 'claude').status).toBe('ok');
  }, 30_000);

  test('a bad tashfin.yaml: fail naming the key', async () => {
    const r = await doctor(project('sideways'), { env: { PATH: stubPath({ claude: 'echo 2.1.0' }) } });
    expect(line(r.lines, 'tashfin.yaml').status).toBe('fail');
    expect(line(r.lines, 'tashfin.yaml').detail).toContain('land.mode');
  });

  test('a sandbox with no container runtime: fail', async () => {
    const r = await doctor(project('main', 'sandbox: { image: agent:1 }\n'), { env: { PATH: stubPath({ claude: 'echo 2.1.0' }) } });
    expect(line(r.lines, 'docker')).toMatchObject({ status: 'fail' });
  });

  test('an old Bun: fail with bun upgrade', async () => {
    const r = await doctor(project('main'), { env: { PATH: stubPath({ claude: 'echo 2.1.0' }) }, bunVersion: '1.2.9' });
    expect(line(r.lines, 'bun')).toMatchObject({ status: 'fail', fix: 'bun upgrade' });
  });

  test('outside a git repository: the machine only, and a hint', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'x'));
    const r = await doctor(join(dir, 'x'), { env: { PATH: stubPath({ claude: 'echo 2.1.0' }) } });
    expect(r.ok).toBe(true);
    expect(line(r.lines, 'project').status).toBe('warn');
  });
});
