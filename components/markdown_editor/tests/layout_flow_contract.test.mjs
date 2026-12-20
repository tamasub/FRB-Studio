import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createRequire} from 'node:module';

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
globalThis.document.documentElement={};globalThis.window=globalThis;
const CodeMirror=createRequire(import.meta.url)('../vendor/codemirror/codemirror.js');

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
    layout: { lineMode: 'single_line', defaultSize: 'M', resizable: { width: true, height: false } } }),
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
const Cursor=globalThis.FRBDocumentCursorManager;
// Keep the actual host edit session and layout manager under test. The
// child CodeMirror DOM is an adapter double (real browser smoke separately).
MarkdownEditor.renderCell=(value)=>{const node=new El('span');node.textContent=value;return node;};
MarkdownEditor.prototype.mount=function(host){
  this.root=new El('div');host.append(this.root);
  const input=new El('textarea');this.root.append(input);
  const lines=()=>this._raw.split('\n');
  this.cm={getValue:()=>this._raw,getInputField:()=>input,
    lastLine:()=>lines().length-1,getLine:i=>lines()[i],
    getCursor:()=>this._cursor||{line:lines().length-1,ch:lines().at(-1).length},
    historySize:()=>({undo:0,redo:0}),somethingSelected:()=>false,setCursor:(line,ch)=>{this._cursor=typeof line==='object'?line:{line,ch};},coordsChar:()=>({line:0,ch:0}),focus:()=>input.focus()};
};
MarkdownEditor.prototype.resize=function(){};
MarkdownEditor.prototype.destroy=function(){this.root?.remove();this.cm=null;};


