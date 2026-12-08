#!/usr/bin/env node
// rs-kanban dashboard: reads .rs-task/config.md and the task files of a project
// and writes one self-contained HTML file. Read-only on the project: the only
// file it writes is the dashboard. Node built-ins only.
//
// Usage: node dashboard.mjs [--dest <project root>] [--out <file>] [--open] [--watch]

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LEGACY = { pending: 'open', completed: 'done' };

const HELP = `rs-kanban dashboard

Usage: node dashboard.mjs [options]

Options:
  --dest <dir>   project root (default: current directory)
  --out <file>   output file (default: <dest>/.rs-task/dashboard.html)
  --open         open the file in the default browser
  --now <time>   build as if it were this local time, 'YYYY-MM-DD HH:MM' (for reproducible output)
  --watch        rebuild when the config or a task file changes (the page reloads itself)
  -h, --help     show this help
`;

const listOf = (v, sep) => v.split(sep).map(s => s.trim().toLowerCase()).filter(s => s && s !== 'none');

export function parseConfig(text) {
  const cfg = {
    taskFolder: '.', currentFile: '', taskFiles: [], lastId: '', mode: 'standalone',
    constitution: 'none', columns: ['open', 'in progress', 'review', 'done'],
    extra: ['blocked'], wip: 2, wipCounts: ['in progress', 'review'],
  };
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+\*\*(.+?)\*\*\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    switch (key) {
      case 'task folder': cfg.taskFolder = val || '.'; break;
      case 'current file': cfg.currentFile = val; break;
      case 'task files': cfg.taskFiles = val.split(',').map(s => s.trim()).filter(Boolean); break;
      case 'last id': cfg.lastId = val; break;
      case 'mode': cfg.mode = val.toLowerCase() === 'kanban' ? 'kanban' : 'standalone'; break;
      case 'constitution': cfg.constitution = val || 'none'; break;
      case 'columns': { const c = listOf(val, /→|->/); if (c.length) cfg.columns = c; break; }
      case 'extra statuses': cfg.extra = listOf(val, ','); break;
      case 'wip limit': { const n = parseInt(val, 10); if (n > 0) cfg.wip = n; break; }
      case 'wip counts': cfg.wipCounts = listOf(val, ','); break;
      default: break;
    }
  }
  return cfg;
}

// Time between creation and done: minutes when both carry a time, whole days otherwise.
export function leadTime(created, closed) {
  const m = x => (x || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/);
  const a = m(created), b = m(closed);
  if (!a || !b) return '';
  const hasTime = a[4] !== undefined && b[4] !== undefined;
  const at = x => Date.UTC(+x[1], +x[2] - 1, +x[3], hasTime ? +x[4] : 0, hasTime ? +x[5] : 0);
  const diff = at(b) - at(a);
  if (diff < 0) return '';
  if (!hasTime) return Math.round(diff / 86400000) + ' d';
  const min = Math.round(diff / 60000);
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60), r = min % 60;
  if (h < 24) return h + ' h' + (r ? ' ' + r + ' min' : '');
  const d = Math.floor(h / 24), hh = h % 24;
  return d + ' d' + (hh ? ' ' + hh + ' h' : '');
}

// "YYYY-MM-DD" or "YYYY-MM-DD HH:MM" (local time, no zone) -> ms, or null when missing or invalid.
// Both stamps of a comparison are read the same way, so the zone cancels out.
export function stampMs(x) {
  const m = (x || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/);
  if (!m) return null;
  const v = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return Number.isFinite(v) ? v : null;
}

const MIN = 60000, DAY = 86400000;

// Local wall-clock time as ms, in the same zone-less scale as the task stamps.
const wallMs = n => Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes());

