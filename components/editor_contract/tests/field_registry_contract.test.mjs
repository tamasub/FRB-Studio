// Contract for comment-marker component identification (2026-12-30).
// A field component is '<!--textbox\n{JSON spec}\n-->' (name right
// after <!--, no space); a real comment is '<!-- text -->' and a
// prose object is '<!--frb-markdown-flow ...\n本文\n-->'. The old
// ```textbox fence form is ordinary code and is not read back.
// Run: node --test components/editor_contract/tests/field_registry_contract.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Same-realm load, like the layout-flow contract test, so spec
// objects compare directly.
new Function(readFileSync(new URL('../field_registry.js', import.meta.url), 'utf8'))();
const K = globalThis.FRBFieldRegistry;
K.register({ type: 'text', fence: 'textbox', label: 'TextBox', mount: () => ({}) });
K.register({ type: 'number', name: 'number-box', label: 'NumberBox', mount: () => ({}) });

const spec = { type: 'text', dataPath: '$', field: 'text_value', caption: '名前', size: 'M' };

test('source/parse round-trip in comment-marker form', () => {
  const raw = K.source(spec);
  assert.equal(raw, '<!--textbox\n' + JSON.stringify(spec, null, 2) + '\n-->');
  assert.deepEqual(K.parse(raw), spec);
  assert.equal(K.byComponentName('textbox').type, 'text');
  assert.equal(K.fence('number-box').type, 'number'); // legacy lookup name
});

test('a caption containing --> is escaped and round-trips exactly', () => {
  const tricky = { ...spec, caption: 'a --> b と --\\u003e そのまま' };
  const raw = K.source(tricky);
  assert.ok(!raw.split('\n').slice(1, -1).join('\n').includes('-->'), raw);
  assert.match(raw, /--\\u003e/);
  assert.deepEqual(K.parse(raw), tricky);
  const scanned = K.scan(raw + '\n\n後文');
  assert.equal(scanned.length, 1);
  assert.deepEqual(scanned[0].spec, tricky);
});

test('scan finds top-level components and skips flow, comments and code fences', () => {
  const body = [
    '# 見出し', '',
    K.source(spec), '',
    '<!--frb-markdown-flow break-after mode=single_line', 'cccc', '-->', '',
    '<!-- 本物のコメント -->', '',
    '```text', K.source({ ...spec, field: 'quoted' }), '```', '',
    '<!-- 引用の中', K.source({ ...spec, field: 'in_comment' }), '-->', '',
    K.source({ type: 'number', dataPath: '$.data', field: 'age', caption: '年齢' }),
  ].join('\n');
  const scanned = K.scan(body);
  assert.deepEqual(scanned.map(c => c.spec?.field), ['text_value', 'age']);
  assert.deepEqual(scanned.map(c => c.block.name), ['textbox', 'number-box']);
  for (const c of scanned) assert.equal(body.split('\n').slice(c.block.start, c.block.end + 1).join('\n'), c.raw);
});

test('old fence form is ordinary code, not a component', () => {
  const old = '```textbox\n' + JSON.stringify(spec, null, 2) + '\n```';
  assert.deepEqual(K.scan(old), []);
  assert.throws(() => K.parse(old), /識別記号/);
});

test('unregistered names and broken JSON are loud error entries', () => {
  const body = [
    '<!--unknown-box', '{"type":"text"}', '-->', '',
    '<!--textbox', '{壊れたJSON', '-->', '',
    '<!--todo-->', '',
    K.source(spec),
  ].join('\n');
  const scanned = K.scan(body);
  assert.equal(scanned.length, 4);
  assert.match(scanned[0].error, /未登録のコンポーネント: unknown-box/);
  assert.ok(scanned[1].error);
  assert.match(scanned[2].error, /未登録のコンポーネント: todo/);
  assert.deepEqual(scanned[3].spec, spec);
  assert.throws(() => K.parse('<!--unknown-box\n{}\n-->'), /未登録/);
});

test('unterminated and indented markers are ordinary text', () => {
  assert.deepEqual(K.scan('<!--textbox\n{"type":"text"}'), []);
  assert.deepEqual(K.scan('  ' + K.source(spec).replaceAll('\n', '\n  ')), []);
  assert.deepEqual(K.scan('本文 <!--textbox {} -->'), []);
});

test('declarations resolve bindings from the new form', () => {
  const declarations = K.declarations(K.source(spec));
  assert.deepEqual([...declarations.keys()], ['text_value']);
  assert.equal(declarations.get('text_value').type, 'text');
});

test('scan sees components in box/fieldset frames, diagram excluded', () => {
  // Row/Column tags were abolished 2026-12-31 (insertion definitions
  // only): an old <row> line is ordinary source, so a component
  // inside it scans as a top-level component, not a frame child.
  // Structure as documentStructure supplies it: layouts map every
  // line of the top block to that block, children form the tree.
  const body = [
    '<box>', K.source({ ...spec, field: 'in_box' }), '</box>', '',
    '<box size=L>', '<box>', K.source({ ...spec, field: 'box_in_box' }), '</box>', '</box>', '',
    '<fieldset>', '<legend>枠</legend>', K.source({ ...spec, field: 'in_fieldset' }), '</fieldset>', '',
    '<row>', K.source({ ...spec, field: 'in_old_row' }), '</row>', '',
    '<diagram>', K.source({ ...spec, field: 'in_diagram' }), '</diagram>', '',
    '<box>', '<box>', K.source({ ...spec, field: 'in_nested_box' }), '</box>', '</box>',
  ].join('\n');
  const lines = body.split('\n');
  const at = text => lines.findIndex(l => l.includes(text));
  const box = { kind: 'box', start: 0, end: at('</box>'), children: [] };
  const innerSized = { kind: 'box', start: at('<box size=L>') + 1, end: at('box_in_box') + 4, children: [] };
  const sized = { kind: 'box', start: at('<box size=L>'), end: innerSized.end + 1, children: [innerSized] };
  const fieldset = { kind: 'fieldset', start: at('<fieldset>'), end: at('</fieldset>'),
    legend: { line: at('<legend>') }, children: [] };
  const diagram = { kind: 'diagram', start: at('<diagram>'), end: at('</diagram>'), children: [] };
  const inner = { kind: 'box', start: lines.lastIndexOf('<box>'), end: lines.length - 2, children: [] };
  const outer = { kind: 'box', start: inner.start - 1, end: lines.length - 1, children: [inner] };
  const layouts = new Map();
  for (const block of [box, sized, fieldset, diagram, outer])
    for (let i = block.start; i <= block.end; i++) layouts.set(i, block);
  const structure = { comments: new Map(), layouts, html: new Map(), notes: new Map(), tables: new Map() };
  const scanned = K.scan(body, structure);
  assert.deepEqual(scanned.map(c => c.spec?.field),
    ['in_box', 'box_in_box', 'in_fieldset', 'in_old_row', 'in_nested_box'],
    'box/fieldset hold components, diagram body does not, old row is plain source');
  // Declarations (save checks) see frame-internal bindings too.
  const declarations = K.declarations(['<box>', K.source({ ...spec, field: 'in_box' }), '</box>'].join('\n'), );
  assert.deepEqual([...declarations.keys()], ['in_box']);
});
