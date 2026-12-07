/**
 * Rust: cargo checks, per-lane target directories (dependencies compile once per lane, not once per task) with
 * sccache when installed, fast checks narrowed to the crates a change touches and their dependents, and the
 * ways a Rust check gets silenced as guard patterns.
 */
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { sh } from '../../src/core/sh.ts';
import type { Preset } from '../../src/config/types.ts';

/** The crates the changed files belong to, plus every workspace crate that depends on them. */
function touchedCrates(root: string, files: string[], env: Record<string, string>): string[] | 'workspace' | null {
  if (files.some((f) => /^(Cargo\.(toml|lock)|rust-toolchain(\.toml)?|\.cargo\/|clippy\.toml|deny\.toml|rustfmt\.toml)/.test(f))) return 'workspace';
  const meta = sh(['cargo', 'metadata', '--no-deps', '--format-version', '1', '--offline'], { cwd: root, env, timeoutMs: 120_000 });
  if (meta.code !== 0) return 'workspace';
  const m = JSON.parse(meta.out);
  const pkgs = (m.packages as any[]).map((p) => ({
    name: p.name as string,
    dir: relative(m.workspace_root, dirname(p.manifest_path)),
    deps: (p.dependencies as any[]).filter((d) => d.path).map((d) => d.name as string),
  }));
  const touched = new Set<string>();
  for (const f of files) {
    const owner = pkgs
      .filter((p) => (p.dir === '' ? /^(src|tests|benches|examples)\/|^build\.rs$/.test(f) : f.startsWith(p.dir + '/')))
      .sort((a, b) => b.dir.length - a.dir.length)[0];
    if (owner) touched.add(owner.name);
  }
  const dependents = new Map<string, string[]>();
  for (const p of pkgs) for (const d of p.deps) dependents.set(d, [...(dependents.get(d) ?? []), p.name]);
  for (const todo = [...touched]; todo.length; ) for (const r of dependents.get(todo.pop()!) ?? []) if (!touched.has(r)) (touched.add(r), todo.push(r));
  return touched.size ? [...touched].sort() : null;
}

/** Bytes under a path, walked in-process. */
function bytesOf(p: string): number {
  const st = statSync(p);
  if (!st.isDirectory()) return st.size;
  let n = 0;
  for (const rel of readdirSync(p, { recursive: true }) as string[]) {
    try {
      const s = statSync(join(p, rel));
      if (s.isFile()) n += s.size;
    } catch {
      /* removed meanwhile */
    }
  }
  return n;
}

/**
 * Drops build outputs of superseded configurations. Cargo never deletes an artifact: every new feature set, lockfile
 * bump or flag change adds a copy of each affected crate under a new hash. Per crate and kind, the `keep` newest
 * hashes stay; older ones go from deps, build and .fingerprint. Safe: cargo rebuilds any unit whose output is missing.
 */
export function pruneStaleArtifacts(target: string, keep = 2): number {
  const prof = join(target, 'debug');
  const deps = join(prof, 'deps');
  if (!existsSync(deps)) return 0;
  const HASHED = /^(.+)-([0-9a-f]{16})(\.[^-]*)?$/;
  type Kind = 'lib' | 'check' | 'exe' | 'script';
  type H = { mtime: number; kind: Kind; files: string[] };
  const crates = new Map<string, Map<string, H>>();
  const note = (dir: string, name: string) => {
    const m = name.match(HASHED);
    if (!m) return;
    let st;
    try {
      st = statSync(join(dir, name));
    } catch {
      return;
    }
    const ext = m[3] ?? '';
    const key = (/^\.(rlib|rmeta|dylib|so|a)$/.test(ext) ? m[1].replace(/^lib/, '') : m[1]).replace(/-/g, '_');
    const byHash = crates.get(key) ?? new Map<string, H>();
    crates.set(key, byHash);
    const h = byHash.get(m[2]) ?? { mtime: 0, kind: 'script', files: [] };
    byHash.set(m[2], h);
    h.files.push(join(dir, name));
    h.mtime = Math.max(h.mtime, st.mtimeMs);
    if (dir !== deps || h.kind === 'lib' || h.kind === 'exe') return;
    h.kind = ext === '' ? 'exe' : ext === '.rmeta' || ext === '.d' ? 'check' : 'lib';
  };
  for (const d of [deps, join(prof, 'build'), join(prof, '.fingerprint')]) if (existsSync(d)) for (const n of readdirSync(d)) note(d, n);
  let freed = 0;
  for (const byHash of crates.values()) {
    for (const kind of ['lib', 'check', 'exe', 'script'] as const) {
      const hs = [...byHash.values()].filter((h) => h.kind === kind).sort((a, b) => b.mtime - a.mtime);
      for (const h of hs.slice(kind === 'exe' || kind === 'script' ? 2 * keep : keep)) {
        for (const f of h.files) {
          try {
            freed += bytesOf(f);
            rmSync(f, { recursive: true, force: true });
          } catch {
            /* gone */
          }
        }
      }
    }
  }
  return Math.round((freed / 1024 ** 3) * 10) / 10;
}

