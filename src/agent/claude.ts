/**
 * The agent adapter: one Claude Code session per task (`claude -p`), resumed across usage-limit stops and errors so
 * it keeps its context. The agent definitions travel with the run (`--agents <file>`), so the worktree needs nothing
 * committed. `TASHFIN_AGENT_CMD` replaces the command (tests use a scripted stand-in).
 */
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { adminChanged, adminFacts, restoreAdmin, wrap } from './sandbox.ts';
import type { Config } from '../config/types.ts';
import { TOOL_ROOT } from '../core/paths.ts';
import { sleep } from '../core/sh.ts';

export const AGENTS = ['tashfin', 'tashfin-reviewer', 'tashfin-investigator'] as const;
const MAX_RESUMES = 12;

type AgentDef = { description: string; prompt: string; tools?: string[]; model?: string };

/** Parses an agent file: YAML front matter, then the prompt. */
export function parseAgent(text: string, name: string): AgentDef {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`Bad front matter in ${name}.md`);
  const fm = Bun.YAML.parse(m[1]) as any;
  return { description: fm.description, prompt: m[2].trim(), ...(fm.tools ? { tools: String(fm.tools).split(/,\s*/) } : {}), ...(fm.model && fm.model !== 'inherit' ? { model: fm.model } : {}) };
}

/**
 * The run's agents: the plugin's builder, reviewer and investigator, each with the project's fragment appended
 * (tashfin/prompts/<agent>.md: the stack, the rules, what to review) and, for the reviewer, the project's lens files
 * (tashfin/prompts/lenses/<lens>.md). The lean flow adds a copy of the reviewer on the fast model.
 */
export function buildAgents(cfg: Config, mode: 'lean' | 'thorough'): Record<string, AgentDef> {
  const agents: Record<string, AgentDef> = {};
  for (const name of AGENTS) {
    const a = parseAgent(readFileSync(join(TOOL_ROOT, 'plugin', 'agents', `${name}.md`), 'utf8'), name);
    const own = join(cfg.root, 'tashfin', 'prompts', `${name}.md`);
    const parts = [a.prompt];
    if (existsSync(own)) parts.push(`## This project (from tashfin/prompts/${name}.md)\n\n${readFileSync(own, 'utf8').trim()}`);
    if (name === 'tashfin-reviewer') {
      const dir = join(cfg.root, 'tashfin', 'prompts', 'lenses');
      const lenses = existsSync(dir) ? new Bun.Glob('*.md').scanSync(dir) : [];
      for (const f of [...lenses].sort()) parts.push(`## Lens \`${f.replace(/\.md$/, '')}\` (this project's)\n\n${readFileSync(join(dir, f), 'utf8').trim()}`);
    }
    agents[name] = { ...a, prompt: parts.join('\n\n') };
  }
  if (mode === 'lean') {
    const r = agents['tashfin-reviewer'];
    agents['tashfin-reviewer-fast'] = { ...r, description: `${r.description} Copy on the fast model for single lenses and normal-tier continuation rounds in the lean flow.`, model: cfg.agent.fast_model };
  }
  return agents;
}

/** Claude Code settings for the run: deny reading or writing secrets files (best effort; the guard refuses adding them). */
export function runSettings(cfg: Config) {
  const paths = cfg.guard.secrets.map((p) => (p.startsWith('**/') || p.startsWith('/') ? p : p.includes('/') ? `./${p}` : `**/${p}`));
  return { permissions: { deny: [...new Set(paths)].flatMap((p) => [`Read(${p})`, `Edit(${p})`, `Write(${p})`]) } };
}

/**
 * How long to wait when the text says a usage limit stopped the session; undefined when it did not. "resets 3pm"
 * waits until two minutes past; a reset days away is checked every 30 minutes.
 */
export function resetWait(text: string, now = new Date()): number | undefined {
  if (!/session limit|usage limit|spend limit|rate[_ ]limit|hit your (?:[\w-]+ )*limit|overloaded/i.test(text)) return undefined;
  if (/resets\s+[A-Z][a-z]{2}\s+\d{1,2}\b/.test(text)) return 30 * 60_000;
  const m = text.match(/resets\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return 15 * 60_000;
  let h = Number(m[1]) % 12;
  if ((m[3] ?? '').toLowerCase() === 'pm') h += 12;
  if (!m[3]) h = Number(m[1]);
  const at = new Date(now);
  at.setHours(h, Number(m[2] ?? 0), 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  const ms = at.getTime() - now.getTime() + 2 * 60_000;
  return ms > 23 * 3600_000 ? 5 * 60_000 : ms;
}

/**
 * What the agent CLI estimates the run's session cost, in US dollars, from <run>/session.jsonl: each call ends with a
 * result line whose `total_cost_usd` is the session's running total (a resumed session carries it on), so the run's
 * cost is the largest one. Undefined when no line carries it (another agent CLI, or no call finished).
 */
export function sessionCost(run: string): number | undefined {
  const f = join(run, 'session.jsonl');
  if (!existsSync(f)) return undefined;
  let max: number | undefined;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.includes('"total_cost_usd"')) continue;
    try {
      const d = JSON.parse(line);
      if (d?.type === 'result' && typeof d.total_cost_usd === 'number' && Number.isFinite(d.total_cost_usd)) max = Math.max(max ?? 0, d.total_cost_usd);
    } catch {
      /* a partial line */
    }
  }
  return max === undefined ? undefined : Math.round(max * 10_000) / 10_000;
}

