#!/usr/bin/env bun
/**
 * tashfin: one command for the factory. Run it from inside your project's checkout.
 *
 *   tashfin init [--preset rust|node|python|none] [--name <project>] [--example tutorial|minimal|rust-react|sandbox]
 *   tashfin doctor                   is this machine and this project ready? exit 1 when something must be fixed
 *   tashfin plan check | status | next | brief <ID> | milestone [<ID>|next|clear]
 *   tashfin gate [--task <ID>] [--fast] [--skip a,b] [--no-e2e] [--only a,b] [--out f.json] [--no-cache] [--list]
 *   tashfin run <ID> [--land pr|main|none] [--guidance "…"] [--brief-file f] [--port n] [--force]
 *                    [--plan-gate] [--approve-gate] [--decide auto|owner] [--thorough] [--risk high|normal]
 *                    [--review-rounds n] [--fix-rounds n]
 *   tashfin approve <ID> [--revise "…"]
 *   tashfin runs [<ID>]
 *   tashfin queue [--dry] [--lanes n] [--max-tasks n] [--only A,B] [--land pr|main] [--thorough]
 *   tashfin queue --pause [--only A,B] | --resume | --stop
 *   tashfin dashboard [--port 7777]
 *   tashfin start [--port 7777] [--lanes n] [--land pr|main] [--only A,B] [--thorough] [--no-dashboard]
 *   tashfin status [--json]          exit 0 completed, 10 running, 11 finished with tasks needing you, 12 stopped
 *   tashfin wait [--timeout <min>]   blocks until the build stops running; same exit codes as status
 *   tashfin stop [--all]             --all also stops the dashboard
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config/load.ts';
import type { Config } from './config/types.ts';
import { projectRoot, stateDir, TOOL_ROOT } from './core/paths.ts';
import { listChecks, runGate } from './gate/gate.ts';
import { brief } from './plan/brief.ts';
import { allowFile, allowFor, doneSet, loadPlan, nextTask, notStartable, readAllow, writeAllow } from './plan/plan.ts';

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (n: string) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const flag = (n: string) => argv.includes(n);
const list = (n: string) => opt(n)?.split(',').map((s) => s.trim()).filter(Boolean);
const num = (n: string) => (opt(n) === undefined ? undefined : Number(opt(n)));
const usage = () => {
  const text = require('node:fs').readFileSync(import.meta.path, 'utf8') as string;
  console.log(text.match(/\/\*\*([\s\S]*?)\*\//)![1].replace(/^ \* ?/gm, '').trim());
};

function project(): { cfg: Config; state: string } {
  const root = projectRoot();
  const cfg = loadConfig(root);
  const state = stateDir(cfg.project.name);
  mkdirSync(state, { recursive: true });
  return { cfg, state };
}

async function main(): Promise<number> {
  switch (cmd) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      usage();
      return 0;

    case 'version':
    case '--version':
      console.log(JSON.parse(require('node:fs').readFileSync(join(TOOL_ROOT, 'package.json'), 'utf8')).version);
      return 0;

    case 'doctor': {
      const { doctor, doctorText } = await import('./doctor/doctor.ts');
      const r = await doctor(process.cwd());
      for (const l of doctorText(r.lines)) console.log(l);
      return r.ok ? 0 : 1;
    }

    case 'init': {
      const { init } = await import('./init/init.ts');
      for (const line of init(projectRoot(), { preset: opt('--preset'), name: opt('--name'), example: opt('--example') })) console.log(line);
      return 0;
    }

    case 'plan': {
      const { cfg, state } = project();
      const plan = loadPlan(cfg);
      const sub = argv[1] ?? 'status';
      if (sub === 'check') {
        console.log(`${cfg.plan.tasks}: ${plan.tasks.length} task(s), ${plan.milestones.length} milestone(s), valid`);
        return 0;
      }
      const done = doneSet(plan, cfg, state);
      if (sub === 'status') {
        const allow = readAllow(state);
        const groups = [...plan.milestones.map((m) => m.id), undefined];
        for (const g of groups) {
          const ts = plan.tasks.filter((t) => t.milestone === g);
          if (!ts.length) continue;
          const m = plan.milestones.find((x) => x.id === g);
          console.log(`\n${g ? `${g}: ${m!.title}` : '(no milestone)'}${m?.held ? `  [held: ${m.held}]` : ''}  ${ts.filter((t) => done.has(t.id)).length}/${ts.length}`);
          for (const t of ts) {
            const why = notStartable(t, plan);
            const mark = done.has(t.id) ? 'x' : why ? '-' : t.deps.every((d) => done.has(d)) ? '>' : ' ';
            console.log(`  [${mark}] ${t.id.padEnd(10)} ${t.title}${why ? `  (${why})` : ''}${allow && !done.has(t.id) && !allow.has(t.id) ? '  (not allowed)' : ''}`);
          }
        }
        const next = nextTask(plan, done, allow ? new Set(plan.tasks.map((t) => t.id).filter((id) => !allow.has(id))) : undefined);
        console.log(`\n${done.size}/${plan.tasks.length} done. Next: ${next ? `${next.id} ${next.title}` : 'nothing ready'}${allow ? ` (allow-list: ${[...allow].join(' ')})` : ''}`);
        return 0;
      }
      if (sub === 'next') {
        const t = nextTask(plan, done);
        console.log(t ? t.id : '');
        return t ? 0 : 1;
      }
      if (sub === 'brief') {
        const t = plan.tasks.find((x) => x.id === argv[2]);
        if (!t) throw new Error(`No task ${argv[2]} in ${cfg.plan.tasks}`);
        console.log(brief(t, plan, cfg));
        return 0;
      }
      if (sub === 'milestone') {
        const which = argv[2];
        if (!which) {
          const allow = readAllow(state);
          console.log(allow ? `allow-list: ${[...allow].join(' ')}` : 'no allow-list: the queue builds every ready task');
          return 0;
        }
        if (which === 'clear') {
          require('node:fs').rmSync(allowFile(state), { force: true });
          console.log('allow-list removed: the queue builds every ready task');
          return 0;
        }
        const r = allowFor(plan, done, which);
        if (!r.milestone) {
          console.log('every milestone is done or held');
          return 1;
        }
        writeAllow(state, r.ids);
        console.log(`milestone ${r.milestone.id}: the queue may build ${r.ids.join(' ') || 'nothing (all done)'}`);
        if (r.blocked.length) console.log(`waiting on work outside the allow-list: ${r.blocked.join(', ')}`);
        return 0;
      }
      throw new Error(`unknown: tashfin plan ${sub}`);
    }

    case 'gate': {
      const { cfg, state } = project();
      if (flag('--list')) {
        for (const l of listChecks(cfg, process.cwd(), flag('--fast'))) console.log(l);
        return 0;
      }
      let plan;
      try {
        plan = loadPlan(cfg);
      } catch {
        /* ad-hoc task or no plan yet */
      }
      const out = opt('--out');
      const r = await runGate({
        cfg,
        state,
        cwd: projectRoot(),
        task: opt('--task'),
        plan,
        fast: flag('--fast'),
        keepGoing: flag('--keep-going') || undefined,
        only: list('--only'),
        skip: [...(list('--skip') ?? []), ...(flag('--no-e2e') ? ['e2e'] : [])],
        out,
        logDir: opt('--logs') ?? (out ? out.replace(/\.json$/, '') + '-logs' : undefined),
        noCache: flag('--no-cache'),
      });
      console.log(JSON.stringify(r, null, 2));
      return r.green || (r.full === false && r.failed.length === 0) ? 0 : 1;
    }

    case 'run': {
      const { cfg, state } = project();
      const id = argv[1];
      if (!id || id.startsWith('-')) throw new Error('Usage: tashfin run <TASK-ID> [options]; see tashfin help');
      const { runTask } = await import('./run/run.ts');
      const land = opt('--land') as any;
      if (land && !['pr', 'main', 'none'].includes(land)) throw new Error('--land must be pr, main or none');
      const decide = opt('--decide') as any;
      if (decide && !['auto', 'owner'].includes(decide)) throw new Error('--decide must be auto or owner');
      const risk = opt('--risk') as any;
      if (risk && !['high', 'normal'].includes(risk)) throw new Error('--risk must be high or normal');
      const fin = await runTask(cfg, state, id, {
        land,
        guidance: opt('--guidance'),
        briefFile: opt('--brief-file'),
        port: num('--port'),
        force: flag('--force'),
        planGate: flag('--plan-gate'),
        approveGate: flag('--approve-gate'),
        decide,
        reviewRounds: num('--review-rounds'),
        fixRounds: num('--fix-rounds'),
        thorough: flag('--thorough'),
        risk,
      });
      printOutcome(fin);
      return ['landed', 'ready'].includes(fin.outcome) || fin.outcome.startsWith('awaiting-') ? 0 : 1;
    }

    case 'approve': {
      const { cfg, state } = project();
      const { approve } = await import('./run/run.ts');
      const fin = await approve(cfg, state, argv[1], opt('--revise'));
      printOutcome(fin);
      return ['landed', 'ready'].includes(fin.outcome) || fin.outcome.startsWith('awaiting-') ? 0 : 1;
    }

    case 'runs': {
      const { state } = project();
      const { runsStatus } = await import('./run/run.ts');
      for (const l of runsStatus(state, argv[1])) console.log(l);
      return 0;
    }

    case 'queue': {
      const { cfg, state } = project();
      const { control, queue } = await import('./queue/queue.ts');
      const ctl = (['pause', 'resume', 'stop'] as const).find((c) => flag(`--${c}`));
      if (ctl) {
        for (const line of control(state, ctl, list('--only'))) console.log(line);
        return 0;
      }
      return queue(cfg, state, {
        dry: flag('--dry'),
        lanes: num('--lanes'),
        maxTasks: num('--max-tasks'),
        only: list('--only'),
        land: opt('--land') as any,
        thorough: flag('--thorough'),
        argv: argv.slice(1),
      });
    }

    case 'dashboard': {
      const { cfg, state } = project();
      const { serve } = await import('./dashboard/dashboard.ts');
      serve(cfg, state, { port: num('--port') });
      return await new Promise<number>(() => {});
    }

    case 'start': {
      const { cfg, state } = project();
      const { start } = await import('./start/start.ts');
      const r = await start(cfg, state, { port: num('--port'), lanes: num('--lanes'), land: opt('--land'), only: list('--only'), thorough: flag('--thorough'), noDashboard: flag('--no-dashboard') });
      for (const l of r.lines) console.log(l);
      return r.code;
    }

    case 'status': {
      const { cfg, state } = project();
      const { status, statusText, STATUS_CODE } = await import('./start/start.ts');
      const s = status(cfg, state, num('--port'));
      console.log(flag('--json') ? JSON.stringify(s, null, 2) : statusText(s));
      return STATUS_CODE[s.state];
    }

    case 'wait': {
      const { cfg, state } = project();
      const { waitFor, statusText, STATUS_CODE } = await import('./start/start.ts');
      const s = await waitFor(cfg, state, { timeoutMin: num('--timeout') });
      console.log(statusText(s));
      return STATUS_CODE[s.state];
    }

    case 'stop': {
      const { state } = project();
      const { stop } = await import('./start/start.ts');
      for (const l of stop(state, flag('--all'))) console.log(l);
      return 0;
    }

    default:
      console.error(`unknown command: ${cmd}\n`);
      usage();
      return 2;
  }
}

function printOutcome(fin: { task: string; outcome: string; run: string; landed?: string; reason?: string; plan?: unknown; review?: unknown }) {
  console.log(`\n${fin.task}: ${fin.outcome}${fin.landed ? ` (${fin.landed})` : ''}${fin.reason ? `\n${fin.reason}` : ''}`);
  if (fin.outcome === 'awaiting-plan') console.log(`Plan: ${fin.plan}\nApprove: tashfin approve ${fin.task}\nRevise:  tashfin approve ${fin.task} --revise "<what to change>"`);
  if (fin.outcome === 'awaiting-approval') console.log(`Review: ${fin.review}\nApprove: tashfin approve ${fin.task}\nRevise:  tashfin approve ${fin.task} --revise "<what to change>"`);
  console.log(`Run: ${fin.run}`);
}

/** Exits once stdout has been flushed: a pipe reader (an agent parsing `status --json`) must get the whole output. */
const exitAfterFlush = (code: number) => process.stdout.write('', () => process.exit(code));

if (import.meta.main) {
  main().then(exitAfterFlush, (e) => {
    console.error(`tashfin: ${(e as Error).message}`);
    exitAfterFlush(1);
  });
}

