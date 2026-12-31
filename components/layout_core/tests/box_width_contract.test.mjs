import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Box as a width-changeable object; Row/Column abolished as tags
 * (2026-12-31). Row/Column survive only as insertion definitions:
 * the initial state is expressed with Box + size + break-after.
 * The only layout vocabulary on the opening line is the existing
 * size=/break-after pair (same tokens as frb-markdown-flow); the
 * layout manager is its only writer. */

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
globalThis.window = globalThis;
globalThis.document = { createElement: tag => ({
  tagName: tag.toUpperCase(), children: [], className: '',
  append(...els) { this.children.push(...els); },
  set textContent(v) { this._text = v; }, get textContent() { return this._text || ''; },
}) };
globalThis.FRBBoxComponent = { render(children) {
  const node = document.createElement('span');
  node.className = 'frb-layout-box'; node.append(...children); return node;
} };
new Function(read('../layout_core.js'))();
const Core = globalThis.FRBLayoutCore;

const infoOf = src => {
  const lines = src.split('\n');
  const blocks = Core.info(lines);
  return [...new Set(blocks.values())];
};

test('kinds has no row/column; box/diagram/fieldset remain', () => {
  assert.deepEqual([...Core.kinds].sort(), ['box', 'diagram', 'fieldset']);
});

test('box opening line carries only size/break-after tokens', () => {
  const [a, b, c] = infoOf(
    '<box size=L>\nAA\n</box>\n\n<box size=M break-after>\nBB\n</box>\n\n<box>\nCC\n</box>');
  assert.equal(a.kind, 'box'); assert.equal(a.size, 'L'); assert.equal(a.breakAfter, false);
  assert.equal(b.size, 'M'); assert.equal(b.breakAfter, true);
  assert.equal(c.size, undefined); assert.equal(c.breakAfter, false);
});

test('unknown box attributes are not a box (loud, stays source)', () => {
  assert.equal(infoOf('<box width=300>\nAA\n</box>').length, 0);
  assert.equal(infoOf('<box size=XL>\nAA\n</box>').length, 0);
  assert.equal(infoOf('<box size=L size=M>\nAA\n</box>').length, 0);
});

test('old row/column documents are not layout blocks any more', () => {
  assert.equal(infoOf('<row>\nAA\n</row>').length, 0);
  assert.equal(infoOf('<column>\nAA\n</column>').length, 0);
  // A box inside an old row still parses as a box on its own.
  const blocks = infoOf('<row>\n<box>\nAA\n</box>\n</row>');
  assert.equal(blocks.length, 1); assert.equal(blocks[0].kind, 'box');
});

test('Row insertion definition: two boxes, break after the first (上下)', () => {
  assert.doesNotMatch(Core.templates.row, /<\/?(row|column)>/);
  const blocks = infoOf(Core.templates.row);
  assert.equal(blocks.length, 2);
  assert.ok(blocks.every(b => b.kind === 'box'));
  assert.equal(blocks[0].breakAfter, true, 'first box breaks: second goes below');
  assert.ok(Core.templates.row.indexOf('**上段**') < Core.templates.row.indexOf('**下段**'));
});

test('Column insertion definition: two sized boxes, no break (左右)', () => {
  assert.doesNotMatch(Core.templates.column, /<\/?(row|column)>/);
  const blocks = infoOf(Core.templates.column);
  assert.equal(blocks.length, 2);
  assert.ok(blocks.every(b => b.kind === 'box' && b.size && b.size !== 'FULL'));
  assert.equal(blocks[0].breakAfter, false, 'no break: second box sits to the right');
  assert.ok(Core.templates.column.indexOf('**左側**') < Core.templates.column.indexOf('**右側**'));
});

test('layoutLine / withLayout rewrite only the opening line', () => {
  assert.equal(Core.layoutLine(), '<box>');
  assert.equal(Core.layoutLine('L', false), '<box size=L>');
  assert.equal(Core.layoutLine('M', true), '<box size=M break-after>');
  assert.equal(Core.layoutLine(undefined, true), '<box break-after>');
  const src = '<box size=L>\nAA\n</box>';
  // Enter at the right edge of AA: break-after only, size kept.
  assert.equal(Core.withLayout(src, { break_after: true }),
    '<box size=L break-after>\nAA\n</box>');
  // Delete behind AA clears the break; the next box joins the line.
  assert.equal(Core.withLayout('<box size=L break-after>\nAA\n</box>', { break_after: null }),
    '<box size=L>\nAA\n</box>');
  // Drag resize changes size only; clearing size returns to default.
  assert.equal(Core.withLayout(src, { size: 'S' }), '<box size=S>\nAA\n</box>');
  assert.equal(Core.withLayout(src, { size: null }), '<box>\nAA\n</box>');
});

test('standard export strips box tags and layout tokens', () => {
  const src = '<box size=L break-after>\nAA\n</box>\n\n<box size=L>\nBB\n</box>';
  const lines = src.split('\n');
  const out = Core.standard(lines, Core.info(lines));
  assert.doesNotMatch(out, /<box/);
  assert.match(out, /AA/); assert.match(out, /BB/);
});

test('nested boxes keep their own size/break', () => {
  const blocks = infoOf('<box>\n<box size=S>\nAA\n</box>\n\n<box size=S>\nBB\n</box>\n</box>');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].children.length, 2);
  assert.ok(blocks[0].children.every(b => b.size === 'S' && !b.breakAfter));
});
