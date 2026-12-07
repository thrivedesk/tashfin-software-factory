/**
 * `tashfin dashboard`: a live view of what the queue is building, step by step, refreshed every few seconds, plus
 * reports per task (time per step and per check, what the review found and fixed, what the final check ran).
 *
 * Read-only: it reads the state directory (queue.json, queue.log, runs/<id>_<time>/), the plan and the base branch's
 * log, and changes nothing, except that it hosts the queue's watchdog (watchdog.ts), which restarts a stalled queue.
 * It listens on 127.0.0.1 only. Routes: / (live), /api (the live data as JSON), /doc (a run document), /report?task=,
 * /reports.
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config/types.ts';
import { mtimeMs, num, readJson, readJsonl as lines } from '../core/fsx.ts';
import { baseRef, hasRemote } from '../core/git.ts';
import { readLedger } from '../core/ledger.ts';
import { machineDir } from '../core/paths.ts';
import { aliveAs, setShDefaults, sh } from '../core/sh.ts';
import { freeGb, swapUsedGb } from '../core/host.ts';
import { landedOnBase, loadPlan, type Plan } from '../plan/plan.ts';
import { QUEUE_NEEDLE, RUN_NEEDLE } from '../queue/queue.ts';
import { STALE_MS, TICK_MS, watchdog } from '../queue/watchdog.ts';
import { analyze } from './insights.ts';

const mtime = (p: string) => (existsSync(p) ? statSync(p).mtime.toISOString() : undefined);
const ID = /^[A-Z][A-Z0-9]*-[0-9]+$/;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** The last `bytes` of a file, whole lines only (session.jsonl grows to tens of MB). */
function tail(p: string, bytes = 256 * 1024): any[] {
  if (!existsSync(p)) return [];
  const size = statSync(p).size;
  const len = Math.min(size, bytes);
  const buf = Buffer.alloc(len);
  const fd = openSync(p, 'r');
  readSync(fd, buf, 0, len, size - len);
  closeSync(fd);
  const out = buf.toString('utf8').split('\n');
  if (size > len) out.shift();
  return out
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return undefined;
      }
    })
    .filter(Boolean);
}

/** Run documents the page may show, by file name inside a run directory (nothing else is served). */
export const DOCS = [
  { file: 'input.md', label: 'The task brief' },
  { file: 'plan.md', label: 'Plan' },
  { file: 'contract.md', label: 'Done criteria (contract)' },
  { file: 'implementation.md', label: 'What was built' },
  { file: 'decisions.md', label: 'Decisions' },
  { file: 'ladder.md', label: 'Fix rounds' },
  { file: 'review/report.md', label: 'Review report' },
];
export const docAllowed = (name: string) => DOCS.some((d) => d.file === name) || /^research[\w-]*\.md$/.test(name);

