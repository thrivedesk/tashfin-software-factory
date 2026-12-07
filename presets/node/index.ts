/** Node/TypeScript: npm scripts as checks, the usual ways tests and type checks get silenced as guard patterns. */
import type { Preset } from '../../src/config/types.ts';

const script = (name: string) => ({ file: 'package.json', pattern: `"${name}"\\s*:` });

const preset: Preset = {
  name: 'node',
  checks: [
    {
      name: 'install',
      run: 'npm ci --no-audit --no-fund --prefer-offline',
      when: ['package-lock.json'],
      cache: { key: ['package-lock.json'], stamp: 'node_modules/.tashfin-lock-hash' },
      fast: true,
      stage: 1,
      timeout_s: 1200,
    },
    { name: 'lint', run: 'npm run lint', when: ['package.json'], when_contains: script('lint'), needs: ['install'], fast: true, stage: 2, timeout_s: 600 },
    { name: 'typecheck', run: 'npm run typecheck', when: ['package.json'], when_contains: script('typecheck'), needs: ['install'], fast: true, stage: 2, timeout_s: 600 },
    { name: 'unit tests', run: 'npm test', when: ['package.json'], when_contains: script('test'), needs: ['install'], fast: true, stage: 3, timeout_s: 1200 },
    { name: 'build', run: 'npm run build', when: ['package.json'], when_contains: script('build'), needs: ['install'], stage: 3, timeout_s: 1200 },
  ],
  guard: {
    forbid_added: [
      { pattern: '\\b(test|it|describe)\\.(skip|only|fixme)\\s*\\(', in: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'], reason: 'skipped or focused test' },
      { pattern: '\\bx(it|describe|test)\\s*\\(', in: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'], reason: 'skipped test' },
      { pattern: 'eslint-disable|biome-ignore', in: ['**/*.{ts,tsx,js,jsx,mjs,cjs,json,jsonc,css}'], reason: 'silenced lint rule' },
      { pattern: '@ts-ignore|@ts-expect-error|@ts-nocheck', in: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'], reason: 'silenced type check' },
      { pattern: 'passWithNoTests', in: ['**/*.{json,ts,js,mjs,cjs}'], reason: 'a test run that passes with no tests' },
    ],
    forbid_removed_lines_in: ['**/tsconfig*.json', '**/biome.json', '**/biome.jsonc', '**/.eslintrc*', '**/eslint.config.*', '**/vitest.config.*', '**/jest.config.*', '**/playwright.config.*'],
    test_paths: ['**/*.test.*', '**/*.spec.*', '**/__tests__/**', '**/test/**', '**/tests/**', '**/e2e/**', '**/fixtures/**'],
  },
};

export default preset;
