/** Test helpers: throwaway git repositories and state directories. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '../src/core/sh.ts';

export const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test' };
for (const [k, v] of Object.entries(GIT_ENV)) process.env[k] = v;

export const tempDir = (prefix = 'tashfin-test-') => mkdtempSync(join(tmpdir(), prefix));

export function writeFiles(root: string, files: Record<string, string>) {
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
}

/** A git repository on `main` with one commit holding `files`. */
export function tempRepo(files: Record<string, string> = { 'README.md': '# test\n' }): string {
  const root = tempDir();
  must(['git', 'init', '-q', '-b', 'main', root]);
  must(['git', 'config', 'commit.gpgsign', 'false'], { cwd: root });
  writeFiles(root, files);
  must(['git', 'add', '-A'], { cwd: root });
  must(['git', 'commit', '-q', '-m', 'init'], { cwd: root });
  return root;
}

export function commit(root: string, files: Record<string, string>, msg = 'change') {
  writeFiles(root, files);
  must(['git', 'add', '-A'], { cwd: root });
  must(['git', 'commit', '-q', '-m', msg], { cwd: root });
  return must(['git', 'rev-parse', 'HEAD'], { cwd: root });
}

export const MINIMAL_CONFIG = `version: 1
project: { name: demo }
checks:
  - { name: ok, run: "true", fast: true }
`;
