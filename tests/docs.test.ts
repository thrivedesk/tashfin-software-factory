/**
 * The docs stay honest: every relative link points at a file that exists (and a #anchor at one of its headings), and
 * every `tashfin …` command in a code block names a command and flags the CLI has.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { TOOL_ROOT } from '../src/core/paths.ts';
import { sh } from '../src/core/sh.ts';

// Historical plans quote paths as they were planned; they are records, not docs.
const SKIP = [/^node_modules\//, /^docs\/superpowers\//];
const files = [...new Bun.Glob('**/*.md').scanSync({ cwd: TOOL_ROOT, dot: true })].filter((f) => !SKIP.some((r) => r.test(f))).sort();

/** Text outside fenced code blocks and inline code, where links are links. */
const prose = (md: string) => md.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');
/** The fenced code blocks. */
const blocks = (md: string) => [...md.matchAll(/^```([^\n]*)\n([\s\S]*?)^```/gm)].map((m) => ({ lang: m[1].trim(), body: m[2] }));

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens, repeats numbered. */
function anchors(md: string): Set<string> {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  const body = md.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '');
  for (const m of body.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = m[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s/g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

describe('docs', () => {
  test('there are docs to check', () => {
    expect(files).toContain('README.md');
    expect(files).toContain('docs/quick-start.md');
  });

  test('every relative link resolves, anchors included', () => {
    const broken: string[] = [];
    for (const f of files) {
      const md = readFileSync(join(TOOL_ROOT, f), 'utf8');
      for (const m of prose(md).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        const href = m[1];
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue; // https:, mailto: …
        const [path, anchor] = href.split('#') as [string, string | undefined];
        const target = path ? resolve(dirname(join(TOOL_ROOT, f)), decodeURIComponent(path)) : join(TOOL_ROOT, f);
        if (!existsSync(target)) {
          broken.push(`${f}: ${href} (no ${relative(TOOL_ROOT, target)})`);
          continue;
        }
        if (anchor && statSync(target).isFile() && target.endsWith('.md') && !anchors(readFileSync(target, 'utf8')).has(anchor))
          broken.push(`${f}: ${href} (no heading #${anchor} in ${relative(TOOL_ROOT, target)})`);
      }
    }
    expect(broken).toEqual([]);
  });

  test('every tashfin command in a code block exists, with its flags', () => {
    const usage = sh([process.execPath, join(TOOL_ROOT, 'src', 'cli.ts'), 'help']).out;
    const commands = new Set([...usage.matchAll(/^\s*tashfin (\w+)/gm)].map((m) => m[1]));
    expect(commands.has('doctor')).toBe(true);
    const flags = new Set([...usage.matchAll(/--[a-z][a-z-]*/g)].map((m) => m[0]));
    const wrong: string[] = [];
    for (const f of files) {
      for (const b of blocks(readFileSync(join(TOOL_ROOT, f), 'utf8'))) {
        if (!['', 'bash', 'sh', 'shell', 'console'].includes(b.lang)) continue;
        for (const raw of b.body.split('\n')) {
          const line = raw.replace(/^\$\s+/, '').replace(/\s+#.*$/, '');
          const m = line.match(/^tashfin\s+([\w-]+)(.*)$/);
          if (!m) continue;
          if (!m[1].startsWith('-') && !commands.has(m[1])) wrong.push(`${f}: "${line}": no command ${m[1]}`);
          for (const flag of m[2].match(/--[a-z][a-z-]*/g) ?? []) if (!flags.has(flag)) wrong.push(`${f}: "${line}": no flag ${flag}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