function makeEditor(bodyLines) {
  let sync,editor;
  const doc=new CodeMirror.Doc(bodyLines.join('\n'));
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
    replaceRange(next, from, to,origin) {
      doc.replaceRange(next,from,to,origin);cm.lines=doc.getValue().split('\n');sync();
    },
    undo(){doc.undo();cm.lines=doc.getValue().split('\n');sync();},
    redo(){doc.redo();cm.lines=doc.getValue().split('\n');sync();},
    historySize:()=>doc.historySize(),
    getCursor:()=>doc.getCursor(),
    setCursor:(line,ch)=>doc.setCursor(line,ch),
    focus:()=>cm.inputField.focus(),
    lastLine:()=>doc.lastLine(),getLine:i=>doc.getLine(i),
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
test('single-line text creates an independent Markdown object and Enter starts a document row',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  let child=editor._inlineEdit.editor;
  assert.equal(child.options.singleLine,true);
  child._raw='あいう **強調**';child.cm.setCursor(0,child._raw.length);
  child._emit('change',child.getValue());
  assert.equal(cm.getValue().includes('あいう'),false,'source rewritten only at commit');
  send(editor._inlineEdit.host,'Enter');
  assert.equal(editor._inlineEdit.flowSide,'after-break');
  assert.equal(editor._inlineEdit.editor.getValue(),'');
  editor._inlineEdit.editor._raw='次の行';editor.commitPendingEdits();
  const [a,run,run2,b]=editor._fieldComponentMarks;
  assert.equal(run.mode,'single_line');assert.equal(run.text,'あいう **強調**');assert.equal(run.breakAfter,true);
  assert.equal(run2.mode,'single_line');assert.equal(run2.text,'次の行');
  assert.equal(a.spec.break_after,undefined);
  assert.deepEqual(b.spec,amount);assert.doesNotMatch(cm.getValue(),/"text_after"/);
  assert.equal(run.wrap.nextElementSibling.classList.contains('frb-layout-break'),true);
  editor._openFlowMarkdown(run2,null,'text-end');editor._inlineEdit.editor._raw='changed';editor.commitPendingEdits();
  assert.equal(Flow.scan(cm.lines,globalThis.FRBMarkdownCore.fenceInfo(cm.lines)).length,2);
  assert.ok(cm.getValue().includes('changed'));
});
test('multiline mode inherits from the preceding object, persists and is independently editable',()=>{
  const {cm,editor,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('既存',false,{mode:'multi_line',size:'M'})).split('\n'));sync();
  let run=editor._fieldComponentMarks[1];
  assert.equal(run.mode,'multi_line');assert.equal(run.size,'M');
  editor._openFlowMarkdown(run,null,'after');
  assert.equal(editor._inlineEdit.editor.options.singleLine,false);
  editor._inlineEdit.editor._raw='あいう\n次の行';
  editor.commitPendingEdits();
  const next=editor._fieldComponentMarks[2];
  assert.equal(next.mode,'multi_line');assert.equal(next.text,'あいう\n次の行');
  assert.equal(next.breakAfter,false);
  assert.ok(cm.getValue().includes('mode=multi_line size=S'));
  editor._openFlowMarkdown(next,null,'text-end');editor._inlineEdit.editor._raw='';
  editor.commitPendingEdits();
  assert.equal(editor._fieldComponentMarks.length,2);
});
test('arrow navigation walks document gaps, not field inputs, without creating empty Markdown objects',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();const initial=cm.getValue();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  send(editor._inlineEdit.host,'ArrowRight');
  assert.equal(editor._inlineEdit.flowSide,'after-break');
  send(editor._inlineEdit.host,'ArrowRight');
  assert.equal(editor._inlineEdit.flowEntry.spec.field,'amount');
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  send(editor._inlineEdit.host,'ArrowLeft');
  assert.equal(editor._inlineEdit.flowEntry.spec.field,'age');
  assert.equal(editor._inlineEdit.flowSide,'after-break');
  send(editor._inlineEdit.host,'ArrowLeft');
  assert.equal(editor._inlineEdit.flowSide,'after');
  send(editor._inlineEdit.host,'ArrowLeft');
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  assert.equal(cm.getValue(),initial);
});
test('single-line Enter at an interior cursor splits text without losing content',()=>{
  const {cm,editor,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('abcXYZ',false,{mode:'single_line',size:'L'})).split('\n'));sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[1],null,'text-end');
  editor._inlineEdit.editor.cm.setCursor(0,3);
  send(editor._inlineEdit.host,'Enter');
  const runs=Flow.scan(cm.lines,globalThis.FRBMarkdownCore.fenceInfo(cm.lines));
  assert.deepEqual(runs.map(r=>[r.text,r.mode,r.size,r.breakAfter]),[['abc','single_line','L',true],['XYZ','single_line','L',false]]);
  assert.equal(editor._inlineEdit.editor.getValue(),'XYZ');
  editor.commitPendingEdits();
});
test('mode and width are properties of the run and retain legacy export',()=>{
  const raw=Flow.source('a',false,{mode:'multi_line',size:'L'});
  const lines=raw.split('\n'),runs=Flow.scan(lines,globalThis.FRBMarkdownCore.fenceInfo(lines));
  assert.equal(runs[0].mode,'multi_line');assert.equal(runs[0].size,'L');
  assert.equal(globalThis.FRBMarkdownExport.exportStandardMarkdown(raw),'a');
  assert.throws(()=>Flow.source('a\nb',false,{mode:'single_line'}),/単一行/);
  const old=Flow.source('a\nb'),oldLines=old.split('\n');
  assert.equal(Flow.scan(oldLines,globalThis.FRBMarkdownCore.fenceInfo(oldLines))[0].mode,'multi_line');
  assert.equal(Cursor.inheritedMode({mode:'multi_line'}),'multi_line');
  assert.equal(Cursor.inheritedMode({mode:'single_line'}),'single_line');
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
  for(const l of run.wrap.listeners.click)l.fn({target:{closest:selector=>selector==='.frb-markdown-editor'?editor.root:null},clientX:10,clientY:10,preventDefault(){},stopPropagation(){}});
  assert.equal(editor._inlineEdit.flowEntry,run);
  assert.equal(editor._inlineEdit.editor.getValue(),'本文');
  editor._inlineEdit.editor._raw='改訂';editor.commitPendingEdits();
  assert.equal(Flow.scan(cm.lines,globalThis.FRBMarkdownCore.fenceInfo(cm.lines)).length,1);
  assert.ok(cm.getValue().includes('改訂'));
});

