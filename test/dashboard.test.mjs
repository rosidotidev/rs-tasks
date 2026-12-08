import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseConfig, parseTasks, leadTime, buildData, render, computeMetrics, parseNow } from '../rs-skills/rs-kanban/scripts/dashboard.mjs';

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
function runPage(data) {
  const html = render(data);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const el = () => new Proxy({ value: '', checked: false, style: {}, innerHTML: '', addEventListener() {} }, {});
  const els = {};
  const document = { getElementById: id => (els[id] ||= el()) };
  vm.runInNewContext(script, { document, isNaN, Date, String, Math, Array, Number, console });
  return els.app.innerHTML;
}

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
