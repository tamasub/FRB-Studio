import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Markdown field fences in one layout flow.
 * Regression (2026-12-20, real Trial document): 年齢（Markdown） and
 * 金額（Markdown） are fences separated by a blank Markdown line.
 * Each fence was its own CodeMirror block widget, so Delete behind
 * 年齢 could never join 金額 onto the line -- the blank line was the
 * real break and no break_after patch touched it. Consecutive field
 * fences now form one frb-layout-flow group; break_after decides. */

class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
    this.dataset = {}; this.style = {}; this.attrs = {}; this.listeners = {};
    this._classes = new Set(); this.textContent = ''; this.disabled = false;
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach(c => self._classes.add(c)),
      remove: (...cs) => cs.forEach(c => self._classes.delete(c)),
      toggle: (c, on) => { on ? self._classes.add(c) : self._classes.delete(c); },
      contains: c => self._classes.has(c),
    };
  }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this._classes].join(' '); }
  get isConnected() { return this===document.body||!!this.parentNode?.isConnected; }
  get nextSibling() { const p = this.parentNode; return p ? p.children[p.children.indexOf(this) + 1] ?? null : null; }
  get nextElementSibling() { return this.nextSibling; }
  append(...els) { for (const el of els) { el.parentNode = this; this.children.push(el); } }
  replaceChildren(...els) { for(const c of [...this.children])c.remove();this.append(...els); }
  removeEventListener(name,fn) { this.listeners[name]=(this.listeners[name]||[]).filter(l=>l.fn!==fn); }
  prepend(el) { el.parentNode = this; this.children.unshift(el); }
  insertBefore(el, ref) { el.parentNode = this; this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, el); }
  remove() { const p = this.parentNode; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(name, fn, capture) { (this.listeners[name] ??= []).push({ fn, capture: !!capture }); }
  contains(el) { return el === this || this.children.some(c => c.contains?.(el)); }
  querySelector(sel) {
    const match = el => sel.startsWith('.') ? el._classes.has(sel.slice(1))
      : el.tagName === sel.split(':')[0].toUpperCase();
    for (const c of this.children) { if (match(c)) return c; const hit = c.querySelector?.(sel); if (hit) return hit; }
    return null;
  }
  focus() { document.activeElement = this; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
}

globalThis.document = { createElement: tag => new El(tag), activeElement: null, body: new El('body'),addEventListener(){},removeEventListener(){} };
globalThis.requestAnimationFrame = fn => fn();

new Function(readFileSync(new URL('../../component_layout_manager/component_layout_manager.js', import.meta.url), 'utf8'))();

new Function(readFileSync(new URL('../../markdown_core/markdown_core.js', import.meta.url), 'utf8'))();
Object.assign(globalThis.FRBMarkdownCore,{
  sourceButton:el=>el,sourceCopyButton:el=>el,
  componentControls:(...els)=>{const d=new El('div');d.append(...els);return d;}
});

const fence = spec => '```number-box\n' + JSON.stringify(spec, null, 2) + '\n```';
globalThis.FRBFieldRegistry = {
  scan(text,{fences=globalThis.FRBMarkdownCore.fenceInfo(text.split('\n'))}={}) {
    const lines = text.split('\n'), out = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== '```number-box'||fences.get(i)?.block.start!==i) continue;
      let end = i + 1; while (end < lines.length && lines[end] !== '```') end++;
      const raw = lines.slice(i, end + 1).join('\n');
      out.push({ block: { start: i, end }, raw, spec: JSON.parse(lines.slice(i + 1, end).join('\n')), error: null });
      i = end;
    }
    return out;
  },
  get: () => ({ label: 'NumberBox', widgetClass: '' }),
  requireType: () => ({ valueKind: 'number', emptyValue: 0, validateValue() {},
    layout: { defaultSize: 'M', resizable: { width: true, height: false } } }),
  binding: spec => spec.field,
  source: fence,
  parse: raw => JSON.parse(raw.split('\n').slice(1, -1).join('\n')),
  settings: () => {},
  mount(wrap, { spec, value }) {
    const input = new El('input'); input.type = 'text'; input.value = String(value);
    input.selectionStart = input.selectionEnd = input.value.length;
    const controls = new El('div'); wrap.append(input, controls);
    return { controls, getValue: () => value, setValue() {}, setReadOnly() {}, destroy() {},focus:()=>input.focus() };
  },
};

