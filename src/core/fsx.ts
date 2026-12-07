/** Small file helpers shared by every module. */
import { existsSync, readFileSync, statSync } from 'node:fs';

export const readJson = (p: string): any => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return undefined;
  }
};

/** JSON Lines; unparsable lines are dropped. */
export const readJsonl = (p: string): any[] =>
  existsSync(p)
    ? readFileSync(p, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return undefined;
          }
        })
        .filter(Boolean)
    : [];

export const readText = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
export const mtimeMs = (p: string) => (existsSync(p) ? statSync(p).mtimeMs : NaN);

/** A glob matcher over repo-relative paths (Bun.Glob). */
export const globMatch = (patterns: string[] | undefined, path: string) =>
  (patterns ?? []).some((p) => new Bun.Glob(p).match(path));

/** A finite number from untrusted JSON (run files an agent can write), else `fallback`. */
export const num = <T = number>(x: unknown, fallback: T = 0 as T): number | T => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
