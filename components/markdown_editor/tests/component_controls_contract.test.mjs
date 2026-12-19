// Contract for the shared component-controls cluster (2026-12-19), expanded
// from the comment component to HTML/layout/image/table/Logos/fence.
// Run: node --test components/markdown_editor/tests/component_controls_contract.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(path.join(here, ...parts), 'utf8');
const editorJs = read('..', 'markdown_editor.js');
const editorCss = read('..', 'markdown_editor.css');

test('bounded source creates one cluster when the caller provides none', () => {
  assert.match(editorJs, /if\(!controls\)\{controls=global\.FRBMarkdownCore\.componentControls\(edit,\.\.\.trailing\);wrap\.append\(controls\);\}/);
  assert.match(editorJs, /placement:'cluster'/);
  assert.doesNotMatch(editorJs, /placement:controls\?'cluster':'adjacent'/);
});

test('copy is prepended and expand prepends before it: [expand][copy][source][gear]', () => {
  assert.match(editorJs, /if\(controls\)controls\.prepend\(copy\)/);
  assert.match(editorJs, /if\(placement==='bar'\|\|placement==='cluster'\)controls\.prepend\(button\)/);
});

test('fence, table and Logos use the shared cluster', () => {
  assert.match(editorJs, /const controls=global\.FRBMarkdownCore\.componentControls\(\);controls\.classList\.add\('frb-fence-controls'\)/);
  assert.match(editorJs, /componentControls\(edit\);controls\.classList\.add\('frb-table-controls'\)/);
  assert.match(editorJs, /componentControls\(edit\);controls\.classList\.add\('frb-controls-above'\)/);
  assert.match(editorJs, /componentControls\(back\);controls\.classList\.add\('frb-controls-above','frb-controls-always'\)/);
});

test('gears join the cluster; resize grips stay outside', () => {
  assert.match(editorJs, /trailing:gear\?\[gear\]:\[\]/);
  assert.match(editorJs, /querySelector\(':scope>\.frb-component-controls'\);if\(controls\)controls\.append\(button\)/);
  assert.match(editorJs, /wrap\.append\(grip\)/);
});

test('cluster placement never crosses frame line or scrollbar', () => {
  assert.match(editorCss, /\.frb-source-object>\.frb-component-controls\{position:absolute;top:3px;right:3px/);
  assert.match(editorCss, /\.frb-bounded-source-open>\.frb-component-controls\{top:3px;right:18px/);
  assert.match(editorCss, /\.frb-bounded-source-short>\.frb-component-controls\{top:-26px;\}/);
  assert.match(editorCss, /\.frb-controls-above\{top:-26px;right:3px/);
});

test('hover is background only, no outline frame', () => {
  assert.match(editorCss, /\.frb-component-controls>button:hover\{background:color-mix\(in srgb,var\(--frb-accent\) 15%,var\(--frb-bg\)\);color:var\(--frb-accent\);outline:none;\}/);
});
