import { expect, test } from 'bun:test';
import { runRules } from '../src/rules/rules.ts';
import { tempRepo } from './helpers.ts';

test('rule packs: forbid, forbid_file, require', () => {
  const pack = `rules:
  - { name: no style props, files: ["src/**/*.tsx"], except: ["src/ui/**"], forbid: "style=\\\\{", message: use classes }
  - { name: one stylesheet, files: ["**/*.css"], except: ["src/theme.css"], forbid_file: true, message: theme only }
  - { name: health, files: ["src/server.ts"], require: "/healthz", message: answer healthz }
`;
  const root = tempRepo({
    'tashfin/rules/ui.yaml': pack,
    'src/a.tsx': '<div style={{}} />\n',
    'src/ui/b.tsx': '<div style={{}} />\n',
    'src/theme.css': '',
    'src/x.css': '',
    'src/server.ts': 'app.get("/ready")\n',
  });
  const r = runRules(root);
  expect(r.fails).toHaveLength(3);
  expect(r.fails[0]).toMatch(/^src\/a\.tsx:1: no style props/);
  expect(r.fails[1]).toMatch(/^src\/x\.css: one stylesheet/);
  expect(r.fails[2]).toMatch(/^src\/server\.ts: health/);
});

test('rule packs see unusual file names', () => {
  const root = tempRepo({
    'tashfin/rules/a.yaml': 'rules:\n  - { name: no todo, files: ["**/*.ts"], forbid: "TODO", message: no todos }\n',
    'src/ünïcode "q".ts': '// TODO\n',
  });
  expect(runRules(root).fails[0]).toMatch(/^src\/ünïcode "q"\.ts:1: no todo/);
});