new Function(readFileSync(new URL('../markdown_editor.js', import.meta.url), 'utf8'))();
const MarkdownEditor = globalThis.FRBMarkdownEditor;
const Flow=globalThis.FRBDocumentMarkdownFlow;
// Keep the actual host edit session and layout manager under test. The
// child CodeMirror DOM is an adapter double (real browser smoke separately).
MarkdownEditor.renderCell=(value)=>{const node=new El('span');node.textContent=value;return node;};
MarkdownEditor.prototype.mount=function(host){
  this.root=new El('div');host.append(this.root);
  const input=new El('textarea');this.root.append(input);
  const lines=()=>this._raw.split('\n');
  this.cm={getValue:()=>this._raw,getInputField:()=>input,
    lastLine:()=>lines().length-1,getLine:i=>lines()[i],setCursor(){},coordsChar:()=>({line:0,ch:0}),focus:()=>input.focus()};
};
MarkdownEditor.prototype.resize=function(){};
MarkdownEditor.prototype.destroy=function(){this.root?.remove();this.cm=null;};


function makeEditor(bodyLines) {
  let sync,editor;
  const cm = {
    lines: bodyLines.slice(),
    marks: [],
    markText(from, to, opts) {
      const mark = { from, to, replacedWith: opts.replacedWith, cleared: false,
        find: () => mark.cleared ? null : { from: mark.from, to: mark.to },
        clear: () => { mark.cleared = true; mark.replacedWith.remove(); }, changed() {} };
      cm.marks.push(mark);editor.root.append(mark.replacedWith);return mark;
    },
    getRange: (from, to) => cm.lines.slice(from.line, to.line + 1)
      .map((l, i, a) => i === 0 && a.length > 1 ? l.slice(from.ch) : i === a.length - 1 && a.length > 1 ? l.slice(0, to.ch) : a.length === 1 ? l.slice(from.ch, to.ch) : l).join('\n'),
    replaceRange(next, from, to) {
      const before = cm.lines[from.line].slice(0, from.ch), after = cm.lines[to.line].slice(to.ch);
      cm.lines.splice(from.line, to.line - from.line + 1, ...(before + next + after).split('\n'));sync();
    },
    getValue:()=>cm.lines.join('\n'),getInputField: () => cm.inputField,
    inputField: new El('textarea'),
  };
  const host = { read: () => 111, write() {}, subscribe: () => () => {}, check() {},
    provider: null, checkValueFor: () => null, itemDefinitionFor: () => null,
    formatDefinitions: null, onError() {}, itemDefinitions: {}, viewDefinitions: null, sizeDefinitions: null };
  editor = Object.create(MarkdownEditor.prototype);
  Object.assign(editor, { cm, options: { fieldComponentHost: host }, depth: 0,
    _mode: 'live-preview', _readonly: false, _enabled: true,
    _grids: [], _findWidgets: [], _fieldComponentMarks: [], root: new El('div') });
  document.body.append(editor.root);
  sync = () => { editor._findWidgets = []; return editor._syncFieldComponents(cm.lines, globalThis.FRBMarkdownCore.fenceInfo(cm.lines)); };
  return { cm, editor, sync };
}

const age = { type: 'number', dataPath: '$.data', field: 'age', caption: '年齢（Markdown）', size: 'L', break_after: true };
const amount = { type: 'number', dataPath: '$.data', field: 'amount', caption: '金額（Markdown）', size: 'M' };
const body = () => [...fence(age).split('\n'), '', ...fence(amount).split('\n')];