const preset: Preset = {
  name: 'rust',
  checks: [
    { name: 'fmt', run: 'cargo fmt --all --check -- --color=never', when: ['Cargo.toml'], fast: true, stage: 1, timeout_s: 300 },
    { name: 'clippy', run: 'cargo clippy --workspace --all-targets --all-features --locked -- -D warnings', when: ['Cargo.toml'], fast: true, stage: 1, timeout_s: 1800 },
    {
      name: 'tests',
      run: 'cargo nextest run --workspace --all-features --locked --no-fail-fast',
      fast_run: 'cargo nextest run --workspace --all-features --locked --no-fail-fast {package_filter}',
      requires: 'cargo-nextest',
      install: 'cargo install --locked cargo-nextest',
      fallback: 'cargo test --workspace --all-features --locked --no-fail-fast',
      when: ['Cargo.toml'],
      fast: true,
      stage: 3,
      timeout_s: 2700,
    },
    { name: 'deny', run: 'cargo deny --all-features check', when: ['Cargo.toml', 'deny.toml'], requires: 'cargo-deny', install: 'cargo install --locked cargo-deny', stage: 1, timeout_s: 600 },
  ],
  guard: {
    forbid_added: [
      { pattern: '#!?\\[\\s*(?:cfg_attr\\s*\\(.*,\\s*)?(allow|expect)\\s*\\(', in: ['**/*.rs'], unless_near: 'allow-reason:', reason: 'lint allow without an `// allow-reason:` comment' },
      { pattern: '#\\[\\s*ignore\\b', in: ['**/*.rs'], reason: '#[ignore] (a skipped test)' },
      { pattern: '\\b(todo|unimplemented)!\\s*\\(', in: ['**/*.rs'], outside_tests: true, reason: 'todo!()/unimplemented!() in non-test code' },
      { pattern: '\\bunsafe\\s*(\\{|fn\\b|impl\\b|trait\\b|extern\\b)', in: ['**/*.rs'], unless_near: 'SAFETY:|# Safety', reason: 'unsafe without a `// SAFETY:` comment' },
      { pattern: '(=\\s*"allow"|level\\s*=\\s*"allow")', in: ['**/Cargo.toml'], reason: 'a lint loosened to "allow"' },
    ],
    forbid_removed_lines_in: ['**/deny.toml', '**/clippy.toml', '**/rustfmt.toml', '**/.config/nextest.toml'],
    test_paths: ['**/tests/**', '**/benches/**', '**/examples/**', '**/fixtures/**', '**/*_test.rs', '**/*_tests.rs', '**/tests.rs', '**/test.rs'],
    test_region: '#\\[\\s*cfg\\s*\\(\\s*test\\s*\\)\\s*\\]',
  },
  laneEnv: (laneDir, cpuShare) => ({
    CARGO_TARGET_DIR: join(laneDir, 'target'),
    CARGO_TERM_COLOR: 'never',
    CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
    CARGO_PROFILE_TEST_DEBUG: process.env.CARGO_PROFILE_TEST_DEBUG ?? '0',
    CARGO_BUILD_JOBS: process.env.CARGO_BUILD_JOBS ?? String(cpuShare),
    NEXTEST_TEST_THREADS: process.env.NEXTEST_TEST_THREADS ?? String(cpuShare),
    ...(!process.env.RUSTC_WRAPPER && Bun.which('sccache') ? { RUSTC_WRAPPER: 'sccache', SCCACHE_CACHE_SIZE: process.env.SCCACHE_CACHE_SIZE ?? '6G' } : {}),
  }),
  placeholders: (root, files, env) => {
    const crates = touchedCrates(root, files, env);
    if (crates === null) return null;
    if (crates === 'workspace') return { packages: '--workspace', package_filter: '' };
    return { packages: crates.map((n) => `-p ${n}`).join(' '), package_filter: `-E '${crates.map((n) => `package(${n})`).join(' | ')}'` };
  },
  prune: (laneDir) => pruneStaleArtifacts(join(laneDir, 'target')),
};

export default preset;