// Days from the date that starts a Status note ("2026-12-04: reason", with or without a time) to now.
// null when the note has no valid date or the date lies in the future.
export function noteAgeDays(note, now = new Date()) {
  const a = stampMs(note);
  const n = now instanceof Date && !isNaN(now) ? now : new Date();
  const nowMs = wallMs(n);
  return a !== null && a <= nowMs ? (nowMs - a) / DAY : null;
}
const dayKey = ms => new Date(ms).toISOString().slice(0, 10);
const median = a => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

// Metrics for the dashboard, computed from the tasks only. Never throws on odd data:
// anything that cannot be computed is null (the page then shows a placeholder).
export function computeMetrics(tasks, config = {}, now = new Date()) {
  const list = Array.isArray(tasks) ? tasks : [];
  const cols = Array.isArray(config.columns) && config.columns.length ? config.columns : ['open', 'in progress', 'review', 'done'];
  const extras = Array.isArray(config.extra) ? config.extra : [];
  const lastCol = cols[cols.length - 1];
  const waitCol = cols.length >= 3 ? cols[cols.length - 2] : null;
  const wipCols = config.mode === 'kanban' && Array.isArray(config.wipCounts) ? config.wipCounts : [];
  // "now" as local wall-clock time in the same zone-less scale as the task stamps.
  const n = now instanceof Date && !isNaN(now) ? now : new Date();
  const nowMs = wallMs(n);
  const created = t => stampMs((t.date || '') + (t.time ? ' ' + t.time : ''));
  const closedMs = t => (t.status === lastCol ? stampMs(t.closed) : null);

  const doneTasks = list.filter(t => t.status === lastCol);
  const leads = [];
  for (const t of doneTasks) {
    const a = created(t), b = closedMs(t);
    if (a === null || b === null || b < a) continue;
    // minutes when both stamps carry a time, otherwise whole days (like leadTime)
    const minutes = t.time && /\d{2}:\d{2}/.test(t.closed) ? Math.round((b - a) / MIN) : Math.round((b - a) / DAY) * 1440;
    leads.push({ id: t.id, title: t.title, minutes, label: t.lead || '', closedMs: b });
  }

  const throughput = nowMs === null ? null : doneTasks.filter(t => { const b = closedMs(t); return b !== null && b <= nowMs + DAY && b > nowMs - 7 * DAY; }).length;

  const ages = list.filter(t => t.status !== lastCol).map(created).filter(a => a !== null && a <= nowMs).map(a => (nowMs - a) / DAY);

  const waiting = waitCol ? list.filter(t => t.status === waitCol) : [];
  const waits = waiting.map(t => stampMs(t.note)).filter(a => a !== null && a <= nowMs).map(a => (nowMs - a) / DAY);

  const blockedAges = list.filter(t => t.status === 'blocked').map(t => noteAgeDays(t.note, n)).filter(a => a !== null);

  const seen = [...cols, ...extras];
  list.forEach(t => { if (t.status && !seen.includes(t.status)) seen.push(t.status); });
  const statusCounts = seen.map(s => ({ status: s, count: list.filter(t => t.status === s).length }));

  const daily = [];
  for (let i = 13; i >= 0; i--) {
    const k = dayKey(nowMs - i * DAY);
    daily.push({
      day: k,
      created: list.filter(t => t.date === k).length,
      done: doneTasks.filter(t => (t.closed || '').slice(0, 10) === k).length,
    });
  }

  return {
    total: list.length,
    throughput7: throughput,
    medianLeadMinutes: median(leads.map(l => l.minutes)),
    leadCount: leads.length,
    avgAgeDays: ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null,
    openCount: list.filter(t => t.status !== lastCol).length,
    wip: { now: list.filter(t => wipCols.includes(t.status)).length, limit: config.mode === 'kanban' && config.wip > 0 ? config.wip : null },
    waiting: { column: waitCol, count: waiting.length, oldestDays: waits.length ? Math.max(...waits) : null },
    blocked: list.filter(t => t.status === 'blocked').length,
    blockedOldestDays: blockedAges.length ? Math.max(...blockedAges) : null,
    withQuestions: list.filter(t => t.status !== lastCol && (t.questions || []).some(q => !/^answered\b/i.test(q))).length,
    statusCounts,
    daily,
    leads: leads.sort((a, b) => b.closedMs - a.closedMs).slice(0, 10).map(({ closedMs, ...r }) => r),
  };
}

