// Static contract for component-local Logos source display (2026-12-19).
// Run: node --test components/markdown_editor/tests/logos_local_source_contract.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const js = readFileSync(path.join(here, '..', 'markdown_editor.js'), 'utf8');
const css = readFileSync(path.join(here, '..', 'markdown_editor.css'), 'utf8');

test('effective mode combines document mode and per-component flag', () => {
  assert.match(js, /const effective=mode==='source'\|\|entry\.localSource\?'source':'live-preview'/);
  assert.match(js, /const effective=mode==='source'\|\|localSource\?'source':'live-preview'/);
});

test('toggle flag is handed to the replacement entry on repaint', () => {
  assert.match(js, /candidate\.localSource=!!entry\.localSource/);
});

test('live preview offers a hover source toggle that opens local source', () => {
  assert.match(js, /'Logos原文を編集'/);
  assert.match(js, /entry\.localSource=true;entry\.focusLocal=true/);
});

test('local source offers a way back to component display', () => {
  assert.match(js, /'コンポーネント表示に戻る'/);
  assert.match(js, /entry\.localSource=false/);
});

test('source toggle is positioned beside the layout gear and stays visible while open', () => {
  assert.match(css, /\.frb-logos-source-toggle\{position:absolute;top:-23px;right:3px/);
  assert.match(css, /\.frb-logos-source-close\{opacity:1;pointer-events:auto\}/);
});