/** Plain-language "doing now" from the agent's last tool call. */
export function describe(tool: any): string {
  const i = tool.input ?? {};
  const file = (p?: string) => (p ? p.replace(/^.*\/worktrees\/[^/]+\//, '').replace(/^.*\/runs\/[^/]+\//, 'run/') : '');
  switch (tool.name) {
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
      return `Writing ${file(i.file_path)}`;
    case 'Read':
      return `Reading ${file(i.file_path)}`;
    case 'Grep':
    case 'Glob':
      return `Searching the code for ${String(i.pattern ?? '').slice(0, 60)}`;
    case 'Agent':
    case 'Task':
      return `Asked a helper: ${i.description ?? ''}`;
    case 'WebFetch':
    case 'WebSearch':
      return `Checking official docs: ${String(i.url ?? i.query ?? '').slice(0, 80)}`;
    case 'Bash': {
      const c = String(i.command ?? '');
      if (/(\bcli\.ts|\btashfin) gate\b/.test(c)) return /--fast/.test(c) ? 'Running the quick checks (gate --fast)' : 'Running all checks (the gate)';
      if (/git commit/.test(c)) return 'Saving work (git commit)';
      return i.description ? String(i.description) : `Running: ${c.slice(0, 80)}`;
    }
    case 'ToolSearch':
    case 'TodoWrite':
    case 'TaskCreate':
    case 'TaskUpdate':
      return 'Organising its next steps';
    default:
      return tool.name;
  }
}

type Check = { level: 'ok' | 'wait' | 'bad'; label: string; detail?: string };
type Proc = { pid: number; min: number; cmd: string };
const etimeMin = (e: string) => {
  const [d, rest] = e.includes('-') ? e.split('-') : ['0', e];
  const p = rest.split(':').map(Number);
  const [h, m] = p.length === 3 ? [p[0], p[1]] : [0, p[0]];
  return Number(d) * 1440 + h * 60 + m;
};
const processes = (): Proc[] =>
  sh(['ps', '-axo', 'pid=,etime=,command='])
    .out.split('\n')
    .map((l) => {
      const m = l.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/);
      return m ? { pid: Number(m[1]), min: etimeMin(m[2]), cmd: m[3] } : undefined;
    })
    .filter(Boolean) as Proc[];
const isAgent = (cmd: string) => /^(claude|\S*\/claude)\s/.test(cmd);

const CSS = `
:root{--bg:#f6f7f9;--card:#fff;--ink:#1d2330;--mute:#6b7280;--line:#e5e7eb;--brand:#4f46e5;--ok:#059669;--warn:#d97706;--bad:#dc2626}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--ink)}
header{display:flex;align-items:center;gap:16px;padding:16px 24px;background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0}
header h1{font-size:18px;margin:0}.pill{padding:2px 10px;border-radius:99px;font-size:12px;font-weight:600}
.live{background:#d1fae5;color:var(--ok)}.pill.amber{background:#fef3c7;color:var(--warn)}.dead{background:#fee2e2;color:var(--bad)}
.bar{flex:1;height:10px;background:var(--line);border-radius:99px;overflow:hidden;max-width:420px}.bar>i{display:block;height:100%;background:var(--brand)}
main{display:grid;grid-template-columns:minmax(0,2fr) minmax(280px,1fr);gap:20px;padding:20px 24px;max-width:1400px;margin:auto}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin-bottom:20px}
h2{font-size:15px;margin:0 0 12px}h3{font-size:13px;margin:16px 0 6px;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}
.task-id{font-weight:700;color:var(--brand)}.mute{color:var(--mute)}
.steps{list-style:none;margin:0;padding:0}.steps li{display:flex;gap:12px;align-items:flex-start;padding:8px 0;border-bottom:1px dashed var(--line)}
.dot{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;border:2px solid var(--line);color:var(--mute)}
.done .dot{background:var(--ok);border-color:var(--ok);color:#fff}.active .dot{border-color:var(--brand);color:var(--brand);animation:pulse 1.4s infinite}
@keyframes pulse{50%{box-shadow:0 0 0 6px rgba(79,70,229,.15)}}
.now{background:#eef2ff;border-radius:10px;padding:12px 14px;margin:12px 0}.now b{color:var(--brand)}
.said{white-space:pre-wrap;font-size:13px;color:#374151;border-left:3px solid var(--line);padding-left:10px;margin-top:8px}
ul.plain{margin:0;padding-left:18px}ul.plain li{margin:2px 0}
.g-ok{color:var(--ok);font-weight:600}.g-wait{color:var(--warn);font-weight:600}.g-bad{color:var(--bad);font-weight:600}
.list{max-height:70vh;overflow:auto}.row{display:flex;gap:8px;padding:4px 0;border-bottom:1px solid #f1f2f4;font-size:13px}
.row .s{flex:none;width:18px;text-align:center}.ms{font-size:11px;font-weight:700;color:var(--mute);margin:10px 0 4px}
.row.running{background:#eef2ff;border-radius:6px}.row.failed .s{color:var(--bad)}
a{color:var(--brand)}.docs{display:flex;flex-wrap:wrap;gap:8px}.docs a{padding:4px 10px;border:1px solid var(--line);border-radius:8px;text-decoration:none;font-size:13px}
.pv{padding:12px 20px}
dialog{width:min(900px,92vw);max-height:86vh;border:1px solid var(--line);border-radius:12px;padding:0}dialog::backdrop{background:rgba(15,23,42,.35)}
.mhead{display:flex;justify-content:space-between;align-items:center;padding:12px 18px;border-bottom:1px solid var(--line);position:sticky;top:0;background:#fff}
.mbody{padding:8px 22px 22px;overflow:auto;max-height:calc(86vh - 56px);font-size:14px}.mbody pre{background:#f3f4f6;padding:10px;border-radius:8px;overflow:auto;font-size:12px}
.mbody h2,.mbody h3,.mbody h4,.mbody h5{margin:18px 0 6px}
code{font-size:12px;background:#f3f4f6;padding:1px 5px;border-radius:4px}

table.t{border-collapse:collapse;width:100%;font-size:13px}table.t th,table.t td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}table.t th{color:var(--mute);font-weight:600}
.hbar{height:8px;background:var(--brand);border-radius:4px;min-width:2px}.hot .hbar{background:var(--warn)}.hot td:first-child{font-weight:700}
.kpi{display:flex;gap:14px;flex-wrap:wrap;margin:6px 0 4px}.kpi div{background:#f8fafc;border:1px solid var(--line);border-radius:10px;padding:10px 14px;min-width:150px}.kpi b{display:block;font-size:20px}
.wrap{max-width:1100px;margin:auto;padding:20px 24px}.sev-important{color:var(--warn);font-weight:600}.sev-critical{color:var(--bad);font-weight:700}.sev-suggestion{color:var(--mute)}
`;

const PAGE = /* html */ `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Tashfin · live</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${ CSS }</style></head><body>
<header><h1>Tashfin · live build <span id="repo" class="mute" style="font-weight:400"></span></h1><span id="alive" class="pill"></span><div class="bar"><i id="bar"></i></div><span id="count" class="mute"></span><a href="/reports">Task reports</a><span id="upd" class="mute" style="margin-left:auto"></span></header>
<div class="wrap" style="padding-bottom:0"><div id="done" class="card" style="display:none;border-color:#16a34a"><h2>✅ Completed</h2><p>Every task in the plan has landed. Per-task reports: <a href="/reports">Task reports</a>.</p></div></div>
<dialog id="modal"><div class="mhead"><b id="mtitle"></b><button onclick="document.getElementById('modal').close()">Close</button></div><div id="mbody" class="mbody"></div></dialog>
<main><section id="left"></section><aside><div class="card"><h2>All tasks</h2><div id="list" class="list"></div></div></aside></main>
<script>
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ago=t=>{if(!t)return'';const s=Math.round((Date.now()-new Date(t))/1000);return s<60?s+'s ago':s<3600?Math.round(s/60)+' min ago':(s/3600).toFixed(1)+' h ago'};
const mins=t=>t?Math.round((Date.now()-new Date(t))/60000):0;
const time=t=>t?new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
function render(d){
 const hl=d.health||{level:d.alive?'ok':'bad',headline:d.alive?'Working':'Queue stopped',checks:[]};document.getElementById('done').style.display=d.completed?'block':'none';document.getElementById('alive').className='pill '+({ok:'live',wait:'amber',bad:'dead'}[hl.level]);document.getElementById('alive').textContent='● '+hl.headline;
 document.getElementById('bar').style.width=(100*d.done/d.total)+'%';document.getElementById('count').textContent=d.done+' of '+d.total+' tasks done';
 document.getElementById('upd').textContent='updated '+new Date().toLocaleTimeString();
 document.getElementById('repo').textContent=(d.project||'')+' · lands as '+(d.land||'');
 let h='';
 if(d.taskError)h+='<div class="card"><h2 class="g-bad">The plan does not load</h2><code>'+esc(d.taskError)+'</code></div>';
 if(hl.checks.length){const dot={ok:'g-ok',wait:'g-wait',bad:'g-bad'};h+='<div class="card"><h2>Is it really working?</h2><ul class="plain">'+hl.checks.map(c=>'<li><span class="'+dot[c.level]+'">●</span> <b>'+esc(c.label)+'</b>: '+esc(c.detail||'')+'</li>').join('')+(d.runs||[]).filter(r=>r.health).map(r=>'<li><span class="'+dot[r.health.level]+'">●</span> <b>'+esc(r.id)+'</b>: '+esc(r.health.label)+(r.health.detail?' — '+esc(r.health.detail):'')+'</li>').join('')+'</ul></div>'}
 for(const r of d.runs||[]){const run=r.run||{};
  h+='<div class="card"><h2>Now building <span class="task-id">'+esc(r.id)+'</span></h2><div>'+esc(r.title)+'</div>';
  h+='<div class="mute">Started '+time(run.start)+' · '+mins(run.start)+' min so far'+(d.avgMinutes?' · tasks take ~'+d.avgMinutes+' min on average':'')+'</div>';
  if(run.now)h+='<div class="now"><b>Doing now:</b> '+esc(run.now)+' <span class="mute">('+ago(run.nowAt||run.sessionUpdated)+')</span>'+(run.said?'<div class="said">'+esc(run.said)+'</div>':'')+'</div>';
  h+='<h3>Steps</h3><ol class="steps">'+(run.steps||[]).map((s,i)=>'<li class="'+(s.done?'done':i===run.active?'active':'')+'"><span class="dot">'+(s.done?'✓':i+1)+'</span><div>'+esc(s.label)+(STEPDOC[s.key]&&(run.docs||[]).some(x=>x.file===STEPDOC[s.key][0])?' · <a href="#" onclick="return openDoc(\\''+r.id+'\\',\\''+STEPDOC[s.key][0]+'\\',\\''+STEPDOC[s.key][1]+'\\')">'+STEPDOC[s.key][1]+'</a>':'')+(s.done&&s.at?' <span class="mute">· '+time(s.at)+'</span>':'')+(i===run.active?' <span class="mute">· in progress</span>':'')+'</div></li>').join('')+'</ol>';
  const tm=r.timing;if(tm&&tm.steps.length){const mx=Math.max(...tm.steps.map(x=>x.minutes),1);
   h+='<h3>Time per step so far · <a href="/report?task='+encodeURIComponent(r.id)+'">full report</a></h3><table class="t">'+tm.steps.map(x=>'<tr class="'+(x.label===tm.longest?'hot':'')+'"><td>'+esc(x.label)+(x.label===tm.longest?' · longest':'')+'</td><td style="width:80px">'+x.minutes+' min</td><td><div class="hbar" style="width:'+Math.round(100*x.minutes/mx)+'%"></div></td></tr>').join('')+'</table>';
   if(tm.slowest.length)h+='<div class="mute" style="margin-top:6px">Slowest so far: '+tm.slowest.map(o=>esc(o.what)+' ('+o.minutes+' min)').join(' · ')+'</div>'}
  if(run.docs&&run.docs.length)h+='<h3>Documents</h3><div class="docs">'+run.docs.map(x=>'<a href="#" onclick="return openDoc(\\''+r.id+'\\',\\''+x.file+'\\',\\''+esc(x.label)+'\\')">'+esc(x.label)+'</a>').join('')+'</div>';
  if(run.gates&&run.gates.length){h+='<h3>Check runs</h3><ul class="plain">'+run.gates.map(g=>'<li>'+time(g.at)+' '+(g.full?'':'<span class="mute">quick</span> ')+(g.green?'<span class="g-ok">all green</span>':!g.full&&!g.failed.length?'<span class="g-ok">no failures</span>':'<span class="g-bad">red</span>: '+esc(g.failed.join('; ')))+(g.seconds!=null?' <span class="mute">· '+g.seconds+' s</span>':'')+'</li>').join('')+'</ul>';
   const lg=run.gates[run.gates.length-1],ran=(lg.checks||[]).filter(c=>c.status!=='skip'),gm=Math.max(...ran.map(c=>c.seconds),1);
   if(ran.length)h+='<h3>Time per gate · last check run</h3><table class="t">'+ran.map(c=>'<tr><td>'+esc(c.name)+'</td><td style="width:90px" class="'+(c.status==='pass'?'g-ok':'g-bad')+'">'+esc(c.status)+'</td><td style="width:70px">'+c.seconds+' s</td><td><div class="hbar" style="width:'+Math.round(100*c.seconds/gm)+'%"></div></td></tr>').join('')+'</table>'}
  if(run.rounds){h+='<h3>Review</h3><div>'+run.rounds+' round(s)'+(run.verdict?' · '+(run.verdict.ready?'<span class="g-ok">approved</span>':'<span class="g-bad">asked for fixes</span> ('+(run.verdict.counts?.critical||0)+' critical, '+(run.verdict.counts?.important||0)+' important, '+(run.verdict.counts?.suggestion||0)+' suggestions)'):'')+'</div>';
   if(run.findings.length)h+='<ul class="plain">'+run.findings.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul>'}
  if(run.decisions.length)h+='<h3>Decisions it made on its own</h3><ul class="plain">'+run.decisions.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  if(run.commits.length)h+='<h3>Work saved so far</h3><ul class="plain">'+run.commits.map(c=>'<li><code>'+esc(c.slice(0,7))+'</code> '+esc(c.slice(8))+'</li>').join('')+'</ul>';
  if(run.helpers.length)h+='<h3>Helpers called</h3><ul class="plain">'+run.helpers.slice().reverse().map(x=>'<li>'+time(x.at)+' '+esc(x.desc)+'</li>').join('')+'</ul>';
  h+='</div>';
 }
 if(!(d.runs||[]).length) h+='<div class="card"><h2>Nothing building right now</h2><div class="mute">'+(d.alive?'The queue is between tasks.':'The queue is not running.')+'</div></div>';
 const label={'task.end':e=>(e.status==='landed'?'✅ ':'⚠️ ')+e.task+' '+(e.status==='landed'?'landed ('+e.minutes+' min)':'did not land: '+(e.reason||'').slice(0,140)),'task.start':e=>'▶ '+e.task+' started'+(e.lanes>1?' (lane '+e.lane+' of '+e.lanes+')':''),'task.crashed':e=>'↻ '+e.task+': launcher crashed, retrying in 10 min','task.adopted':e=>'▶ '+e.task+' still building (picked up after a queue restart)','queue.end':e=>'Queue finished','wait.disk':e=>'⏸ waiting: only '+e.freeGb+' GB free','lanes.adaptive':e=>'⇅ holding at '+e.lanes+' of '+e.max+' lanes: '+e.freeGb+' GB free, one more needs '+e.needGb,'queue.watchdog.restart':e=>'↻ the watchdog restarted a stalled queue','queue.stop':e=>'■ queue stopped'};
 h+='<div class="card"><h2>Recent</h2><ul class="plain">'+d.recent.map(e=>'<li><span class="mute">'+time(e.at)+'</span> '+esc((label[e.event]||(x=>x.event))(e))+'</li>').join('')+'</ul></div>';
 document.getElementById('left').innerHTML=h;
 let l='',ms='';const icon={landed:'✅',running:'▶',failed:'⚠️',waiting:'·'};
 for(const t of d.tasks){if(t.ms!==ms){ms=t.ms;l+='<div class="ms">'+esc(ms)+'</div>'}l+='<div class="row '+t.status+'" title="'+esc(t.reason||'')+'"><span class="s">'+icon[t.status]+'</span><span><b>'+(t.status!=='waiting'?'<a href="/report?task='+encodeURIComponent(t.id)+'">'+esc(t.id)+'</a>':esc(t.id))+'</b> '+esc(t.title)+(t.minutes&&t.status==='landed'?' <span class="mute">· '+t.minutes+' min</span>':'')+'</span></div>'}
 document.getElementById('list').innerHTML=l;
 if(!window.scrolled){const el=document.querySelector('.row.running');if(el){el.scrollIntoView({block:'center'});window.scrolled=true}}
}
const STEPDOC={plan:['plan.md','View plan'],build:['implementation.md','What was built'],review:['review/report.md','View review'],final:['contract.md','Done criteria']};
function md(t){const out=[];let code=false,list=false;
 for(const raw of t.split('\\n')){
  if(raw.startsWith('\\x60\\x60\\x60')){if(list){out.push('</ul>');list=false}out.push(code?'</pre>':'<pre>');code=!code;continue}
  if(code){out.push(esc(raw));continue}
  let l=esc(raw).replace(/\\x60([^\\x60]+)\\x60/g,'<code>$1</code>').replace(/\\*\\*([^*]+)\\*\\*/g,'<b>$1</b>');
  const hm=raw.match(/^(#{1,6}) /);const li=raw.match(/^\\s*([-*]|\\d+\\.) /);
  if(!li&&list&&/^\\s+\\S/.test(raw)&&out[out.length-1].endsWith('</li>')){out[out.length-1]=out[out.length-1].slice(0,-5)+' '+l.trim()+'</li>';continue}
  if(!li&&list){out.push('</ul>');list=false}
  if(hm){const n=Math.min(hm[1].length+1,5);out.push('<h'+n+'>'+l.replace(/^#+ /,'')+'</h'+n+'>')}
  else if(li){if(!list){out.push('<ul>');list=true}out.push('<li>'+l.replace(/^\\s*([-*]|\\d+\\.) /,'')+'</li>')}
  else if(raw.trim()==='')out.push('')
  else if(out.length&&out[out.length-1].endsWith('</p>'))out[out.length-1]=out[out.length-1].slice(0,-4)+' '+l+'</p>'
  else out.push('<p>'+l+'</p>')}
 if(list)out.push('</ul>');if(code)out.push('</pre>');return out.join('\\n')}
async function openDoc(task,name,label){const r=await fetch('/doc?task='+encodeURIComponent(task)+'&name='+encodeURIComponent(name));const t=r.ok?await r.text():'Not available yet.';
 document.getElementById('mtitle').textContent=task+' · '+label;document.getElementById('mbody').innerHTML=md(t);document.getElementById('modal').showModal();return false}
async function tick(){try{render(await (await fetch('/api')).json())}catch(e){document.getElementById('upd').textContent='dashboard not reachable'}}
tick();setInterval(tick,5000);
</script></body></html>`;



export function createDashboard(cfg: Config, state: string) {
  const runsDir = join(state, 'runs');
  const latestRun = (id: string) => {
    const runs = existsSync(runsDir) && ID.test(id) ? readdirSync(runsDir).filter((d) => d.startsWith(id + '_')).sort() : [];
    return runs.length ? join(runsDir, runs[runs.length - 1]) : undefined;
  };

  // The container daemon is asked in the background (a hung daemon must not hang the page), only when it is used.
  let docker: { ok: boolean; at: number } | undefined;
  async function probeDocker() {
    const proc = Bun.spawn(['docker', 'version', '--format', '{{.Server.Version}}'], { stdout: 'ignore', stderr: 'ignore' });
    const timer = setTimeout(() => proc.kill(), 20_000);
    const code = await proc.exited;
    clearTimeout(timer);
    docker = { ok: code === 0, at: Date.now() };
  }

  function currentRun(id: string) {
    const R = latestRun(id);
    if (!R) return undefined;
    const st = readJson(join(R, 'state.json')) ?? {};
    const log = lines(join(R, 'log.jsonl'));
    const start = log.find((e: any) => e.event === 'run.start' || e.event === 'run.resume')?.at;
    const gates = readdirSync(R)
      .filter((f) => /^gate-\d+\.json$/.test(f))
      .sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))
      .map((f) => {
        const g = readJson(join(R, f)) ?? {};
        return {
          name: f.replace('.json', ''),
          at: mtime(join(R, f)),
          green: !!g.green,
          full: !!g.full,
          seconds: num(g.seconds, undefined),
          failed: (Array.isArray(g.failed) ? g.failed : []).map((x: unknown) => String(x).split('\n')[0].slice(0, 160)),
          checks: (Array.isArray(g.gates) ? g.gates : []).map((x: any) => ({ name: String(x?.name ?? ''), status: String(x?.status ?? (x?.code === 0 ? 'pass' : 'fail')), seconds: num(x?.seconds), reason: String(x?.reason ?? '') })),
        };
      });
    const reviewDir = join(R, 'review');
    const rounds = existsSync(reviewDir) ? readdirSync(reviewDir).filter((d) => /^round-\d+$/.test(d)).length : 0;
    const v = readJson(join(reviewDir, 'verdict.json'));
    const verdict = v && { ready: v.ready === true, counts: { critical: num(v.counts?.critical), important: num(v.counts?.important), suggestion: num(v.counts?.suggestion) } };
    const findings = existsSync(join(reviewDir, 'report.md'))
      ? readFileSync(join(reviewDir, 'report.md'), 'utf8')
          .split('\n')
          .filter((l) => /^#{2,4} R\d+\./.test(l))
          .map((l) => l.replace(/^#+ /, '').slice(0, 160))
      : [];
    const decisions = existsSync(join(R, 'decisions.md'))
      ? readFileSync(join(R, 'decisions.md'), 'utf8')
          .split('\n')
          .filter((l) => l.startsWith('### '))
          .map((l) => l.slice(4, 164))
      : [];
    const commits =
      st.wt && existsSync(st.wt)
        ? sh(['git', 'log', '--format=%h %s', `${baseRef(st.wt, cfg.project.default_branch)}..HEAD`], { cwd: st.wt })
            .out.trim()
            .split('\n')
            .filter(Boolean)
            .slice(0, 15)
        : [];
    const finalStart = log.find((e: any) => e.event === 'final-gate.start');
    const end = log.find((e: any) => e.event === 'run.end');
    const has = (f: string) => existsSync(join(R, f));
    const steps = [
      { key: 'plan', label: 'Read the task and plan', done: has('plan.md'), at: mtime(join(R, 'plan.md')) },
      { key: 'build', label: 'Build the code and tests', done: gates.length > 0 || (has('implementation.md') && commits.length > 0), at: gates[0]?.at },
      { key: 'checks', label: 'Run all checks', done: gates.some((g) => g.green), at: gates.find((g) => g.green)?.at },
      { key: 'review', label: 'Independent review', done: !!verdict?.ready, at: verdict?.ready ? mtime(join(reviewDir, 'verdict.json')) : undefined },
      { key: 'final', label: 'Final check by the launcher', done: log.some((e: any) => e.event === 'final-gate.green'), at: log.find((e: any) => e.event === 'final-gate.green')?.at },
      { key: 'land', label: st.land === 'pr' ? 'Open the pull request' : st.land === 'none' ? 'Keep the branch' : `Land on ${cfg.project.default_branch}`, done: end?.outcome === 'landed' || (st.land === 'none' && end?.outcome === 'ready'), at: end?.at },
    ];
    const active = end ? -1 : finalStart && !steps[4].done ? 4 : steps.findIndex((s) => !s.done);
    const session = tail(join(R, 'session.jsonl'));
    let now = '';
    let said = '';
    let nowAt = '';
    for (let i = session.length - 1; i >= 0 && (!now || !said); i--) {
      const m = session[i];
      if (m.type !== 'assistant') continue;
      for (const c of [...(m.message?.content ?? [])].reverse()) {
        if (!now && c.type === 'tool_use') {
          now = describe(c);
          nowAt = m.timestamp ?? '';
        }
        if (!said && c.type === 'text' && c.text.trim()) said = c.text.trim().slice(0, 400);
      }
    }
    if (end) {
      now = end.outcome === 'landed' ? `Landed: ${end.landed ?? ''}` : `Stopped: ${end.outcome}`;
      nowAt = end.at;
    } else if (finalStart) {
      now = 'The launcher is re-running every check itself before it lands the task';
      nowAt = finalStart.at;
      said = '';
    }
    const helpers = log
      .filter((e: any) => e.event === 'subagent')
      .slice(-8)
      .map((e: any) => ({ at: e.at, desc: e.desc }));
    const docs = [
      ...DOCS.filter((d) => existsSync(join(R, d.file))),
      ...readdirSync(R)
        .filter((f) => /^research[\w-]*\.md$/.test(f))
        .map((f) => ({ file: f, label: 'Research: ' + f.replace(/^research-?|\.md$/g, '').replace(/-/g, ' ') })),
    ];
    return { dir: R, start, docs, steps, active, gates, rounds, verdict, findings, decisions, commits, now, said, nowAt, helpers, ended: end, sessionUpdated: mtime(join(R, 'session.jsonl')) };
  }

  /** Whether the build is really moving, not only whether the queue process exists. */
  function health(runningIds: string[], qlog: any[], ps: Proc[], taskStates: { id: string; status: string }[] = []) {
    const checks: Check[] = [];
    const pid = Number(existsSync(join(state, 'queue.pid')) ? readFileSync(join(state, 'queue.pid'), 'utf8') : 0) || undefined;
    const queue = pid && aliveAs(pid, QUEUE_NEEDLE) ? ps.find((p) => p.pid === pid) : undefined;
    const launch = readJson(join(state, 'queue.launch.json')) ?? {};
    const lanes = Number(launch.argv?.[launch.argv.indexOf('--lanes') + 1]) || Number(launch.env?.TASHFIN_LANES) || cfg.lanes.max;
    const beat = Date.now() - (mtimeMs(join(state, 'queue.heartbeat')) || -Infinity);
    // The queue ended on its own (nothing left it could start) and has not been started since.
    const lastQueue = [...qlog].reverse().find((e: any) => ['queue.end', 'queue.stop', 'task.start'].includes(e.event));
    const ended = !queue && !runningIds.length && lastQueue?.event === 'queue.end';
    const open = taskStates.filter((t) => t.status !== 'landed' && t.status !== 'deferred');
    const finished = ended ? { left: open } : undefined;
    checks.push(
      finished
        ? { level: finished.left.length ? 'wait' : 'ok', label: 'Queue process', detail: finished.left.length ? `finished: nothing more it can start (${finished.left.map((t) => `${t.id} ${t.status}`).slice(0, 8).join(', ')})` : 'finished: every task landed' }
        : !queue
        ? { level: 'bad', label: 'Queue process', detail: pid ? "not running, but queue.pid is still there (it crashed or was killed): the dashboard's watchdog restarts it within a few minutes" : 'not running: nothing new will start' }
        : beat > STALE_MS
          ? { level: 'bad', label: 'Queue loop stalled', detail: `the process is alive but its loop has not turned ${Number.isFinite(beat) ? `for ${Math.round(beat / 60_000)} min` : 'since it started'}: the dashboard's watchdog restarts it within a few minutes` }
          : { level: 'ok', label: 'Queue process', detail: `running for ${Math.round(queue.min / 60)} h, ${lanes} lane${lanes > 1 ? 's' : ''}, loop turned ${Math.round(beat / 1000)} s ago` },
    );
    if (cfg.services.compose)
      checks.push(
        !docker || Date.now() - docker.at > 3 * 60_000
          ? { level: 'wait', label: 'Docker', detail: 'not checked yet' }
          : docker.ok
            ? { level: 'ok', label: 'Docker', detail: 'answering' }
            : { level: 'bad', label: 'Docker', detail: 'not answering in 20 s: the stack and end-to-end checks need it' },
      );
    const free = freeGb();
    const minFree = cfg.lanes.disk.min_free_gb;
    checks.push({ level: free < minFree + 4 ? 'wait' : 'ok', label: 'Disk', detail: `${free.toFixed(1)} GB free; new tasks start at ${minFree} GB${free < minFree ? ' — new starts are paused' : ''}` });
    const swapGb = swapUsedGb();
    if (swapGb !== undefined) {
      checks.push({ level: swapGb > 16 ? 'wait' : 'ok', label: 'Memory', detail: `${swapGb.toFixed(1)} GB swap in use${swapGb > 16 ? ': tests may time out' : ''}` });
    }
    const allow = existsSync(join(state, 'allow')) ? readFileSync(join(state, 'allow'), 'utf8').split(/\s+/).filter(Boolean) : undefined;
    const paused = existsSync(join(state, 'queue.pause')) ? readFileSync(join(state, 'queue.pause'), 'utf8').split(/\s+/).filter(Boolean) : undefined;
    if (paused) checks.push({ level: 'wait', label: 'Paused', detail: paused.length ? `only ${paused.join(', ')} may start (tashfin queue --resume)` : 'nothing new starts (tashfin queue --resume)' });
    if (allow) checks.push({ level: 'ok', label: 'Allow-list', detail: allow.length ? `only ${allow.join(', ')} may start (tashfin plan milestone clear lifts it)` : 'nothing may start' });
    const lastStart = qlog.map((e: any) => e.event).lastIndexOf('task.start');
    const waits = qlog.slice(lastStart + 1).filter((e: any) => ['wait.disk', 'task.crashed', 'lanes.adaptive'].includes(e.event));
    const lastWait = waits[waits.length - 1];
    if (queue && lastWait && runningIds.length < lanes) {
      const label =
        lastWait.event === 'lanes.adaptive'
          ? `holding at ${lastWait.lanes} of ${lastWait.max} lanes for disk (${lastWait.freeGb} GB free, one more lane needs ${lastWait.needGb})`
          : lastWait.event === 'wait.disk'
            ? `waiting for disk (${lastWait.freeGb} GB free, needs ${lastWait.needGb})`
            : `paused 10 min after ${lastWait.task}'s launcher crashed`;
      checks.push({ level: 'wait', label: 'New starts', detail: `${label}, since ${new Date(lastWait.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` });
    }
    const e2eHolder = Number(readJson(join(machineDir(), 'locks', 'e2e.lock', 'pid')) ?? 0);
    const tasks: Record<string, Check> = {};
    for (const id of runningIds) {
      const R = latestRun(id);
      const st = R ? readJson(join(R, 'state.json')) : undefined;
      const mine = ps.filter((p) => !isAgent(p.cmd) && (p.cmd.includes(join(state, 'worktrees', id) + '/') || p.cmd.includes(`--task ${id}`)));
      const launcher = st?.pid && aliveAs(st.pid, RUN_NEEDLE);
      const log = R ? lines(join(R, 'log.jsonl')) : [];
      const last = log[log.length - 1];
      const files = R ? ['session.jsonl', 'log.jsonl', ...readdirSync(R).filter((f) => f.startsWith('gate-') || f.startsWith('final-gate'))].map((f) => join(R, f)).filter(existsSync) : [];
      const quietMin = files.length ? Math.round((Date.now() - Math.max(...files.map((f) => statSync(f).mtimeMs))) / 60_000) : 0;
      const gate = mine.find((p) => /\bcli\.ts gate\b/.test(p.cmd));
      if (!launcher) tasks[id] = { level: 'bad', label: 'Launcher gone', detail: 'its `tashfin run` is not running; the queue retries it after a 10-minute pause' };
      else if (last?.event === 'usage.wait' && Date.parse(last.at) + last.minutes * 60_000 > Date.now())
        tasks[id] = { level: 'wait', label: 'Waiting for the usage limit', detail: `resumes about ${new Date(Date.parse(last.at) + last.minutes * 60_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` };
      else if (gate && e2eHolder && e2eHolder !== gate.pid && ps.some((p) => p.pid === e2eHolder)) tasks[id] = { level: 'ok', label: 'Running checks', detail: `${gate.min} min so far; another lane holds the end-to-end lock, so this lane's turn comes after it` };
      else if (gate) tasks[id] = { level: 'ok', label: 'Running checks', detail: `${gate.min} min so far` };
      else if (quietMin >= 45) tasks[id] = { level: 'bad', label: 'No activity — may be stuck', detail: `nothing written for ${quietMin} min and no checks running` };
      else tasks[id] = { level: 'ok', label: 'Working', detail: `last activity ${quietMin} min ago` };
    }
    const all = [...checks, ...Object.values(tasks)];
    const busy = Object.values(tasks).filter((c) => c.level === 'ok').length;
    const bad = all.find((c) => c.level === 'bad');
    const level = bad ? 'bad' : busy ? 'ok' : 'wait';
    const warnings = checks.filter((c) => c.level === 'wait').length;
    const badTask = Object.entries(tasks).find(([, c]) => c === bad)?.[0];
    const landed = taskStates.filter((t) => t.status === 'landed').length;
    if (finished) {
      const headline = finished.left.length ? `Finished · ${landed} of ${taskStates.length} landed, ${finished.left.length} need${finished.left.length === 1 ? 's' : ''} you` : `Completed · all ${landed} tasks landed`;
      return { level: finished.left.length ? ('wait' as const) : ('ok' as const), headline, checks, tasks, alive: false, completed: !finished.left.length, needsYou: finished.left.map((t) => t.id) };
    }
    const headline = !queue
      ? 'Queue stopped'
      : bad
        ? `${bad.label}${badTask ? ` (${badTask})` : ''}`
        : busy
          ? `Working${warnings ? ` · ${warnings} warning${warnings > 1 ? 's' : ''}` : ''}`
          : runningIds.length
            ? Object.values(tasks)[0].label
            : paused
              ? 'Paused'
              : (checks.find((c) => c.label === 'New starts')?.detail ?? 'Between tasks');
    return { level, headline, checks, tasks, alive: !!queue, completed: false, needsYou: [] as string[] };
  }

  /** analyze() reads the whole session log, so results are kept until the run's files change (at most every 20 s while live). */
  const memo = new Map<string, { key: string; at: number; value: ReturnType<typeof analyze> }>();
  function insights(R: string) {
    const key = ['log.jsonl', 'session.jsonl', 'final.json'].map((f) => mtimeMs(join(R, f)) || 0).join(':');
    const hit = memo.get(R);
    if (hit && (hit.key === key || Date.now() - hit.at < 20_000)) return hit.value;
    const value = analyze(R);
    memo.set(R, { key, at: Date.now(), value });
    return value;
  }

  function snapshot() {
    let plan: Plan = { milestones: [], tasks: [] };
    let planError = '';
    try {
      plan = loadPlan(cfg);
    } catch (e) {
      planError = (e as Error).message;
    }
    const ledger = readLedger(state);
    const onBase = landedOnBase(cfg);
    const held = new Set(plan.milestones.filter((m) => m.held).map((m) => m.id));
    const status = (id: string) => {
      if (onBase.has(id)) return 'landed';
      const t = plan.tasks.find((x) => x.id === id);
      // Deferred tasks and held milestones are not the queue's to build: they never keep a build from "completed".
      if (!ledger[id] && (t?.deferred || (t?.milestone && held.has(t.milestone)))) return 'deferred';
      return ledger[id]?.status ?? 'waiting';
    };
    const msName = (id?: string) => {
      const m = plan.milestones.find((x) => x.id === id);
      return m ? `${m.id} · ${m.title}` : (id ?? 'No milestone');
    };
    const tasks = plan.tasks.map((t) => ({ id: t.id, title: t.title, ms: msName(t.milestone), status: status(t.id), minutes: num(ledger[t.id]?.minutes, undefined), landed: ledger[t.id]?.landed, reason: ledger[t.id]?.reason?.slice(0, 300) }));
    const runningAll = tasks.filter((t) => t.status === 'running');
    const qlog = lines(join(state, 'queue.log'));
    const h = health(
      runningAll.map((t) => t.id),
      qlog,
      processes(),
      tasks,
    );
    const landedMinutes = Object.values(ledger)
      .map((e) => (e.status === 'landed' ? num(e.minutes) : 0))
      .filter((m) => m > 0);
    return {
      now: new Date().toISOString(),
      project: cfg.project.name,
      land: cfg.land.mode === 'pr' ? 'pull requests' : cfg.land.mode === 'main' ? (hasRemote(cfg.root) ? `pushes to origin/${cfg.project.default_branch}` : `local ${cfg.project.default_branch}`) : 'branches kept',
      taskError: planError,
      alive: h.alive,
      completed: h.completed,
      health: h,
      done: tasks.filter((t) => t.status === 'landed').length,
      total: tasks.length,
      avgMinutes: landedMinutes.length ? Math.round(landedMinutes.reduce((a, b) => a + b, 0) / landedMinutes.length) : undefined,
      runs: runningAll.map((r) => {
        const R = latestRun(r.id);
        const a = R ? insights(R) : undefined;
        return { ...r, health: h.tasks[r.id], run: currentRun(r.id), timing: a ? { steps: a.steps, longest: a.longest, totalMin: a.totalMin, slowest: a.ops.slice(0, 3) } : undefined };
      }),
      recent: qlog
        .filter((e: any) => ['task.end', 'task.start', 'task.crashed', 'task.adopted', 'queue.end', 'queue.stop', 'wait.disk', 'lanes.adaptive', 'queue.watchdog.restart'].includes(e.event))
        .slice(-12)
        .reverse()
        .map((e: any) => ({ ...e, minutes: num(e.minutes), lanes: num(e.lanes), lane: num(e.lane), max: num(e.max), freeGb: num(e.freeGb), needGb: num(e.needGb) })),
      tasks,
    };
  }

  const H = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const clock = (t: number) => (Number.isFinite(t) ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
  const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${H(title)}</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>${CSS}</style></head><body>
  <header><h1>${H(title)}</h1><a href="/">← Live view</a><a href="/reports">All task reports</a></header><div class="wrap">${body}</div></body></html>`;

  function stepTable(a: ReturnType<typeof analyze>) {
    const max = Math.max(...a.steps.map((s) => s.minutes), 1);
    return `<table class="t"><tr><th>Step</th><th style="width:90px">Minutes</th><th style="width:70px">Share</th><th></th></tr>${a.steps.map((s) => `<tr class="${ s.label === a.longest ? 'hot' : ''}"><td>${H(s.label)}${s.label === a.longest ? ' · longest' : ''}</td><td>${s.minutes}</td><td>${Math.round(100 * s.minutes / Math.max(a.totalMin, 1))}%</td><td><div class="hbar" style="width:${Math.round(100 * s.minutes / max)}%"></div></td></tr>`).join('') }</table>`;
  }

  function reportPage(id: string) {
    const R = latestRun(id);
    if (! R) return page(`${id} · report`, '<div class="card">No run yet.</div>');
    const a = insights(R);
    const all = existsSync(runsDir) ? readdirSync(runsDir).filter((d) => d.startsWith(id + '_')).sort() : [];
    const v = a.review;
    const f = a.final;
    let b = `<div class="card"><h2>${H(id)} · ${a.done ? H(a.outcome) : 'in progress'}</h2>
  <div class="kpi"><div>Total<b>${a.totalMin} min</b></div><div>Longest step<b style="font-size:15px">${H(a.longest)}</b></div><div>Check runs<b>${a.gates.length}${f ? ' + final' : ''}</b></div><div>Review rounds<b>${v.rounds}</b></div><div>Helpers used<b>${a.helpers}</b></div></div>
  ${all.length > 1 ? `<div class="mute">Attempt ${ all.length} of this task; earlier attempts: ${all.slice(0, -1).map(H).join(', ')}</div>` : '' }</div>`;
    b += `<div class="card"><h2>Time per step</h2>${stepTable(a)}<p class="mute">Wall-clock time from start to finish. Where steps overlap (checks run while the agent waits), the check counts.</p></div>`;
    b += `<div class="card"><h2>Slowest single operations</h2><table class="t"><tr><th>What</th><th>Kind</th><th>Minutes</th></tr>${a.ops.map((o) => `<tr><td>${ H(o.what)}</td><td>${H(o.kind)}</td><td>${o.minutes}</td></tr>`).join('') }</table>
  <h3>Where the agent's own commands went</h3><table class="t"><tr><th>Kind of work</th><th>Calls</th><th>Minutes</th></tr>${a.categories.map((c) => `<tr><td>${ H(c.cat)}</td><td>${c.count}</td><td>${c.minutes}</td></tr>`).join('') }</table></div>`;
    b += `<div class="card"><h2>Check runs</h2><table class="t"><tr><th>Run</th><th>Kind</th><th>Finished</th><th>Result</th><th>Minutes</th><th>Slowest check</th></tr>${a.gates.map((g) => `<tr><td>${ H(g.label)}</td><td>${g.full ? 'full' : 'quick (--fast)'}</td><td>${clock(g.to)}</td><td>${g.green ? '<span class="g-ok">all green</span>' : ! g.full && ! g.failed.length ? '<span class="g-ok">no failures</span>' : `<span class="g-bad">red</span> ${ H(g.failed.join('; '))}` }</td><td>${Math.round(g.seconds / 6) / 10}</td><td>${H(g.slowest)}</td></tr>`).join('') }</table></div>`;
    const gmax = Math.max(...a.gateTimes.map((g) => g.avgSeconds), 1);
    b += `<div class="card"><h2>Time per gate</h2>${a.gateTimes.length ? `<table class="t"><tr><th>Gate</th><th>Runs</th><th>Avg s</th><th>Max s</th><th>Total s</th><th>Red</th><th>Lock wait s</th><th></th></tr>${ a.gateTimes.map((g) => `<tr><td>${ H(g.name)}</td><td>${g.runs}</td><td>${g.avgSeconds}</td><td>${g.maxSeconds}</td><td>${g.totalSeconds}</td><td>${g.failed ? `<span class="g-bad">${ g.failed}</span>` : 0 }</td><td>${g.waitedSeconds}</td><td style="width:30%"><div class="hbar" style="width:${Math.round(100 * g.avgSeconds / gmax)}%"></div></td></tr>`).join('') }</table><p class="mute">Every check run of this task, the agent's quick and full runs and the launcher's final one. Gates of one stage run in parallel, so a check run takes about its slowest gate per stage, not the sum.</p>` : '<div class="mute">No gate has run yet.</div>' }</div>`;
    b += `<div class="card"><h2>Is the independent review working?</h2>
  <div class="kpi"><div>Problems found<b>${v.raised}</b></div><div>Important / critical<b>${(v.bySeverity.important ?? 0) + (v.bySeverity.critical ?? 0)}</b></div><div>Fixes verified by a reviewer<b>${v.fixedVerified}</b></div><div>Left open (suggestions)<b>${v.leftOpen}</b></div><div>Final verdict<b>${v.approved ? '<span class="g-ok">approved</span>' : a.done ? '<span class="g-bad">not approved</span>' : '…'}</b></div></div>
  ${a.rounds.map((r) => `<h3>Round ${ r.round} · ${r.reviewers} reviewer(s) · ${clock(r.to)} · <span class="${r.ready ? 'g-ok' : 'g-bad'}">${H(r.verdict)}</span></h3>
  ${r.findings.length ? `<table class="t">${ r.findings.map((x) => `<tr><td style="width:44px">${ H(x.id)}</td><td style="width:90px" class="sev-${H(x.severity)}">${H(x.severity)}</td><td>${H(x.title)}</td></tr>`).join('') }</table>` : '<div class="mute">No new problems in this round.</div>' }
  ${r.prior.length ? `<div class="mute" style="margin-top:6px">Earlier findings re-checked: ${ r.prior.map((p) => `${ H(p.id)} <b>${H(p.status.split(' ').slice(0, 2).join(' '))}</b>`).join(' · ') }</div>` : '' }
  <div><a href="#" onclick="return false" class="mute">${H(r.file)}</a></div>`).join('') || '<div class="mute">No review yet.</div>' }</div>`;
    b += `<div class="card"><h2>Did the final check really check what landed?</h2>${ f ? `
  <div class="kpi"><div>Result<b>${f.green ? '<span class="g-ok">passed</span>' : '<span class="g-bad">failed</span>'}</b></div><div>Full run (every gate, e2e included)<b>${f.full ? 'yes' : 'no'}</b></div><div>Same commit as landed<b>${f.matchesLanded ? '<span class="g-ok">yes</span>' : a.done ? '<span class="g-bad">no</span>' : '…'}</b></div><div>Took<b>${Math.round(f.seconds / 6) / 10} min</b></div><div>Attempts<b>${f.attempts}</b></div></div>
  <p class="mute">Checked commit <code>${H(String(f.sha ?? '').slice(0, 7))}</code>${f.landedHead ? `; the task's final commit was <code>${ H(String(f.landedHead).slice(0, 7))}</code>` : '' }. The launcher runs these itself and does not take the agent's word.</p>
  <table class="t"><tr><th>Check</th><th>Result</th><th>Seconds</th><th>Note</th></tr>${f.checks.map((c: any) => `<tr><td>${ H(c.name)}</td><td>${c.status === 'skip' ? '<span class="mute">skipped</span>' : c.ok ? '<span class="g-ok">pass</span>' : '<span class="g-bad">fail</span>'}</td><td>${c.seconds}</td><td class="mute">${H(c.reason)}</td></tr>`).join('') }</table>` : '<div class="mute">Not run yet.</div>' }</div>`;
    return page(`${id} · report`, b);
  }

  function reportsPage() {
    const runs = existsSync(runsDir) ? readdirSync(runsDir).sort() : [];
    const rows = runs.map((d) => {
      const id = d.replace(/_.*/, '');
      try { return { id, d, a: insights(join(runsDir, d)) }; } catch { return undefined; }
    }).filter(Boolean) as { id: string; d: string; a: ReturnType<typeof analyze> }[];
    const done = rows.filter((r) => r.a.done);
    const avg = (k: string) => {
      const xs = done.map((r) => r.a.steps.find((s) => s.label === k)?.minutes ?? 0);
      return xs.length ? Math.round(xs.reduce((x, y) => x + y, 0) / xs.length * 10) / 10 : 0;
    };
    const LABELS = ['Reading the task and planning', 'Building code and tests', 'Running all checks', 'Independent review', 'Fixing what the review found', 'Final check by the launcher', 'Landing', 'Launcher (between steps)'];
    const avgMax = Math.max(...LABELS.map(avg), 1);
    let b = `<div class="card"><h2>Across ${done.length} finished runs: average minutes per step</h2><table class="t">${LABELS.map((l) => `<tr><td>${ H(l)}</td><td style="width:90px">${avg(l)}</td><td><div class="hbar" style="width:${Math.round(100 * avg(l) / avgMax)}%"></div></td></tr>`).join('') }</table></div>`;
    const gt = new Map<string, number[]>();
    for (const r of done) for (const g of r.a.gateTimes) gt.set(g.name, [...(gt.get(g.name) ?? []), g.avgSeconds]);
    const gavg = [...gt.entries()].map(([name, xs]) => ({ name, runs: xs.length, avg: Math.round(xs.reduce((x, y) => x + y, 0) / xs.length) })).sort((x, y) => y.avg - x.avg);
    const gtop = Math.max(...gavg.map((g) => g.avg), 1);
    b += `<div class="card"><h2>Average seconds per gate</h2>${gavg.length ? `<table class="t">${ gavg.map((g) => `<tr><td>${ H(g.name)}</td><td style="width:90px">${g.avg} s</td><td style="width:90px" class="mute">${g.runs} run(s)</td><td><div class="hbar" style="width:${Math.round(100 * g.avg / gtop)}%"></div></td></tr>`).join('') }</table>` : '<div class="mute">No finished run yet.</div>' }</div>`;
    b += `<div class="card"><h2>Every run</h2><table class="t"><tr><th>Task</th><th>Outcome</th><th>Total</th><th>Longest step</th><th>Checks</th><th>Review</th><th>Problems found</th><th>Fixes verified</th><th>Final check</th></tr>${rows.reverse().map(({ id, a}) => {
      const c = a.steps.find((s) => s.label === 'Running all checks')?.minutes ?? 0;
      return `<tr><td><a href="/report?task=${encodeURIComponent(id)}">${H(id)}</a></td><td>${a.done ? H(a.outcome) : '<b>running</b>'}</td><td>${a.totalMin} min</td><td>${H(a.longest)}</td><td>${c} min · ${a.gates.length} runs</td><td>${a.review.rounds} round(s)${a.review.approved ? ' · <span class="g-ok">approved</span>' : ''}</td><td>${a.review.raised} (${a.review.bySeverity.important ?? 0} important)</td><td>${a.review.fixedVerified}</td><td>${a.final ? (a.final.green && a.final.matchesLanded ? '<span class="g-ok">passed on the landed commit</span>' : a.final.green ? 'passed' : '<span class="g-bad">failed</span>') : '–'}</td></tr>`;
    }).join('') }</table><p class="mute">Earlier attempts link to the task's latest run.</p></div>`;
    return page('Tashfin · task reports', b);
  }

  function fetch(req: Request): Response {
    const url = new URL(req.url);
    // Only this machine's names: a page on another site that rebinds its DNS name to 127.0.0.1 is refused.
    const host = (req.headers.get('host') ?? url.host).replace(/:\d+$/, '').toLowerCase();
    if (!LOCAL_HOSTS.has(host)) return new Response('Forbidden', { status: 403 });
    const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (url.pathname === '/doc') {
      const R = latestRun(url.searchParams.get('task') ?? '');
      const name = url.searchParams.get('name') ?? '';
      if (!R || !docAllowed(name) || !existsSync(join(R, name))) return new Response('Not found', { status: 404 });
      return new Response(readFileSync(join(R, name), 'utf8'), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    }
    if (url.pathname === '/report') return html(reportPage(url.searchParams.get('task') ?? ''));
    if (url.pathname === '/reports') return html(reportsPage());
    if (url.pathname === '/api') return Response.json(snapshot(), { headers: { 'cache-control': 'no-store' } });
    if (url.pathname === '/') return html(PAGE);
    return new Response('Not found', { status: 404 });
  }

  return { fetch, snapshot, probeDocker };
}

/** Serves the dashboard on 127.0.0.1 and runs the queue's watchdog every minute. */
export function serve(cfg: Config, state: string, o: { port?: number } = {}) {
  setShDefaults({ timeoutMs: 60_000, killSignal: 'SIGKILL' });
  const d = createDashboard(cfg, state);
  if (cfg.services.compose) {
    void d.probeDocker();
    setInterval(() => void d.probeDocker(), 60_000);
  }
  const tick = watchdog(state, (m) => console.log(m));
  setInterval(() => void tick(), TICK_MS);
  const port = o.port ?? Number(process.env.TASHFIN_DASHBOARD_PORT ?? 7777);
  const server = Bun.serve({ hostname: '127.0.0.1', port, fetch: d.fetch });
  console.log(`Tashfin dashboard for ${cfg.project.name}: http://127.0.0.1:${server.port}`);
  return server;
}
