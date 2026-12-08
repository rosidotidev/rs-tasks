import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { parseConfig, parseTasks, leadTime, buildData, render, computeMetrics, parseNow, noteAgeDays } from '../rs-skills/rs-kanban/scripts/dashboard.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEMO = path.join(ROOT, 'fixtures', 'demo');

test('parseConfig reads every field', () => {
  const c = parseConfig(fs.readFileSync(path.join(DEMO, '.rs-task', 'config.md'), 'utf8'));
  assert.equal(c.taskFolder, 'docs');
  assert.deepEqual(c.taskFiles, ['tasks.md']);
  assert.equal(c.mode, 'kanban');
  assert.deepEqual(c.columns, ['open', 'in progress', 'review', 'done']);
  assert.deepEqual(c.extra, ['blocked']);
  assert.equal(c.wip, 2);
  assert.deepEqual(c.wipCounts, ['in progress', 'review']);
});

test('parseConfig falls back to the defaults', () => {
  const c = parseConfig('# rs-task configuration\n');
  assert.equal(c.mode, 'standalone');
  assert.equal(c.wip, 2);
  assert.deepEqual(c.columns, ['open', 'in progress', 'review', 'done']);
});

test('parseTasks: statuses, notes and lists', () => {
  const t = parseTasks(fs.readFileSync(path.join(DEMO, 'docs', 'tasks.md'), 'utf8'), 'tasks.md');
  assert.equal(t.length, 12);
  const by = id => t.find(x => x.id === id);
  assert.equal(by('task012').status, 'in progress');
  assert.equal(by('task012').note, '2026-12-06: started');
  assert.deepEqual(by('task012').done.length, 3);
  assert.equal(by('task016').questions.length, 2);
  assert.equal(by('task015').questions.length, 0);
  assert.equal(by('task009').status, 'blocked');
  assert.equal(by('task009').title, 'Catering quote');
});

test('parseTasks maps the legacy statuses and ignores the [example] entry', () => {
  const md = [
    '### [task001] (2026-01-01) Old one', '', '- **Status**: pending', '',
    '### [task002] (2026-01-02) Older', '', '- **Status**: completed (2026-01-03)', '',
    '### [example] Format', '', '- **Status**: open',
  ].join('\n');
  const t = parseTasks(md);
  assert.deepEqual(t.map(x => [x.id, x.status]), [['task001', 'open'], ['task002', 'done']]);
});

test('parseTasks handles CRLF files and wrapped field text', () => {
  const md = '### [task001] (2026-01-01) T\r\n\r\n- **Status**: open\r\n- **Description**: first line\r\n  second line\r\n- **Note**: none.\r\n';
  const [t] = parseTasks(md);
  assert.equal(t.desc, 'first line second line');
});

test('unknown task fields and config sections are ignored without side effects', () => {
  const md = [
    '### [task001] (2026-01-01) With extras', '',
    '- **Status**: review (2026-01-02: ready)',
    '- **Description**: the real description',
    '- **Done when**: first; second',
    '- **Ticket**: ABC-1',
    '- **Owner**: someone', '',
    '### [task002] (2026-01-02) Next', '', '- **Status**: open', '',
  ].join('\n');
  const [a, b] = parseTasks(md);
  assert.equal(a.status, 'review');
  assert.equal(a.note, '2026-01-02: ready');
  assert.equal(a.desc, 'the real description');
  assert.deepEqual(a.done, ['first', 'second']);
  assert.equal(b.status, 'open');

  const base = parseConfig('# rs-task configuration\n\n- **Mode**: kanban\n- **WIP limit**: 3\n');
  const extra = parseConfig('# rs-task configuration\n\n- **Mode**: kanban\n- **WIP limit**: 3\n\n## Tracker\n- **Tracker project**: ABC\n');
  assert.deepEqual(extra, base);
});