function keydown(entry, key) {
  const input = entry.wrap.querySelector('input');
  document.activeElement = input;
  const ev = { key, target: input, isComposing: false, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
  for (const l of entry.wrap.listeners.keydown || []) l.fn(ev);
}

test('consecutive Markdown fences form one layout flow, break_after wraps', () => {
  const { editor, sync } = makeEditor(body());
  sync();
  const [ageEntry, amountEntry] = editor._fieldComponentMarks;
  assert.equal(ageEntry.wrap.parentNode, amountEntry.wrap.parentNode);
  assert.equal(ageEntry.wrap.parentNode.classList.contains('frb-layout-flow'), true);
  // break_after on 年齢: a full-width spacer sits between the two.
  const kids = ageEntry.wrap.parentNode.children;
  assert.equal(kids.length, 3);
  assert.equal(kids[1].classList.contains('frb-layout-break'), true);
});

function send(host,key,extra={}){
  const event={key,isComposing:false,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){},...extra};
  for(const l of [...(host.listeners.keydown||[])])if(l.capture)l.fn(event);
}
test('field input is value editing, ArrowRight at end enters real document input',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  const entry=editor._fieldComponentMarks[0],initial=cm.getValue();
  const handle=entry.wrap.querySelector('.frb-layout-resize-handle');
  assert.equal(handle.tagName,'SPAN');assert.equal(handle.tabIndex,undefined);
  keydown(entry,'Delete');keydown(entry,'Enter');assert.equal(cm.getValue(),initial);
  keydown(entry,'ArrowRight');
  const child=editor._inlineEdit.editor;
  assert.equal(child instanceof MarkdownEditor,true);
  assert.equal(document.activeElement,child.cm.getInputField());
  assert.equal(editor._inlineEdit.host.classList.contains('frb-document-markdown-draft'),true);
  assert.equal(cm.getValue(),initial);
  editor.commitPendingEdits();assert.equal(cm.getValue(),initial);
});
test('empty boundary Delete clears break, Enter sets break, focus stays in document input',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  send(editor._inlineEdit.host,'Delete');
  assert.doesNotMatch(cm.getValue(),/break_after/);
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  send(editor._inlineEdit.host,'Enter');
  assert.match(cm.getValue(),/"break_after": true/);
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  editor.commitPendingEdits();assert.doesNotMatch(cm.getValue(),/frb-markdown-flow/);
});
test('ordinary source paragraphs between field fences keep separate groups',()=>{
  const lines=[...fence(age).split('\n'),'','文章','',...fence(amount).split('\n')];
  const {editor,sync}=makeEditor(lines);sync();
  const [a,b]=editor._fieldComponentMarks;assert.notEqual(a.wrap.parentNode,b.wrap.parentNode);
});
test('text, Enter and continued typing commit one independent Markdown run and retain neighbours',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  const child=editor._inlineEdit.editor;
  child._raw='あいう **強調**\n次の行\n';
  child._emit('change',child.getValue());
  assert.equal(cm.getValue().includes('次の行'),false,'source rewritten only at commit');
  editor.commitPendingEdits();
  const raw=cm.getValue();
  assert.doesNotMatch(raw,/"text_after"/);
  assert.ok(raw.includes(Flow.source('あいう **強調**\n次の行\n')));
  assert.ok(raw.includes(fence(age)));assert.ok(raw.includes(fence(amount)));
  const [a,run,b]=editor._fieldComponentMarks;
  assert.equal(run.flow,true);assert.equal(run.text,'あいう **強調**\n次の行\n');
  assert.equal(a.wrap.parentNode,run.wrap.parentNode);assert.equal(run.wrap.parentNode,b.wrap.parentNode);
  assert.equal(run.wrap.nextElementSibling.classList.contains('frb-layout-break'),true);
  editor._openFlowMarkdown(a);assert.equal(editor._inlineEdit.flowEntry,run);
  editor._inlineEdit.editor._raw='changed';editor.commitPendingEdits();
  assert.equal(Flow.scan(cm.lines,globalThis.FRBMarkdownCore.fenceInfo(cm.lines)).length,1);
  assert.ok(cm.getValue().includes('changed'));
  editor._openFlowMarkdown(editor._fieldComponentMarks[1]);editor._inlineEdit.editor._raw='';
  editor.commitPendingEdits();
  assert.doesNotMatch(cm.getValue(),/frb-markdown-flow/);
  assert.equal(editor._fieldComponentMarks.length,2);
});
test('legacy migration retains all characters, break and CRLF, unwrapping exports Markdown',()=>{
  const legacy={...age,text_after:' 円\n\n```js\nlet a=1\n```\n'};
  const raw=(fence(legacy)+'\n\n'+fence(amount)+'\n\nnormal').replace(/\n/g,'\r\n');
  const migrated=Flow.migrate(raw);
  assert.doesNotMatch(migrated,/"text_after"/);assert.ok(migrated.includes('normal'));
  const lines=migrated.replace(/\r\n/g,'\n').split('\n');
  const runs=Flow.scan(lines,globalThis.FRBMarkdownCore.fenceInfo(lines));
  assert.equal(runs.length,1);assert.equal(runs[0].text,legacy.text_after);assert.equal(runs[0].breakAfter,true);
  assert.equal(Flow.migrate(migrated),migrated);
  assert.ok(migrated.includes('\r\n'));assert.doesNotMatch(migrated.replace(/\r\n/g,''),/\n/);
  const exported=globalThis.FRBMarkdownExport.exportStandardMarkdown(migrated);
  assert.doesNotMatch(exported,/frb-markdown-flow/);assert.ok(exported.includes('let a=1'));
});
test('read-only run is non-editable and no focusable resize button is created',()=>{
  const {editor,sync}=makeEditor(body());editor._readonly=true;sync();
  assert.equal(editor._fieldComponentMarks[0].wrap.querySelector('.frb-layout-resize-handle'),null);
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);assert.equal(editor._inlineEdit,undefined);
});

