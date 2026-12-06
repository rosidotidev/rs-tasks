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
  --watch        rebuild when the config or a task file changes (the page reloads itself)
  -h, --help     show this help
`;

const listOf = (v, sep) => v.split(sep).map(s => s.trim().toLowerCase()).filter(s => s && s !== 'none');

export function parseConfig(text) {
  const cfg = {
    taskFolder: '.', currentFile: '', taskFiles: [], lastId: '', mode: 'standalone',
    constitution: 'none', columns: ['open', 'in progress', 'review', 'done'],
    extra: ['blocked'], wip: 2, wipCounts: ['in progress', 'review'], jira: null,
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
      case 'jira project': cfg.jira = val && val.toLowerCase() !== 'none' ? val : null; break;
      default: break;
    }
  }
  return cfg;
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
  const jira = (f['jira']?.text || '').trim();
  return {
    id: t.id, date: t.date, title: t.title, file: t.file, status, note,
    desc: f['description']?.text || '',
    done: list('done when', s => s.split(/;\s*/).map(x => x.trim()).filter(Boolean)),
    questions: list('open questions', s => s.split(/(?<=\?)\s+/).filter(Boolean)),
    jira: jira && !/^none$/i.test(jira) ? jira : null,
  };
}

export function parseTasks(text, file = '') {
  const tasks = [];
  let cur = null;
  let field = null;
  for (const raw of text.split(/\r?\n/)) {
    const h = raw.match(/^###\s+\[(task\d+)\]\s*(?:\((\d{4}-\d{2}-\d{2})\))?\s*(.*)$/i);
    if (h) {
      cur = { id: h[1].toLowerCase(), date: h[2] || '', title: h[3].trim(), fields: {}, file };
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

export function buildData(dest) {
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
  return {
    project: path.basename(path.resolve(dest)),
    generated: new Date().toISOString(),
    config, tasks, missing,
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
  const o = { dest: process.cwd(), out: null, open: false, watch: false };
  const need = (i, name) => {
    if (i + 1 >= argv.length) fail(`${name} needs a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--dest': o.dest = path.resolve(need(i++, a)); break;
      case '--out': o.out = path.resolve(need(i++, a)); break;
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
  const data = buildData(o.dest);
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
