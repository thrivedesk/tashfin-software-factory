/**
 * Landing a verified task. `pr`: push the branch and open (or reuse) a pull request whose body carries the review
 * report and the decisions the agent made alone. `main`: squash onto the default branch in a dedicated worktree, as
 * one commit named by `land.commit`, then push (with a remote) or move the local branch (without one); only a HEAD
 * that already contains the base lands, so what lands is exactly the tree the launcher's gate passed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { baseRef, fetchBase, hasRemote } from '../core/git.ts';
import { GIT_NET_ENV, must, sh, sleep } from '../core/sh.ts';
import { recordFull } from '../e2e/select.ts';
import type { Plan } from '../plan/plan.ts';

export type LandContext = {
  cfg: Config;
  state: string;
  id: string;
  title: string;
  branch: string;
  wt: string;
  RUN: string;
  head: string;
  gate: any;
  verdict: any;
  decided: string;
  plan?: Plan;
  log: (event: string, data?: Record<string, unknown>) => void;
};
export type Landed = { ok: true; where: string } | { ok: false; reason: string };

export const commitSubject = (template: string, id: string, title: string) => template.replaceAll('{id}', id).replaceAll('{title}', title);

/** Moves local `branch` from `old` to `next`: the checkout that has it checked out is fast-forwarded (so its files
 * follow), else the ref moves only if it still points at `old`. Returns why it failed, or undefined. */
function advanceLocal(root: string, branch: string, old: string, next: string): string | undefined {
  const holder = sh(['git', 'worktree', 'list', '--porcelain'], { cwd: root })
    .out.split('\n\n')
    .map((b) => ({ path: b.match(/^worktree (.+)$/m)?.[1], branch: b.match(/^branch (.+)$/m)?.[1] }))
    .find((w) => w.branch === `refs/heads/${branch}`);
  if (holder?.path) {
    const r = sh(['git', 'merge', '--ff-only', '-q', next], { cwd: holder.path });
    return r.code === 0 ? undefined : `fast-forwarding ${branch} in ${holder.path} failed (uncommitted changes there touch the same files?):\n${(r.out + r.err).slice(-800)}`;
  }
  const r = sh(['git', 'update-ref', `refs/heads/${branch}`, next, old], { cwd: root });
  return r.code === 0 ? undefined : `update-ref ${branch} failed: ${r.err.slice(-400)}`;
}

export async function landTask(c: LandContext, mode: 'pr' | 'main'): Promise<Landed> {
  const { cfg } = c;
  const BASE = cfg.project.default_branch;
  const BASE_REF = baseRef(cfg.root, BASE);
  const remote = hasRemote(cfg.root);
  const subject = commitSubject(cfg.land.commit, c.id, c.title);

  if (mode === 'pr') {
    if (!remote) return { ok: false, reason: 'land mode "pr" needs a git remote, and this repository has none. The branch is kept; rerun with --land main or add a remote.' };
    must(['git', 'push', '-q', '-f', '-u', 'origin', `HEAD:refs/heads/${c.branch}`], { cwd: c.wt, env: GIT_NET_ENV, timeoutMs: 300_000 });
    const report = existsSync(join(c.RUN, 'review', 'report.md')) ? readFileSync(join(c.RUN, 'review', 'report.md'), 'utf8') : '';
    const ran = (c.gate?.gates ?? [])
      .filter((x: any) => x.status !== 'skip')
      .map((x: any) => `${x.name} ${x.seconds}s`)
      .join(', ');
    const body = join(c.RUN, 'pr-body.md');
    writeFileSync(
      body,
      `**${c.id}: ${c.title}**\n\nBuilt by Tashfin. Every applicable check passed on \`${c.head.slice(0, 7)}\` (${ran}), and the independent review is ready after ${c.verdict?.round ?? '?'} round(s).\n\n${c.decided ? `**Decisions made without the owner** (check these):\n\n${c.decided.slice(0, 20_000)}\n\n` : ''}<details><summary>Review report</summary>\n\n${report.slice(0, 50_000)}\n\n</details>\n`,
    );
    const existing = sh(['gh', 'pr', 'list', '--head', c.branch, '--state', 'open', '--json', 'url', '-q', '.[0].url'], { cwd: c.wt, timeoutMs: 60_000 }).out.trim();
    const url = existing || must(['gh', 'pr', 'create', '--base', BASE, '--head', c.branch, '--title', subject, '--body-file', body], { cwd: c.wt, timeoutMs: 120_000 });
    return { ok: true, where: url };
  }

  const landWt = join(c.state, 'land');
  if (!existsSync(landWt)) must(['git', 'worktree', 'add', '-q', '--detach', landWt, BASE_REF], { cwd: cfg.root });
  const contains = () => sh(['git', 'merge-base', '--is-ancestor', BASE_REF, c.head], { cwd: landWt }).code === 0;
  const noteFull = (landed: string) => {
    const e2e = (c.gate?.gates ?? []).find((g: any) => g.e2e);
    if (e2e?.status === 'pass' && e2e.e2e?.scope === 'all') recordFull(c.state, landed, c.id);
  };
  for (let i = 0; i < 3; i++) {
    fetchBase(landWt, BASE);
    const old = must(['git', 'rev-parse', BASE_REF], { cwd: landWt });
    must(['git', 'reset', '-q', '--hard', old], { cwd: landWt });
    // The base moved outside Tashfin between the check and here: land nothing untested, let the queue retry it.
    if (!contains()) return { ok: false, reason: `${BASE} moved outside Tashfin just before landing; rerun to catch up` };
    const subjects = must(['git', 'log', '--no-merges', '--format=- %s', `${old}..${c.head}`], { cwd: landWt });
    if (sh(['git', 'merge', '--squash', c.head], { cwd: landWt }).code !== 0) {
      sh(['git', 'reset', '-q', '--hard', old], { cwd: landWt });
      return { ok: false, reason: `Squash onto ${BASE} conflicts; rebase ${c.branch}` };
    }
    writeFileSync(join(c.RUN, 'commit.txt'), `${subject}\n\n${subjects}\n${cfg.land.trailer ? `\n${cfg.land.trailer}\n` : ''}`);
    must(['git', 'commit', '-q', '-F', join(c.RUN, 'commit.txt')], { cwd: landWt });
    const landed = must(['git', 'rev-parse', 'HEAD'], { cwd: landWt });
    if (remote) {
      if (sh(['git', 'push', '-q', 'origin', `HEAD:${BASE}`], { cwd: landWt, env: GIT_NET_ENV, timeoutMs: 300_000 }).code === 0) {
        if (sh(['git', 'ls-remote', '--exit-code', 'origin', `refs/heads/${c.branch}`], { cwd: landWt, env: GIT_NET_ENV, timeoutMs: 60_000 }).code === 0) {
          sh(['git', 'push', '-q', 'origin', '--delete', c.branch], { cwd: landWt, env: GIT_NET_ENV, timeoutMs: 120_000 });
        }
        noteFull(landed);
        return { ok: true, where: `${BASE} @ ${landed.slice(0, 7)}` };
      }
    } else {
      const why = advanceLocal(cfg.root, BASE, old, landed);
      if (!why) {
        noteFull(landed);
        return { ok: true, where: `${BASE} @ ${landed.slice(0, 7)} (local, no remote)` };
      }
      c.log('land.local-retry', { reason: why });
    }
    await sleep(10_000);
  }
  return { ok: false, reason: `Could not move ${BASE} after 3 tries` };
}