test('buildData reads tasks and the constitution', () => {
  const d = buildData(DEMO);
  assert.equal(d.project, 'demo');
  assert.equal(d.tasks.length, 12);
  assert.deepEqual(d.tasks.map(t => t.id).slice(0, 2), ['task006', 'task007']);
  assert.equal(d.constitution.found, true);
  assert.equal(d.constitution.rules, 3);
  assert.equal(d.constitution.changes, 1);
  assert.deepEqual(d.missing, []);
});

test('buildData: missing config is a clear error, missing task file is reported', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-dash-'));
  assert.throws(() => buildData(tmp), /config\.md not found/);
  fs.mkdirSync(path.join(tmp, '.rs-task'));
  fs.writeFileSync(path.join(tmp, '.rs-task', 'config.md'), '- **Task files**: nope.md\n- **Constitution**: none\n');
  const d = buildData(tmp);
  assert.deepEqual(d.missing, ['nope.md']);
  assert.equal(d.constitution, null);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('render embeds the data and cannot be broken by task text', () => {
  const data = buildData(DEMO);
  data.tasks[0].title = '</script><script>alert(1)</script> & "quotes"';
  const html = render(data);
  assert.ok(!html.includes('</script><script>alert(1)'));
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(!html.includes('/*__DATA__*/'));
  assert.ok(!html.includes('__REFRESH__'));
  assert.ok(!render(data).includes('http-equiv="refresh"'));
  assert.ok(render(data, { refresh: true }).includes('http-equiv="refresh"'));
});

test('headings with and without time, Done field and lead time', () => {
  const md = [
    '### [task001] (2026-12-08 09:15) New format', '', '- **Status**: done (2026-12-08 09:47: ok)', '- **Done**: 2026-12-08 09:47', '',
    '### [task002] (2026-12-01) Old format', '', '- **Status**: done (2026-12-03: ok)', '- **Done**: 2026-12-03', '',
    '### [task003] (2026-12-08 10:00) Open one', '', '- **Status**: open', '- **Done**: none', '',
    '### [task004] (2026-12-01) Legacy done without field', '', '- **Status**: done (2026-12-02)', '',
  ].join('\n');
  const [a, b, c, d] = parseTasks(md);
  assert.deepEqual([a.date, a.time, a.closed, a.lead], ['2026-12-08', '09:15', '2026-12-08 09:47', '32 min']);
  assert.deepEqual([b.date, b.time, b.lead], ['2026-12-01', '', '2 d']);
  assert.deepEqual([c.closed, c.lead], ['', '']);
  assert.equal(d.lead, '');
  assert.equal(parseTasks(fs.readFileSync(path.join(DEMO, 'docs', 'tasks.md'), 'utf8')).find(x => x.id === 'task006').lead, '1 d 7 h');
});

test('leadTime formats minutes, hours and days; mixed formats use days', () => {
  assert.equal(leadTime('2026-12-08 09:00', '2026-12-08 11:05'), '2 h 5 min');
  assert.equal(leadTime('2026-12-08 09:00', '2026-12-08 11:00'), '2 h');
  assert.equal(leadTime('2026-12-08', '2026-12-08 11:00'), '0 d');
  assert.equal(leadTime('2026-12-09 09:00', '2026-12-08 09:00'), '');
});

// ---- metrics and report section (task011)

const NOW = new Date(2026, 11, 8, 12, 0); // 2026-12-08 12:00 local
const mk = (over) => ({ id: 'task001', date: '2026-12-01', time: '', title: 'T', status: 'open', note: '', closed: '', lead: '', questions: [], ...over });
const CFG = { mode: 'kanban', columns: ['open', 'in progress', 'review', 'done'], extra: ['blocked'], wip: 2, wipCounts: ['in progress', 'review'] };

test('computeMetrics: empty list gives nulls and zeros, never NaN', () => {
  const m = computeMetrics([], CFG, NOW);
  assert.equal(m.total, 0);
  assert.equal(m.throughput7, 0);
  assert.equal(m.medianLeadMinutes, null);
  assert.equal(m.avgAgeDays, null);
  assert.equal(m.waiting.oldestDays, null);
  assert.equal(m.daily.length, 14);
  assert.deepEqual(m.leads, []);
  assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(m)));
});