function finishTask(t) {
  const f = t.fields;
  const raw = (f['status']?.text || 'open').trim();
  const sm = raw.match(/^([^(:]+?)\s*(?:[(:](.*))?$/);
  let status = (sm ? sm[1] : raw).trim().toLowerCase();
  const note = sm && sm[2] ? sm[2].replace(/\)\s*$/, '').trim() : '';
  status = LEGACY[status] || status;

  const list = (field, split) => {
    const x = f[field];
    if (!x) return [];
    if (x.items.length) return x.items;
    const txt = x.text.replace(/\.$/, '').trim();
    if (!txt || /^none$/i.test(txt)) return [];
    return split(x.text.trim());
  };
  const closedRaw = (f['done']?.text || '').trim();
  const closed = /^\d{4}-\d{2}-\d{2}/.test(closedRaw) ? closedRaw : '';
  const created = t.date + (t.time ? ' ' + t.time : '');
  return {
    id: t.id, date: t.date, time: t.time, title: t.title, file: t.file, status, note,
    closed, lead: status === 'done' ? leadTime(created, closed) : '',
    desc: f['description']?.text || '',
    done: list('done when', s => s.split(/;\s*/).map(x => x.trim()).filter(Boolean)),
    questions: list('open questions', s => s.split(/(?<=\?)\s+/).filter(Boolean)),
  };
}

export function parseTasks(text, file = '') {
  const tasks = [];
  let cur = null;
  let field = null;
  for (const raw of text.split(/\r?\n/)) {
    const h = raw.match(/^###\s+\[(task\d+)\]\s*(?:\((\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?\))?\s*(.*)$/i);
    if (h) {
      cur = { id: h[1].toLowerCase(), date: h[2] || '', time: h[3] || '', title: h[4].trim(), fields: {}, file };
      tasks.push(cur);
      field = null;
      continue;
    }
    if (!cur) continue;
    if (/^#{1,3}\s/.test(raw)) { cur = null; field = null; continue; }
    const f = raw.match(/^-\s+\*\*(.+?)\*\*\s*:\s*(.*)$/);
    if (f) {
      field = f[1].trim().toLowerCase();
      cur.fields[field] = { text: f[2].trim(), items: [] };
      continue;
    }
    if (!field) continue;
    const b = raw.match(/^\s+[-*]\s+(.*)$/);
    if (b) cur.fields[field].items.push(b[1].trim());
    else if (raw.trim() && /^\s/.test(raw)) cur.fields[field].text += ' ' + raw.trim();
  }
  return tasks.map(finishTask);
}

function readConstitution(dest, ref) {
  if (!ref || /^none$/i.test(ref)) return null;
  const file = path.resolve(dest, ref);
  if (!fs.existsSync(file)) return { path: ref, found: false, rules: 0, changes: 0 };
  let rules = 0, changes = 0, inChanges = false;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const h = line.match(/^##\s+(.*)/);
    if (h) { inChanges = /^changes\b/i.test(h[1].trim()); continue; }
    if (/^\s*-\s+\S/.test(line)) { if (inChanges) changes++; else rules++; }
  }
  return { path: ref, found: true, rules, changes };
}

function safeMetrics(tasks, config, now) {
  try { return computeMetrics(tasks, config, now); } catch { return null; }
}

// Local wall-clock time as 'YYYY-MM-DDTHH:MM:SS' (no zone), so output does not depend on the time zone.
const localIso = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };

export function parseNow(text) {
  const m = (text || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return isNaN(d) ? null : d;
}

export function buildData(dest, { now = new Date() } = {}) {
  const cfgPath = path.join(dest, '.rs-task', 'config.md');
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`.rs-task/config.md not found in ${dest}. Create the task list with rs-tasks first.`);
  }
  const config = parseConfig(fs.readFileSync(cfgPath, 'utf8'));
  const files = config.taskFiles.length ? config.taskFiles : [config.currentFile].filter(Boolean);
  const tasks = [];
  const missing = [];
  for (const f of files) {
    const found = [path.join(dest, config.taskFolder, f), path.join(dest, f)].find(p => fs.existsSync(p));
    if (!found) { missing.push(f); continue; }
    tasks.push(...parseTasks(fs.readFileSync(found, 'utf8'), f));
  }
  tasks.sort((a, b) => parseInt(a.id.slice(4), 10) - parseInt(b.id.slice(4), 10));
  for (const t of tasks) if (t.status === 'blocked') t.blockedDays = noteAgeDays(t.note, now);
  return {
    project: path.basename(path.resolve(dest)),
    generated: localIso(now),
    config, tasks, missing,
    metrics: safeMetrics(tasks, config, now),
    constitution: readConstitution(dest, config.constitution),
  };
}

export function render(data, { refresh = false } = {}) {
  const tpl = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8');
  // Keep the JSON from ending the <script> block: write '<' and the two line
  // separators as backslash-u escapes (valid inside JSON strings and in JS).
  const BACKSLASH = String.fromCharCode(92);
  const unsafe = new RegExp('[' + String.fromCharCode(60, 0x2028, 0x2029) + ']', 'g');
  const json = JSON.stringify(data).replace(unsafe,
    ch => BACKSLASH + 'u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  return tpl
    .replace('/*__DATA__*/null', () => json)
    .replace('<!--__REFRESH__-->', () => (refresh ? '<meta http-equiv="refresh" content="5">' : ''));
}

function parseArgs(argv) {
  const o = { dest: process.cwd(), out: null, open: false, watch: false, now: null };
  const need = (i, name) => {
    if (i + 1 >= argv.length) fail(`${name} needs a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--dest': o.dest = path.resolve(need(i++, a)); break;
      case '--out': o.out = path.resolve(need(i++, a)); break;
      case '--now': o.now = parseNow(need(i++, a)) || fail('--now expects YYYY-MM-DD HH:MM'); break;
      case '--open': o.open = true; break;
      case '--watch': o.watch = true; break;
      case '-h': case '--help': console.log(HELP); process.exit(0); break;
      default: fail(`unknown option: ${a}`);
    }
  }
  if (!o.out) o.out = path.join(o.dest, '.rs-task', 'dashboard.html');
  return o;
}

function fail(msg) {
  console.error(`error: ${msg}\n\n${HELP}`);
  process.exit(1);
}

function openFile(file) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', file]]
    : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

function write(o, refresh) {
  const data = buildData(o.dest, { now: o.now || new Date() });
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  fs.writeFileSync(o.out, render(data, { refresh }), 'utf8');
  const warn = data.missing.length ? ` (task file not found: ${data.missing.join(', ')})` : '';
  console.log(`dashboard: ${o.out} - ${data.tasks.length} task(s)${warn}`);
  return data;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  let data;
  try { data = write(o, o.watch); } catch (e) { fail(e.message); }
  if (o.open) openFile(o.out);
  if (!o.watch) return;

  const dirs = new Set([path.join(o.dest, '.rs-task'), path.join(o.dest, data.config.taskFolder)]);
  let timer = null;
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    fs.watch(d, (_ev, name) => {
      if (name && path.resolve(d, name) === o.out) return;
      clearTimeout(timer);
      timer = setTimeout(() => { try { write(o, true); } catch (e) { console.error(e.message); } }, 300);
    });
  }
  console.log('watching for changes, Ctrl-C to stop');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
