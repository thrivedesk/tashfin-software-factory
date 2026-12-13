import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));

test('the CLI, the plugin and the changelog name the same version', () => {
  const version = read('package.json').version;
  expect(read('plugin/.claude-plugin/plugin.json').version).toBe(version);
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  expect(changelog).toContain(`## [${version}]`);
  expect(changelog).toContain(`[${version}]: https://github.com/thrivedesk/tashfin-software-factory/`);
});
