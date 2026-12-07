/** Python: ruff and pytest when the project has them, and the usual ways a Python check gets silenced. */
import type { Preset } from '../../src/config/types.ts';

const preset: Preset = {
  name: 'python',
  checks: [
    { name: 'lint', run: 'ruff check .', requires: 'ruff', install: 'pip install ruff', fast: true, stage: 1, timeout_s: 300 },
    { name: 'format', run: 'ruff format --check .', requires: 'ruff', install: 'pip install ruff', fast: true, stage: 1, timeout_s: 300 },
    { name: 'tests', run: 'pytest -q', requires: 'pytest', install: 'pip install pytest', fast: true, stage: 2, timeout_s: 1800 },
  ],
  guard: {
    forbid_added: [
      { pattern: '@pytest\\.mark\\.(skip|xfail)\\b|pytest\\.skip\\(|@unittest\\.skip', in: ['**/*.py'], reason: 'skipped test' },
      { pattern: '#\\s*noqa\\b|#\\s*type:\\s*ignore\\b|#\\s*pyright:\\s*ignore|#\\s*pragma:\\s*no cover', in: ['**/*.py'], reason: 'silenced lint, type or coverage check' },
    ],
    forbid_removed_lines_in: ['**/pyproject.toml', '**/ruff.toml', '**/.ruff.toml', '**/setup.cfg', '**/mypy.ini', '**/pytest.ini', '**/tox.ini'],
    test_paths: ['**/tests/**', '**/test_*.py', '**/*_test.py', '**/conftest.py'],
  },
};

export default preset;
