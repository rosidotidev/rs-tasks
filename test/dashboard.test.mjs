import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig, parseTasks, buildData, render } from '../rs-skills/rs-kanban/scripts/dashboard.mjs';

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
  assert.equal(c.jira, 'OPS');
});

test('parseConfig falls back to the defaults', () => {
  const c = parseConfig('# rs-task configuration\n');
  assert.equal(c.mode, 'standalone');
  assert.equal(c.wip, 2);
  assert.deepEqual(c.columns, ['open', 'in progress', 'review', 'done']);
});

test('parseTasks: statuses, notes, lists and Jira key', () => {
  const t = parseTasks(fs.readFileSync(path.join(DEMO, 'docs', 'tasks.md'), 'utf8'), 'tasks.md');
  assert.equal(t.length, 9);
  const by = id => t.find(x => x.id === id);
  assert.equal(by('task012').status, 'in progress');
  assert.equal(by('task012').note, '2026-12-06: started');
  assert.deepEqual(by('task012').done.length, 3);
  assert.equal(by('task012').jira, 'DEV-102');
  assert.equal(by('task015').jira, null);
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

test('buildData reads tasks and the constitution', () => {
  const d = buildData(DEMO);
  assert.equal(d.project, 'demo');
  assert.equal(d.tasks.length, 9);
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