test('Markdown run uses shared property grid and refuses lossy multiline to single-line conversion',()=>{
  const {cm,editor,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('a',false,{mode:'single_line',size:'M'})).split('\n'));sync();
  let fields,apply,error;
  globalThis.FRBPropertyGrid={dialog:(title,f,fn)=>{fields=f;apply=fn;}};
  editor.options.fieldComponentHost.onError=message=>{error=message;};
  editor._flowSettings(editor._fieldComponentMarks[1]);
  assert.equal(fields[0].value,'single_line');
  apply({mode:'multi_line'});
  assert.equal(editor._fieldComponentMarks[1].mode,'multi_line');
  assert.equal(editor._fieldComponentMarks[1].size,'M');
  editor._openFlowMarkdown(editor._fieldComponentMarks[1],null,'text-end');
  editor._inlineEdit.editor._raw='a\nb';editor.commitPendingEdits();
  const initial=cm.getValue();
  editor._flowSettings(editor._fieldComponentMarks[1]);apply({mode:'single_line'});
  assert.match(error,/改行/);assert.equal(cm.getValue(),initial);
  delete globalThis.FRBPropertyGrid;
});
test('row alignment uses the provided value anchor, not the label',()=>{
  const group=new El('div');document.body.append(group);
  const field=new El('div'),run=new El('div'),next=new El('div'),nextRun=new El('div');
  const box=(top,bottom,left=0,right=120)=>({top,bottom,left,right,height:bottom-top});
  group.getBoundingClientRect=()=>box(0,100,0,600);
  field.getBoundingClientRect=()=>box(0,55);
  const anchor=new El('div');anchor.getBoundingClientRect=()=>box(21,55);
  field.querySelector=()=>anchor;
  run.classList.add('frb-document-markdown-run');run.getBoundingClientRect=()=>box(Number(run.dataset.flowValueOffset||0),24+Number(run.dataset.flowValueOffset||0),140,260);
  next.getBoundingClientRect=()=>box(60,85);next.querySelector=()=>null;
  nextRun.classList.add('frb-document-markdown-run');nextRun.getBoundingClientRect=()=>box(60,84,140,260);
  group.append(field,run,next,nextRun);
  globalThis.FRBComponentLayoutManager.alignDocumentRows(group);
  assert.equal(run.style.marginTop,'26px');
  assert.equal(nextRun.dataset.flowValueOffset,undefined);
  group.remove();
});
test('repeat Enter creates a deliberate empty row, not newline text attached to a field',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'after-break');
  send(editor._inlineEdit.host,'Enter');
  const blank=editor._fieldComponentMarks[1];
  assert.equal(blank.flow,true);assert.equal(blank.text,'');assert.equal(blank.breakAfter,true);
  assert.equal(editor._inlineEdit.flowEntry,blank);
  send(editor._inlineEdit.host,'Backspace');
  assert.equal(editor._fieldComponentMarks[1].spec.field,'amount');
  editor.commitPendingEdits();
  assert.doesNotMatch(cm.getValue(),/"text_after"/);
});