test('computeMetrics: throughput, median lead time, age, waiting and WIP', () => {
  const tasks = [
    mk({ id: 'task001', date: '2026-12-08', time: '09:00', status: 'done', closed: '2026-12-08 11:00', lead: '2 h' }),
    mk({ id: 'task002', date: '2026-12-08', time: '09:00', status: 'done', closed: '2026-12-08 13:00', lead: '4 h' }),
    mk({ id: 'task003', date: '2026-11-01', status: 'done', closed: '2026-11-03', lead: '2 d' }),
    mk({ id: 'task004', date: '2026-12-06', status: 'review', note: '2026-12-07 12:00: ready' }),
    mk({ id: 'task005', date: '2026-12-04', status: 'in progress' }),
    mk({ id: 'task006', date: '2026-12-08', status: 'blocked' }),
    mk({ id: 'task007', date: '', status: 'open', questions: ['Q one?', 'Answered: Q two?'] }),
  ];
  const m = computeMetrics(tasks, CFG, NOW);
  assert.equal(m.throughput7, 2); // task003 closed too long ago
  assert.equal(m.leadCount, 3);
  assert.equal(m.medianLeadMinutes, 240); // 120, 240, 2880
  assert.equal(m.wip.now, 2);
  assert.equal(m.wip.limit, 2);
  assert.equal(m.waiting.column, 'review');
  assert.equal(m.waiting.count, 1);
  assert.equal(m.waiting.oldestDays, 1);
  assert.equal(m.blocked, 1);
  assert.equal(m.withQuestions, 1);
  assert.equal(m.openCount, 4);
  assert.ok(Math.abs(m.avgAgeDays - (2.5 + 4.5 + 0.5) / 3) < 1e-9); // task007 has no date: skipped
  assert.equal(m.leads[0].id, 'task002'); // newest first
  const today = m.daily.at(-1);
  assert.deepEqual([today.day, today.created, today.done], ['2026-12-08', 3, 2]);
});

test('computeMetrics: missing data, done before creation, unknown status and no kanban mode', () => {
  const tasks = [
    mk({ id: 'task001', date: '', status: 'done', closed: '' }),
    mk({ id: 'task002', date: '2026-12-05', status: 'done', closed: '2026-12-01' }),
    mk({ id: 'task003', date: 'garbage', status: 'weird' }),
  ];
  const m = computeMetrics(tasks, { ...CFG, mode: 'standalone' }, NOW);
  assert.equal(m.leadCount, 0);
  assert.equal(m.throughput7, 0);
  assert.equal(m.wip.limit, null);
  assert.ok(m.statusCounts.some(s => s.status === 'weird' && s.count === 1));
  assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(m)));
  assert.doesNotThrow(() => computeMetrics(undefined, undefined, 'bad'));
});

// Run the page script with a stub DOM and return the markup it builds.
// 'app' holds the header, KPIs and side panels; 'board' and 'lane' hold the cards.
function runHtml(html, id = 'app') {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const el = () => new Proxy({ value: '', checked: false, style: {}, innerHTML: '', addEventListener() {} }, {});
  const els = {};
  const document = { getElementById: id => (els[id] ||= el()) };
  vm.runInNewContext(script, { document, isNaN, Date, String, Math, Array, Number, console });
  return els[id].innerHTML;
}

const runPage = data => runHtml(render(data));

test('the page renders the 6 tiles and 3 charts for the demo project', () => {
  const out = runPage(buildData(DEMO));
  assert.equal((out.match(/class="tile[ "]/g) || []).length, 6);
  assert.equal((out.match(/class="chart"/g) || []).length, 3);
  assert.ok(!/NaN|undefined|Invalid Date/.test(out));
});

