/**
 * Rule packs: a project's own static rules, as YAML in tashfin/rules/*.yaml, checked over the whole tree (not the
 * diff, so nothing old slips through). The built-in `rules` check runs them when the folder exists.
 *
 *   rules:
 *     - name: no inline styles
 *       files: ["web/src/**\/*.tsx"]          # globs the rule looks at
 *       except: ["web/src/components/ui/**"]  # globs it skips
 *       forbid: "style=\\{"                   # a line matching fails (regex)
 *       message: "Style with utility classes, not style props."
 *     - name: one stylesheet
 *       files: ["web/src/**\/*.css"]
 *       except: ["web/src/styles/theme.css"]
 *       forbid_file: true                     # any matching file fails
 *       message: "The theme file is the only CSS file."
 *     - name: health route
 *       files: ["src/server.ts"]
 *       require: "/healthz"                   # each matching file must contain a line matching
 *       message: "The server must answer /healthz."
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { globMatch } from '../core/fsx.ts';
import { sh } from '../core/sh.ts';

export type Rule = { name: string; files: string[]; except?: string[]; forbid?: string; require?: string; forbid_file?: boolean; message: string };
export const RULES_DIR = 'tashfin/rules';

export function loadRules(root: string): { file: string; rules: Rule[] }[] {
  const dir = join(root, RULES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => {
      const raw = Bun.YAML.parse(readFileSync(join(dir, f), 'utf8')) as { rules?: Rule[] };
      const rules = raw?.rules ?? [];
      for (const r of rules) {
        if (!r.name || !Array.isArray(r.files) || !r.message) throw new Error(`${RULES_DIR}/${f}: every rule needs name, files and message`);
        if ([r.forbid, r.require, r.forbid_file].filter((x) => x !== undefined).length !== 1) throw new Error(`${RULES_DIR}/${f}: rule "${r.name}" needs exactly one of forbid, require, forbid_file`);
      }
      return { file: f, rules };
    });
}

/** Every tracked or new (not ignored) file, repo-relative. */
const treeFiles = (root: string) =>
  sh(['git', '-c', 'core.quotePath=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, timeoutMs: 60_000 })
    .out.split('\0')
    // A tracked file deleted in the working tree is not there to check.
    .filter((f) => f && existsSync(join(root, f)));

export function runRules(root: string): { fails: string[]; checked: number } {
  const packs = loadRules(root);
  const files = treeFiles(root);
  const fails: string[] = [];
  let checked = 0;
  for (const { file, rules } of packs) {
    for (const r of rules) {
      const hit = files.filter((f) => globMatch(r.files, f) && !globMatch(r.except, f));
      checked++;
      if (r.forbid_file) {
        for (const f of hit) fails.push(`${f}: ${r.name}: ${r.message} (${RULES_DIR}/${file})`);
        continue;
      }
      const re = new RegExp((r.forbid ?? r.require)!);
      for (const f of hit) {
        const lines = readFileSync(join(root, f), 'utf8').split('\n');
        if (r.forbid) lines.forEach((l, i) => re.test(l) && fails.push(`${f}:${i + 1}: ${r.name}: ${r.message} → ${l.trim().slice(0, 120)}`));
        else if (!lines.some((l) => re.test(l))) fails.push(`${f}: ${r.name}: ${r.message}`);
      }
    }
  }
  return { fails, checked };
}
