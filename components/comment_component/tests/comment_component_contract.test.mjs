// Contract for Forger Markdown comment support (2026-12-19).
// Run: node --test components/comment_component/tests/comment_component_contract.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(path.join(here, ...parts), 'utf8');
const componentJs = read('..', 'comment_component.js');
const editorJs = read('..', '..', 'markdown_editor', 'markdown_editor.js');
const fieldJs = read('..', '..', 'generic_editor', 'markdown_field.mjs');
const assetsJs = read('..', '..', 'generic_editor', 'markdown_assets.mjs');
const slashJs = read('..', '..', 'slash_menu', 'slash_menu.js');
const coreJs = read('..', '..', 'markdown_core', 'markdown_core.js');

const sandbox = {};
vm.runInNewContext(componentJs, sandbox);
const { parse, serialize } = sandbox.FRBCommentComponent;

test('parses a single-line block comment', () => {
  const block = parse(['<!-- 2026-12-19 Museが追加：合図 -->']);
  assert.equal(block.end, 0);
  assert.equal(block.text, '2026-12-19 Museが追加：合図');
  assert.equal(block.summary, '2026-12-19 Museが追加：合図');
});

test('parses a multi-line block comment and folds the summary', () => {
  const block = parse(['<!-- 一行目', '二行目', '-->']);
  assert.equal(block.end, 2);
  assert.equal(block.summary, '一行目 …');
  const serialized = parse(['<!-- ', '一行目', '二行目', '-->']);
  assert.equal(serialized.text, '一行目\n二行目');
});

test('space after <!-- is the comment identification; a name is a component', () => {
  // 2026-12-30: '<!--name' is a field/flow component block, never a
  // comment; the old '<!--\n' opening without a space is not either.
  assert.equal(parse(['<!--textbox', '{}', '-->']), null);
  assert.equal(parse(['<!--frb-markdown-flow break-after', '本文', '-->']), null);
  assert.equal(parse(['<!--', '本文', '-->']), null);
  assert.equal(parse(['<!--todo-->']), null);
  assert.equal(parse(['<!-- コメント -->']).text, 'コメント');
});

test('unterminated or trailing-text comments are not comments', () => {
  assert.equal(parse(['<!-- 終わらない']), null);
  assert.equal(parse(['<!-- x --> 本文']), null);
  assert.equal(parse(['本文 <!-- x -->']), null);
});

test('document structure recognises comment blocks', () => {
  assert.match(editorJs, /isComment=head\.startsWith\('<!-- '\)/);
  assert.match(editorJs, /componentOpen=\/\^<!--\(\[a-z\]\[a-z0-9-\]\*\)/);
  assert.match(editorJs, /block=global\.FRBCommentComponent\?\.parse\?\.\(local\);type='comment'/);
  assert.match(editorJs, /else if\(type==='comment'\)comments\.set\(j,block\)/);
});

test('editor owns count notification and visibility, not the toolbar', () => {
  assert.match(editorJs, /commentCount\(\)\{return this\._commentCount;\}/);
  assert.match(editorJs, /setCommentsVisible\(visible\)/);
  assert.match(editorJs, /this\._emit\('comments',count\)/);
  assert.doesNotMatch(componentJs, /ge-markdown-bar|markdown_field/);
});

test('hidden comments render as a collapsed widget, data untouched', () => {
  assert.match(editorJs, /if\(!this\._commentsVisible\)\{const wrap=document\.createElement\('span'\);wrap\.className='frb-comment-hidden'/);
});

test('toolbar icon appears only when comments exist and is disabled in source mode', () => {
  assert.match(fieldJs, /commentToggle\.hidden=!count/);
  assert.match(fieldJs, /commentToggle\.disabled=currentMode==='source'/);
  assert.match(fieldJs, /component\.on\('comments',syncCommentToggle\)/);
});

test('assets load the comment component before the markdown editor', () => {
  assert.ok(assetsJs.indexOf('comment_component/comment_component.js') < assetsJs.indexOf('markdown_editor/markdown_editor.js'));
  assert.match(assetsJs, /comment_component\/comment_component\.css/);
});

test('insertion menu offers a comment beside Details', () => {
  assert.match(slashJs, /entry\('comment','コメント','<!-- コメント -->','コメント',true/);
});

test('serialize round-trips edited comment text', () => {
  assert.equal(serialize('合図'), '<!-- 合図 -->');
  assert.equal(serialize('一行目\n二行目'), '<!-- \n一行目\n二行目\n-->');
  assert.equal(parse(serialize('一行目\n二行目').split('\n')).text, '一行目\n二行目');
  assert.equal(parse(serialize('').split('\n')).text, '');
});

test('preview band offers inline editing of the comment body only', () => {
  assert.match(editorJs, /identity:'comment:'\+block\.text/);
  assert.match(editorJs, /FRBCommentComponent\.serialize\(next\)/);
  assert.match(editorJs, /validate:v=>!v\.includes\('-->'\)/);
});

test('corner buttons form one shared cluster from markdown_core', () => {
  assert.match(coreJs, /function componentControls\(\.\.\.buttons\)/);
  assert.match(coreJs, /function expandButton\(button,expanded\)/);
  assert.match(editorJs, /FRBMarkdownCore\.componentControls\(\)/);
  assert.match(editorJs, /sourceExpansionControls:controls/);
  assert.doesNotMatch(editorJs, /frb-source-expand-floating'\);button\.hidden/);
});

test('comment inline editing grows with newlines before commit', () => {
  assert.match(editorJs, /autoGrow:true,multiline:true/);
  assert.ok(editorJs.includes("input.value.endsWith('\\n')"));
});
