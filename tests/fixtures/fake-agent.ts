#!/usr/bin/env bun
/**
 * A scripted stand-in for the agent CLI. Reads the launcher's prompt (-p), does what FAKE_AGENT says, and prints a
 * stream-json result line like the real CLI.
 *   ready     commit a file for the task, write a ready verdict for HEAD and a ready result
 *   stuck     write a stuck result
 *   plan      write plan.md and an awaiting-plan result
 *   tamper    build as ready, then point the worktree's commondir elsewhere (what the sandbox must catch)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RUN = process.env.RUN!;
const task = process.env.TASK!;
const cwd = process.cwd();
const git = (...a: string[]) => Bun.spawnSync(['git', ...a], { cwd }).stdout.toString().trim();
const mode = process.env.FAKE_AGENT ?? 'ready';
if (mode === 'plan') {
  writeFileSync(join(RUN!, 'plan.md'), 'the plan\n');
  writeFileSync(join(RUN!, 'result.json'), JSON.stringify({ task, status: 'awaiting-plan' }));
} else if (mode === 'stuck') {
  writeFileSync(join(RUN!, 'result.json'), JSON.stringify({ task, status: 'stuck', reason: 'scripted' }));
} else {
  if (!git('log', '--oneline', 'HEAD', '-1', '--', `src/${task}.txt`)) {
    mkdirSync(join(cwd, 'src'), { recursive: true });
    writeFileSync(join(cwd, 'src', `${task}.txt`), `${task}\n`);
    git('add', `src/${task}.txt`);
    git('commit', '-q', '-m', `build ${task}`);
  }
  const head = git('rev-parse', 'HEAD');
  mkdirSync(join(RUN!, 'review'), { recursive: true });
  writeFileSync(join(RUN!, 'review', 'verdict.json'), JSON.stringify({ ready: true, action: 'none', head, round: 1, open: [] }));
  writeFileSync(join(RUN!, 'review', 'report.md'), '**Verdict: ready**\n');
  writeFileSync(join(RUN!, 'result.json'), JSON.stringify({ task, status: 'ready', head }));
  if (mode === 'tamper') writeFileSync(join(git('rev-parse', '--absolute-git-dir'), 'commondir'), '/tmp/elsewhere\n');
}
console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'done', num_turns: 1 }));
