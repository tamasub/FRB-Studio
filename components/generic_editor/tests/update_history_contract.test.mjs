import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HISTORY_MARKER, historyDeclared, summarize, stripHistorySection,
  appendHistoryRows, diffEntries, applyUpdateHistory,
} from '../update_history.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, '../../..');
const launch = path.resolve(studio, '../FRB_Launch');
const DATE = '2026-12-20T15:00:00+09:00';
const entry = (field = 'body', before = 'a', after = 'b') =>
  ({ date: DATE, user: 'tamasub', field, before, after, note: '' });

test('declaration is the document property update_history: true only', () => {
  assert.equal(historyDeclared({ update_history: true }), true);
  assert.equal(historyDeclared({ update_history: false }), false);
  assert.equal(historyDeclared({}), false);
  assert.equal(historyDeclared(null), false);
});

test('no declaration: save body is untouched, exactly as before', () => {
  const before = { body: '# T\n\nold\n' };
  const after = { body: '# T\n\nnew\n' };
  for (const properties of [{}, { update_history: false }]) {
    const result = applyUpdateHistory({ before, after, properties, date: DATE });
    assert.equal(result.body, after.body);
    assert.deepEqual(result.entries, []);
  }
});

test('declared: changed fields become rows in the common table', () => {
  const before = { body: '---\nupdate_history: true\n---\n\n# T\n\nold line\n', approved: false };
  const after = { body: '---\nupdate_history: true\n---\n\n# T\n\nnew line\n', approved: true };
  const { body, entries } = applyUpdateHistory({
    before, after, date: DATE,
    properties: { update_history: true, author: 'tamasub' },
  });
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map(e => e.field), ['body', 'approved']);
  assert.equal(entries[0].user, 'tamasub');
  assert.match(entries[0].before, /old line/);
  assert.match(entries[0].after, /new line/);
  assert.equal(entries[1].before, 'false');
  assert.equal(entries[1].after, 'true');
  assert.ok(body.includes(HISTORY_MARKER + '\n## 更新履歴\n\n'
    + '| Date | User | Field | Before | After | Note |\n'
    + '| --- | --- | --- | --- | --- | --- |\n'
    + `| ${DATE} | tamasub | body |`));
});

test('no-change save records nothing and stays a no-op', () => {
  const body = appendHistoryRows('# T\n\nsame\n', [entry()]);
  const result = applyUpdateHistory({
    before: { body }, after: { body }, date: DATE,
    properties: { update_history: true, author: 'tamasub' },
  });
  assert.deepEqual(result.entries, []);
  assert.equal(result.body, body);
});

test('recording history never records itself; rows accumulate', () => {
  let body = '# T\n\none\n';
  const props = { update_history: true, author: 'tamasub' };
  let next = applyUpdateHistory({
    before: { body }, after: { body: '# T\n\ntwo\n' }, properties: props, date: DATE });
  body = next.body;
  next = applyUpdateHistory({
    before: { body }, after: { body: body.replace('two', 'three') },
    properties: props, date: DATE });
  const rows = next.body.split('\n').filter(l => l.startsWith('| 2026-'));
  assert.equal(rows.length, 2);
  assert.equal((next.body.match(/## 更新履歴/g) || []).length, 1);
});

test('hand-written 更新履歴 heading is not hijacked; tail prose is kept', () => {
  const body = '# T\n\n## 更新履歴\n\n手書きの表もどき\n';
  const out = appendHistoryRows(body, [entry()]);
  assert.ok(out.startsWith(body.replace(/\s+$/, '') + '\n\n' + HISTORY_MARKER));
  const withTail = appendHistoryRows('# T\n', [entry()]) + '\nあとがき\n';
  const out2 = appendHistoryRows(withTail, [entry('body', 'b', 'c')]);
  assert.ok(out2.includes('| c |'));
  assert.ok(out2.trimEnd().endsWith('あとがき'));
  assert.equal(stripHistorySection(withTail), '# T\n\nあとがき');
});

test('Note is optional: update_note property fills it, absence is empty', () => {
  const before = { body: 'x\n' }, after = { body: 'y\n' };
  const withNote = applyUpdateHistory({
    before, after, date: DATE,
    properties: { update_history: true, author: 'tamasub', update_note: '備考|あり' } });
  assert.equal(withNote.entries[0].note, '備考|あり');
  assert.ok(withNote.body.includes('備考\\|あり |'));
  const without = applyUpdateHistory({
    before, after, date: DATE, properties: { update_history: true } });
  assert.equal(without.entries[0].note, '');
  assert.equal(without.entries[0].user, '');
});

test('summarize mirrors json_update.py (item granularity)', () => {
  assert.equal(summarize(null), '');
  assert.equal(summarize([1, 2, 3]), '3件');
  assert.equal(summarize({ status: '未承認' }), '未承認');
  assert.equal(summarize('x'.repeat(100)), 'x'.repeat(77) + '...');
  assert.deepEqual(
    diffEntries({ view_def: { a: 1 }, document_layout: {} },
                { view_def: { a: 2 }, document_layout: { x: 1 } },
                { date: DATE }),
    []);
});

test('save host wires the common module; editor offers the declaration', () => {
  const core = fs.readFileSync(
    path.join(studio, 'components/generic_editor/document_core.mjs'), 'utf8');
  assert.match(core, /applyUpdateHistory\(\{before:d\.data,after:result,properties,/);
  const editor = fs.readFileSync(
    path.join(studio, 'components/generic_editor/editor.js'), 'utf8');
  assert.match(editor, /\{key:"update_history",type:"boolean",editor:"checkbox"\}/);
  assert.match(editor, /\{key:"update_note",type:"text",editor:"text"\}/);
  assert.doesNotMatch(editor, /実行確認待ち/);
});

test('Forger憲法 document: 25 articles verbatim, scrollable text, declared', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(
    launch, 'FRB_Assets/rules_docs/forger_constitution_doc.json'), 'utf8'));
  const asset = JSON.parse(fs.readFileSync(path.join(
    launch, 'FRB_Assets/rules_docs/forger_constitution.json'), 'utf8'));
  const fields = doc.view_def.views[0].sections[0].fields;
  assert.deepEqual(fields, [{ field: 'body', type: 'markdown-editor' }]);
  assert.match(doc.body, /^---\ntitle: "Forger憲法"\nauthor: "tamasub"\nupdate_history: true\n---/);
  assert.ok(doc.body.includes(asset.preamble));
  assert.equal(asset.rules.length, 25);
  for (const rule of asset.rules) {
    assert.ok(doc.body.includes(`## 第${rule.no}条　${rule.title}`), 'heading ' + rule.no);
    assert.ok(doc.body.includes(rule.body.trim()), 'body verbatim ' + rule.no);
  }
  assert.ok(doc.body.includes(HISTORY_MARKER + '\n## 更新履歴'));
  // Reading text, not an approval table: no toggle, no action declaration.
  assert.doesNotMatch(doc.body, /actions:|asset-approval|承認トグルをON/);
});