test('the page shows placeholders instead of NaN/undefined for incomplete data', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-dash-'));
  fs.mkdirSync(path.join(tmp, '.rs-task'));
  fs.writeFileSync(path.join(tmp, '.rs-task', 'config.md'), '- **Task files**: t.md\n- **Mode**: kanban\n');
  fs.writeFileSync(path.join(tmp, 't.md'), [
    '### [task001] Without date', '', '- **Status**: done', '',
    '### [task002] (2026-12-01) Done without Done field', '', '- **Status**: done (2026-12-02)', '',
    '### [task003] (2026-12-09 10:00) Done before creation', '', '- **Status**: done', '- **Done**: 2026-12-01 10:00', '',
  ].join('\n'));
  const out = runPage(buildData(tmp));
  assert.ok(out.includes('n/a'));
  assert.ok(out.includes('no done task with a Done date yet'));
  assert.ok(!/NaN|undefined|Invalid Date/.test(out));
  // empty list and a page with no metrics at all
  fs.writeFileSync(path.join(tmp, 't.md'), '# Tasks\n');
  assert.ok(runPage(buildData(tmp)).includes('no tasks yet'));
  const bare = buildData(tmp);
  bare.metrics = null;
  assert.ok(runPage(bare).includes('metrics unavailable'));
  // one broken block must not take the others down
  const broken = buildData(DEMO);
  broken.metrics.daily = null;
  const page = runPage(broken);
  assert.ok(page.includes('unavailable'));
  assert.equal((page.match(/class="tile[ "]/g) || []).length, 5); // only the throughput tile (it uses daily) is hidden
  assert.equal((page.match(/class="chart"/g) || []).length, 3);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the committed example dashboard is what the demo fixture produces', () => {
  const norm = s => s.split('\r\n').join('\n');
  const html = render(buildData(DEMO, { now: parseNow('2026-12-08 12:30') }));
  const saved = fs.readFileSync(path.join(DEMO, '.rs-task', 'dashboard.html'), 'utf8');
  assert.equal(norm(saved), norm(html),
    'regenerate with: cd test/fixtures/demo && node ../../../rs-skills/rs-kanban/scripts/dashboard.mjs --dest . --now "2026-12-08 12:30"');
});

// ---- age of blocked tasks, with tasks spread over more than one file (task008)

const AT = parseNow('2026-12-08 12:00');

// A project whose tasks live in two task files. A third file exists but is not
// listed in the config, a fourth is listed but missing.
function twoFileProject() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-dash-'));
  fs.mkdirSync(path.join(tmp, '.rs-task'));
  fs.mkdirSync(path.join(tmp, 'docs'));
  fs.writeFileSync(path.join(tmp, '.rs-task', 'config.md'), [
    '# rs-task configuration', '',
    '- **Task folder**: docs', '- **Current file**: tasks-002.md',
    '- **Task files**: tasks-001.md, tasks-002.md, tasks-004.md',
    '- **Mode**: kanban', '- **Constitution**: none', '',
    '## Kanban', '',
    '- **Columns**: open → in progress → review → done', '- **Extra statuses**: blocked',
    '- **WIP limit**: 2', '- **WIP counts**: in progress, review', '',
  ].join('\n'));
  const file = (name, rows) => fs.writeFileSync(path.join(tmp, 'docs', name),
    rows.map(([id, stamp, title, status]) => `### [${id}] (${stamp}) ${title}\n\n- **Status**: ${status}\n`).join('\n'));
  file('tasks-001.md', [
    ['task001', '2026-11-10 09:00', 'Done in the old file', 'done (2026-11-12 10:00: ok)'],
    ['task002', '2026-11-15 09:00', 'Catering quote', 'blocked (2026-11-20: no reply from the supplier)'],
    ['task003', '2026-11-30 09:00', 'Price list', 'review (2026-12-01: ready)'],
  ]);
  file('tasks-002.md', [
    ['task004', '2026-12-02 09:00', 'Venue access', 'blocked (2026-12-06 09:00: waiting for the badge)'],
    ['task005', '2026-12-07 09:00', 'Slides', 'in progress (2026-12-07: started)'],
    ['task006', '2026-12-07 10:00', 'Agenda', 'open'],
    ['task007', '2026-12-07 11:00', 'Legal check', 'blocked: waiting for legal'],
  ]);
  file('tasks-003.md', [['task099', '2026-01-01 09:00', 'Never read', 'blocked (2026-01-01: not listed in Task files)']]);
  return tmp;
}

