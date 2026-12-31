import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Row / Column direction (2026-12-31, tamasub's image):
 * Row stacks children vertically (上下), Column places them
 * horizontally (左右). This is the opposite of the CSS flex-direction
 * names, so the contract is pinned here: the CSS rules and the
 * insertion templates must agree with the names as tamasub uses them. */

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const rowCss = read('../../row_component/row_component.css');
const columnCss = read('../../column_component/column_component.css');

globalThis.window = globalThis;
new Function(read('../layout_core.js'))();
const { templates } = globalThis.FRBLayoutCore;

test('Row CSS stacks vertically and does not lay out horizontally', () => {
  assert.match(rowCss, /\.frb-layout-row\{[^}]*display:flex;[^}]*flex-direction:column;/);
  assert.doesNotMatch(rowCss, /flex-wrap/);
  assert.doesNotMatch(rowCss, /\.frb-layout-row>\*\{flex:/);
});

test('Column CSS lays out horizontally with wrapping equal children', () => {
  assert.match(columnCss, /\.frb-layout-column\{[^}]*display:flex;[^}]*flex-wrap:wrap;/);
  assert.doesNotMatch(columnCss, /flex-direction:column/);
  assert.match(columnCss, /\.frb-layout-column>\*\{flex:1 1 140px;min-width:0;\}/);
});

test('insertion templates match the direction names', () => {
  assert.ok(templates.row.indexOf('**上段**') < templates.row.indexOf('**下段**'),
    'row template is 上段 then 下段');
  assert.doesNotMatch(templates.row, /左側|右側/);
  assert.ok(templates.column.indexOf('**左側**') < templates.column.indexOf('**右側**'),
    'column template is 左側 then 右側');
  assert.doesNotMatch(templates.column, /上段|下段/);
});