export class SandboxTampered extends Error {}

export type Session = { id: string; run: string; cwd: string; env: Record<string, string>; cfg: Config; log: (event: string, data?: Record<string, unknown>) => void; notify?: (msg: string) => void };

/** One call of the agent CLI; streams its events into <run>/session.jsonl. */
async function call(s: Session, prompt: string, resume: boolean): Promise<{ text: string; isError: boolean }> {
  const cmd = process.env.TASHFIN_AGENT_CMD ? process.env.TASHFIN_AGENT_CMD.split(' ') : [s.cfg.agent.command];
  const args = [
    ...cmd,
    '-p',
    prompt,
    '--agent',
    'tashfin',
    '--agents',
    join(s.run, 'agents.json'),
    '--settings',
    join(s.run, 'settings.json'),
    '--permission-mode',
    'bypassPermissions',
    '--output-format',
    'stream-json',
    '--verbose',
    '--strict-mcp-config', // no MCP servers: a headless run must not start the user's bots or browsers
    ...(resume ? ['--resume', s.id] : ['--session-id', s.id]),
  ];
  // The agent runs the full gate in the background and ends its turn to wait; a gate may wait for another lane's
  // end-to-end lock, so background jobs may run for 5 hours.
  const sessionEnv = { ...s.env, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: String(5 * 3600_000) };
  const boxed = wrap(s.cfg, args, { cwd: s.cwd, run: s.run, env: sessionEnv });
  if (boxed && !resume) s.log('sandbox', { image: s.cfg.sandbox!.image, network: s.cfg.sandbox!.network, docker_socket: s.cfg.sandbox!.docker_socket });
  const before = boxed ? adminFacts(s.cwd) : undefined;
  const proc = Bun.spawn(boxed?.argv ?? args, { cwd: s.cwd, env: boxed?.env ?? ({ ...process.env, ...sessionEnv } as Record<string, string>), stdout: 'pipe', stderr: 'pipe' });
  if (boxed) proc.exited.finally(() => boxed.cleanup());
  let text = '';
  let isError = false;
  let buf = '';
  let closing: ReturnType<typeof setTimeout> | undefined;
  const decoder = new TextDecoder();
  for await (const chunk of proc.stdout as any) {
    const str = decoder.decode(chunk);
    appendFileSync(join(s.run, 'session.jsonl'), str);
    buf += str;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      try {
        const e = JSON.parse(line);
        if (e.type === 'result') {
          text = String(e.result ?? '');
          isError = Boolean(e.is_error);
          s.log('session.result', { subtype: e.subtype, is_error: e.is_error, turns: e.num_turns, cost_usd: e.total_cost_usd, ms: e.duration_ms });
          // Declared and its turn ended: do not wait for background jobs it left running (the launcher re-checks).
          if (!closing && existsSync(join(s.run, 'result.json'))) {
            closing = setTimeout(() => {
              s.log('session.closed', { reason: 'result.json written; background jobs left running' });
              proc.kill();
            }, 30_000);
          }
        }
        if (e.type === 'assistant') for (const c of e.message?.content ?? []) if (c.type === 'tool_use' && c.name === 'Agent') s.log('subagent', { type: c.input?.subagent_type, desc: c.input?.description });
      } catch {
        /* partial line */
      }
    }
  }
  const err = await new Response(proc.stderr).text();
  const code = await proc.exited;
  if (before && adminChanged(before)) {
    // The session changed where git on the host would look for its config: nothing of this run may be trusted.
    restoreAdmin(before);
    s.log('sandbox.tampered', { paths: before.paths });
    throw new SandboxTampered('The session changed the worktree\'s git admin files (.git, commondir, gitdir or config.worktree); they were put back, the run is stopped and nothing lands.');
  }
  if (closing) return (clearTimeout(closing), { text, isError: false });
  if (err.trim()) appendFileSync(join(s.run, 'session.stderr'), err);
  return { text: text || err, isError: isError || code !== 0 };
}

/** Runs the session until it writes <run>/result.json: limits waited out, errors retried, the same context. */
export async function drive(s: Session, msg: string, resume: boolean, o: { pauseMs?: number } = {}) {
  const result = join(s.run, 'result.json');
  rmSync(result, { force: true });
  const started = () => existsSync(join(s.run, 'session.jsonl')) && readFileSync(join(s.run, 'session.jsonl'), 'utf8').includes(s.id);
  let r = await call(s, msg, resume && started());
  for (let n = 0; n < MAX_RESUMES && !existsSync(result); n++) {
    const wait = resetWait(r.text);
    if (wait !== undefined) {
      s.log('usage.wait', { minutes: Math.round(wait / 60_000), reason: r.text.slice(0, 200) });
      s.notify?.(`waiting ${Math.round(wait / 60_000)} min for the usage limit`);
      await sleep(wait);
      n--;
    } else if (!r.isError) {
      s.log('session.no-result');
    } else {
      s.log('session.error', { text: r.text.slice(0, 500) });
      await sleep(o.pauseMs ?? Number(process.env.TASHFIN_RETRY_PAUSE_MS ?? 60_000));
    }
    r = started()
      ? await call(s, 'Continue the task from where you stopped. Re-read $RUN/ladder.md and $RUN/implementation.md if you need to, finish the phases, and write $RUN/result.json.', true)
      : await call(s, msg, false);
  }
}