test('noteAgeDays reads the date at the start of a Status note', () => {
  assert.equal(noteAgeDays('2026-12-04: no reply from the supplier', AT), 4.5);
  assert.equal(noteAgeDays('2026-12-08 06:00: started', AT), 0.25);
  assert.equal(noteAgeDays('2026-12-08 12:00', AT), 0);
  for (const bad of ['', undefined, null, 'waiting for legal', 'since 2026-12-04', '2026-12-20: in the future']) {
    assert.equal(noteAgeDays(bad, AT), null, String(bad));
  }
});

test('computeMetrics: the oldest blocked age comes from the Status dates; undated and future dates are ignored', () => {
  const tasks = [
    mk({ id: 'task001', status: 'blocked', note: '2026-11-28: waiting for the supplier' }), // 10.5 d
    mk({ id: 'task002', status: 'blocked', note: '2026-12-05 12:00: waiting for access' }), // 3 d
    mk({ id: 'task003', status: 'blocked', note: '' }),
    mk({ id: 'task004', status: 'blocked', note: '2026-12-20: date in the future' }),
    mk({ id: 'task005', status: 'review', note: '2026-11-01: not blocked, must not count' }),
  ];
  const m = computeMetrics(tasks, CFG, NOW);
  assert.equal(m.blocked, 4);
  assert.equal(m.blockedOldestDays, 10.5);
  assert.equal(m.wip.now, 1); // only the review task: blocked tasks are outside the WIP limit
  assert.equal(computeMetrics(tasks.slice(2, 4), CFG, NOW).blockedOldestDays, null);
  assert.equal(computeMetrics([mk({ status: 'open' })], CFG, NOW).blockedOldestDays, null);
  assert.equal(computeMetrics([], CFG, NOW).blockedOldestDays, null);
});