test('initial legacy migration remaps unrelated document layout ranges',()=>{
  new Function(readFileSync(new URL('../document_layout.js', import.meta.url),'utf8'))();
  const raw=fence({...age,text_after:'本文\n次の行'})+'\n\n'+fence(amount)+'\n\n![image](x)';
  const start=raw.indexOf('![image]'),image=raw.slice(start);
  const store=new globalThis.FRBDocumentLayout.Store(undefined,raw);
  store.set('image',start,raw.length,image,{width:'120px'});
  const editor=new MarkdownEditor({value:raw,fieldComponentHost:{},documentLayout:store.snapshot()});
  const migrated=editor.getValue(),newStart=migrated.indexOf('![image]');
  assert.notEqual(newStart,start);
  assert.deepEqual(editor._layoutStore.get('image',newStart,migrated.length,image),{width:'120px'});
});

test('clicking passive Markdown preview edits the existing run rather than creating another',()=>{
  const {editor,cm,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('本文')).split('\n'));sync();
  const run=editor._fieldComponentMarks[1];
  for(const l of run.wrap.listeners.click)l.fn({target:{closest:()=>editor.root},clientX:10,clientY:10,preventDefault(){},stopPropagation(){}});
  assert.equal(editor._inlineEdit.flowEntry,run);
  assert.equal(editor._inlineEdit.editor.getValue(),'本文');
  editor._inlineEdit.editor._raw='改訂';editor.commitPendingEdits();
  assert.equal(Flow.scan(cm.lines,globalThis.FRBMarkdownCore.fenceInfo(cm.lines)).length,1);
  assert.ok(cm.getValue().includes('改訂'));
});