test('empty cursor is an overlay; text promotes only the active draft into layout',()=>{
  const {editor,sync}=makeEditor(body());sync();
  const [a,b]=editor._fieldComponentMarks;
  editor._openFlowMarkdown(a,null,'before');
  let host=editor._inlineEdit.host;
  assert.equal(host.classList.contains('frb-flow-caret-overlay'),true);
  const css=readFileSync(new URL('../markdown_editor.css',import.meta.url),'utf8');
  assert.match(css,/\.frb-document-markdown-run\.frb-flow-caret-overlay\{position:absolute;/);
  send(host,'ArrowRight');host=editor._inlineEdit.host;
  assert.equal(host.classList.contains('frb-flow-caret-overlay'),true);
  assert.equal(editor._inlineEdit.flowEntry,a);
  const child=editor._inlineEdit.editor;
  child._raw='aaa';child._emit('change','aaa');
  assert.equal(host.classList.contains('frb-flow-caret-overlay'),false);
  assert.equal(host.classList.contains('frb-flow-draft-has-text'),true);
  child._raw='';child._emit('change','');
  assert.equal(host.classList.contains('frb-flow-caret-overlay'),true);
  assert.equal(b.wrap.parentNode,a.wrap.parentNode);
  editor.commitPendingEdits();
});
test('overlay uses value anchor and avoids changing other fields position or width',()=>{
  const {editor,sync}=makeEditor(body());sync();
  const [a,b]=editor._fieldComponentMarks,group=a.wrap.parentNode;
  const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
  group.getBoundingClientRect=()=>rect(100,100,500,120);
  a.wrap.getBoundingClientRect=()=>rect(100,100,220,50);
  b.wrap.getBoundingClientRect=()=>rect(100,150,220,50);
  const anchor={getBoundingClientRect:()=>rect(100,121,220,29)};
  a.wrap.querySelector=selector=>selector==='[data-frb-flow-value-anchor]'?anchor:null;
  b.wrap.querySelector=selector=>selector==='[data-frb-flow-value-anchor]'?{getBoundingClientRect:()=>rect(100,171,220,29)}:null;
  const sizeA=a.wrap.style.width,sizeB=b.wrap.style.width;
  editor._openFlowMarkdown(a,null,'after');
  const host=editor._inlineEdit.host;
  assert.equal(host.style.left,'223px');assert.equal(host.style.top,'24px');
  assert.equal(a.wrap.style.width,sizeA);assert.equal(b.wrap.style.width,sizeB);
  send(host,'ArrowRight');assert.equal(editor._inlineEdit.host.style.left,'-5px');
  assert.equal(editor._inlineEdit.host.style.top,'74px');
  editor.commitPendingEdits();
});
test('deletion rule distinguishes object from break on each side',()=>{
  const entries=[{spec:{break_after:true}},{spec:{}},{flow:true,text:'abc',breakAfter:false}];
  assert.deepEqual(Cursor.deletion(entries,0,'after','Backspace'),{kind:'object',index:0});
  assert.deepEqual(Cursor.deletion(entries,0,'after','Delete'),{kind:'break',index:0});
  assert.deepEqual(Cursor.deletion(entries,0,'after-break','Backspace'),{kind:'break',index:0});
  assert.deepEqual(Cursor.deletion(entries,0,'after-break','Delete'),{kind:'object',index:1});
  assert.deepEqual(Cursor.deletion(entries,2,'before','Delete'),{kind:'object',index:2});
});
test('Delete removes adjacent component only; Ctrl+Z from empty caret uses actual CodeMirror.Doc history; redo is separate',()=>{
  const raw=[fence({...age,break_after:false}),Flow.source('aaa',false,{mode:'single_line',size:'S'}),fence(amount)].join('\n\n');
  const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
  let writes=0;editor.options.fieldComponentHost.write=()=>{writes++;};
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'after');
  send(editor._inlineEdit.host,'Delete'); // only the Markdown object on the right
  assert.equal(editor._fieldComponentMarks.length,2);
  assert.equal(editor._fieldComponentMarks[1].spec.field,'amount');
  assert.equal(cm.getValue().includes('aaa'),false);
  assert.equal(cm.historySize().undo,1);
  send(editor._inlineEdit.host,'Delete'); // now the field on the right
  assert.equal(editor._fieldComponentMarks.length,1);
  assert.equal(cm.historySize().undo,2);
  send(editor._inlineEdit.host,'z',{ctrlKey:true});
  assert.equal(editor._fieldComponentMarks[1].spec.field,'amount');
  assert.equal(cm.historySize().undo,1);
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  send(editor._inlineEdit.host,'z',{ctrlKey:true});
  assert.equal(cm.getValue(),raw);assert.equal(writes,0);
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  send(editor._inlineEdit.host,'z',{ctrlKey:true,shiftKey:true});
  assert.equal(editor._fieldComponentMarks.length,2);
  assert.equal(editor._fieldComponentMarks[1].spec.field,'amount');
});
test('Backspace removes left component and retains a row boundary when the preceding row survives',()=>{
  const raw=[fence({...age,break_after:false}),fence({...amount,break_after:true}),Flow.source('次行')].join('\n\n');
  const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[1],null,'after');
  send(editor._inlineEdit.host,'Backspace');
  assert.equal(editor._fieldComponentMarks.length,2);
  assert.equal(editor._fieldComponentMarks[0].spec.break_after,true);
  assert.equal(editor._fieldComponentMarks[1].text,'次行');
  assert.equal(cm.historySize().undo,1);
  send(editor._inlineEdit.host,'z',{ctrlKey:true});
  assert.equal(cm.getValue(),raw);
});
test('first-object Delete and last-object Backspace retain surrounding normal Markdown',()=>{
  const raw=['前文',fence(amount),'後文'].join('\n\n');
  const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'before');
  send(editor._inlineEdit.host,'Delete');
  assert.equal(editor._fieldComponentMarks.length,0);
  assert.equal(cm.getValue(),'前文\n\n\n\n後文');
  cm.undo();assert.equal(cm.getValue(),raw);
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'after');
  send(editor._inlineEdit.host,'Backspace');
  assert.equal(editor._fieldComponentMarks.length,0);
  cm.undo();assert.equal(cm.getValue(),raw);
});
test('Ctrl+Z inside modified Markdown content remains native local text undo',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'after');
  editor._inlineEdit.editor._raw='aaa';
  editor._inlineEdit.editor.cm.historySize=()=>({undo:1,redo:0});
  let prevented=false;
  send(editor._inlineEdit.host,'z',{ctrlKey:true,preventDefault(){prevented=true;}});
  assert.equal(prevented,false);assert.equal(editor._inlineEdit.editor.getValue(),'aaa');
  assert.equal(cm.historySize().undo,0);
});
test('rendered atomic component uses the same deletion history, with properties excluded',()=>{
  const {cm,editor}=makeEditor(['前文','| A |','| --- |','| 1 |','後文']);
  const table={mark:{find:()=>({from:{line:1,ch:0},to:{line:3,ch:5}})},raw:'| A |\n| --- |\n| 1 |',block:{},wrap:new El('div')};
  editor._findWidgets=[{...table,block:{properties:[]}}];
  assert.equal(editor._deleteAtomicAtCursor({line:1,ch:0},'Delete'),false);
  editor._findWidgets=[table];
  assert.equal(editor._deleteAtomicAtCursor({line:1,ch:0},'Delete'),true);
  assert.equal(cm.getValue(),'前文\n\n後文');
  cm.undo();assert.equal(cm.getValue(),'前文\n| A |\n| --- |\n| 1 |\n後文');
});
test('Form arrows step adjacent handles, Shift+arrows resize, text selection remains native',()=>{
  const L=globalThis.FRBComponentLayoutManager,flow=new El('div');flow.className='frb-layout-flow';document.body.append(flow);
  const fields=[0,1,2].map(i=>{
    const wrap=new El('div'),input=new El('input'),patches=[];input.type='text';input.value='111';input.selectionStart=input.selectionEnd=3;
    wrap.getBoundingClientRect=()=>({top:i===2?55:0,left:i===1?240:0,right:i===1?460:220,height:50,bottom:i===2?105:50});
    flow.append(wrap);wrap.append(input);
    L.bind(wrap,{spec:{size:'M'},onLayout:p=>patches.push(p)});
    return {wrap,input,patches,handle:wrap.querySelector('.frb-layout-form-handle')};
  });
  const press=(field,target,key,shiftKey=false)=>send(field.wrap,key,{target,shiftKey});
  press(fields[0],fields[0].input,'ArrowRight');
  assert.equal(document.activeElement,fields[0].handle);
  press(fields[0],fields[0].handle,'ArrowRight');
  assert.equal(document.activeElement,fields[1].handle);
  assert.equal(fields[0].patches.length,0);
  press(fields[1],fields[1].handle,'ArrowLeft',true);
  assert.deepEqual(fields[1].patches,[{size:'S'}]);
  assert.equal(document.activeElement,fields[1].handle);
  press(fields[1],fields[1].handle,'ArrowDown');
  assert.equal(document.activeElement,fields[2].handle);
  press(fields[2],fields[2].handle,'ArrowUp');
  assert.equal(document.activeElement,fields[0].handle);
  press(fields[0],fields[0].handle,'ArrowLeft');
  assert.equal(fields[0].handle.dataset.formCursorSide,'before');
  press(fields[0],fields[0].handle,'ArrowRight');
  assert.equal(fields[0].handle.dataset.formCursorSide,'after');
  document.activeElement=fields[0].input;
  press(fields[0],fields[0].input,'ArrowLeft',true);
  assert.equal(document.activeElement,fields[0].input);
  assert.equal(fields[0].patches.length,0);
  flow.remove();
});