test('buildData merges the tasks of every listed file in ID order and ignores unlisted files', () => {
  const tmp = twoFileProject();
  const d = buildData(tmp, { now: AT });
  assert.deepEqual(d.tasks.map(t => [t.id, t.file]), [
    ['task001', 'tasks-001.md'], ['task002', 'tasks-001.md'], ['task003', 'tasks-001.md'],
    ['task004', 'tasks-002.md'], ['task005', 'tasks-002.md'], ['task006', 'tasks-002.md'], ['task007', 'tasks-002.md'],
  ]);
  assert.deepEqual(d.missing, ['tasks-004.md']);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('blocked tasks of both files get their age from the Status date, and WIP does not count them', () => {
  const tmp = twoFileProject();
  const d = buildData(tmp, { now: AT });
  const blocked = d.tasks.filter(t => t.status === 'blocked').map(t => [t.id, t.file, t.blockedDays]);
  assert.deepEqual(blocked, [['task002', 'tasks-001.md', 18.5], ['task004', 'tasks-002.md', 2.125], ['task007', 'tasks-002.md', null]]);
  assert.ok(d.tasks.filter(t => t.status !== 'blocked').every(t => !('blockedDays' in t)));
  assert.equal(d.metrics.blocked, 3);
  assert.equal(d.metrics.blockedOldestDays, 18.5); // the task in the older file is the oldest
  assert.equal(d.metrics.wip.now, 2); // task003 (review, file 1) + task005 (in progress, file 2); the 3 blocked are outside
  assert.equal(d.metrics.waiting.count, 1);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the page lists the blocked tasks of both files with their age, and the oldest in two places', () => {
  const tmp = twoFileProject();
  const html = render(buildData(tmp, { now: AT }));
  const out = runHtml(html);
  const items = out.split('<li>').filter(s => s.includes('UNBLOCK'));
  assert.equal(items.length, 3);
  const item = id => items.find(s => s.includes('<b>' + id + '</b>'));
  assert.ok(item('task002').includes('Catering quote') && item('task002').includes('blocked 18.5 d'));
  assert.ok(item('task004').includes('Venue access') && item('task004').includes('blocked 2.1 d'));
  assert.ok(item('task007').includes('Legal check') && item('task007').includes('age n/a'));
  assert.equal((out.match(/oldest blocked 18\.5 d/g) || []).length, 2); // the BLOCKED card and the metrics tile
  // every card names the file its task comes from
  const cards = Object.fromEntries((runHtml(html, 'board') + runHtml(html, 'lane')).split('<details').slice(1)
    .map(c => [c.match(/<div class="id">(task\d+)/)[1], c.match(/<h4>FILE<\/h4><div>([^<]+)<\/div>/)[1]]));
  assert.deepEqual(cards, {
    task001: 'tasks-001.md', task002: 'tasks-001.md', task003: 'tasks-001.md',
    task004: 'tasks-002.md', task005: 'tasks-002.md', task006: 'tasks-002.md', task007: 'tasks-002.md',
  });
  assert.ok(!out.includes('task099') && !out.includes('Never read'));
  assert.ok(!/NaN|undefined|Invalid Date/.test(out));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the page says n/a when no blocked task has a valid date, and shows nothing when none is blocked', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-dash-'));
  fs.mkdirSync(path.join(tmp, '.rs-task'));
  fs.writeFileSync(path.join(tmp, '.rs-task', 'config.md'), '- **Task files**: t.md\n- **Mode**: kanban\n');
  fs.writeFileSync(path.join(tmp, 't.md'), [
    '### [task001] (2026-12-01) No date', '', '- **Status**: blocked', '',
    '### [task002] (2026-12-01) Future date', '', '- **Status**: blocked (2026-12-30: later)', '',
  ].join('\n'));
  let out = runPage(buildData(tmp, { now: AT }));
  assert.equal((out.match(/age n\/a/g) || []).length, 2);
  assert.equal((out.match(/oldest blocked n\/a/g) || []).length, 2);
  assert.ok(!/NaN|undefined|Invalid Date/.test(out));
  fs.writeFileSync(path.join(tmp, 't.md'), '### [task001] (2026-12-01) Fine\n\n- **Status**: open\n');
  out = runPage(buildData(tmp, { now: AT }));
  assert.ok(!out.includes('UNBLOCK') && !out.includes('oldest blocked'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the page keeps the per-task ages when the metrics are unavailable', () => {
  const tmp = twoFileProject();
  const data = buildData(tmp, { now: AT });
  data.metrics = null;
  const out = runPage(data);
  assert.ok(out.includes('blocked 18.5 d') && out.includes('oldest blocked 18.5 d'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the demo page shows how long the catering task has been blocked', () => {
  const out = runPage(buildData(DEMO, { now: parseNow('2026-12-08 12:30') }));
  assert.ok(out.includes('blocked 4.5 d'));
  assert.equal((out.match(/oldest blocked 4\.5 d/g) || []).length, 2);
});

test('the command line writes the dashboard with the blocked ages of both files', () => {
  const tmp = twoFileProject();
  const script = path.join(ROOT, '..', 'rs-skills', 'rs-kanban', 'scripts', 'dashboard.mjs');
  const r = spawnSync(process.execPath, [script, '--dest', tmp, '--now', '2026-12-08 12:00'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /7 task\(s\).*task file not found: tasks-004\.md/);
  const out = runHtml(fs.readFileSync(path.join(tmp, '.rs-task', 'dashboard.html'), 'utf8'));
  assert.ok(out.includes('blocked 18.5 d') && out.includes('blocked 2.1 d') && out.includes('age n/a'));
  fs.rmSync(tmp, { recursive: true, force: true });
});
