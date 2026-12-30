import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createRequire} from 'node:module';

/* Markdown field components in one layout flow.
 * Regression (2026-12-20, real Trial document): 年齢（Markdown） and
 * 金額（Markdown） are components separated by a blank Markdown line.
 * Each component was its own CodeMirror block widget, so Delete behind
 * 年齢 could never join 金額 onto the line -- the blank line was the
 * real break and no break_after patch touched it. Consecutive field
 * components now form one frb-layout-flow group; break_after decides.
 * Identification (2026-12-30): '<!--number-box\n{JSON}\n-->' and
 * '<!--frb-markdown-flow ...\n本文\n-->'; a real comment is
 * '<!-- text -->' with a space after <!--. */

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
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(name, fn, capture) { (this.listeners[name] ??= []).push({ fn, capture: !!capture }); }
  dispatchEvent(ev) { for (const l of this.listeners[ev.type] || []) l.fn(ev); return true; }
  contains(el) { return el === this || this.children.some(c => c.contains?.(el)); }
  querySelectorAll(sel) { const hit=this.querySelector(sel); return hit?[hit]:[]; }
  querySelector(sel) {
    const match = el => sel.startsWith('.') ? el._classes.has(sel.slice(1))
      : el.tagName === sel.split(':')[0].toUpperCase();
    for (const c of this.children) { if (match(c)) return c; const hit = c.querySelector?.(sel); if (hit) return hit; }
    return null;
  }
  focus() { document.activeElement = this; }
  getBoundingClientRect() { return {left:0,right:300,top:0,bottom:100,width:300,height:100}; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
}

globalThis.document = { createElement: tag => new El(tag), activeElement: null, body: new El('body'),addEventListener(){},removeEventListener(){} };
globalThis.requestAnimationFrame = fn => fn();
globalThis.document.documentElement={};globalThis.window=globalThis;globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};
const CodeMirror=createRequire(import.meta.url)('../vendor/codemirror/codemirror.js');

new Function(readFileSync(new URL('../../component_layout_manager/component_layout_manager.js', import.meta.url), 'utf8'))();

new Function(readFileSync(new URL('../../markdown_core/markdown_core.js', import.meta.url), 'utf8'))();
Object.assign(globalThis.FRBMarkdownCore,{
  sourceButton:el=>el,sourceCopyButton:el=>el,
  componentControls:(...els)=>{const d=new El('div');d.append(...els);return d;}
});

const fence = spec => '<!--number-box\n' + JSON.stringify(spec, null, 2).replaceAll('-->', '--\\u003e') + '\n-->';
globalThis.FRBFieldRegistry = {
  scan(text, structure) {
    // Mock of the real registry scan: comment-marker blocks at column
    // 0, never inside an ordinary code fence or a real comment.
    const lines = text.split('\n'), out = [];
    let fenceOpen = null;
    for (let i = 0; i < lines.length; i++) {
      const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (fenceOpen) {
        if (mark && mark[1][0] === fenceOpen.char && mark[1].length >= fenceOpen.length && !mark[2].trim()) fenceOpen = null;
        continue;
      }
      if (mark && !(mark[1][0] === '`' && mark[2].includes('`'))) { fenceOpen = {char: mark[1][0], length: mark[1].length}; continue; }
      const isComment = lines[i].startsWith('<!-- ');
      if (!isComment && lines[i] !== '<!--number-box') continue;
      let end = i; while (end < lines.length && !lines[end].includes('-->')) end++;
      if (end >= lines.length) break;
      if (!isComment) {
        const raw = lines.slice(i, end + 1).join('\n');
        out.push({ block: { start: i, end, closed: true, type: 'component', name: 'number-box' }, raw,
          spec: JSON.parse(lines.slice(i + 1, end).join('\n')), error: null });
      }
      i = end;
    }
    return out;
  },
  get: () => ({ label: 'NumberBox', widgetClass: '' }),
  requireType: () => ({ valueKind: 'number', emptyValue: 0, validateValue() {},
    layout: { lineMode: 'single_line', defaultSize: 'M', resizable: { width: true, height: false } } }),
  binding: spec => spec.field,
  source: fence,
  parse: raw => JSON.parse(raw.slice(raw.indexOf('\n') + 1, raw.lastIndexOf('-->')).trim()),
  settings: () => {},
  mount(wrap, options) {
    const { spec, value } = options; wrap._mountOptions = options;
    const input = new El('input'); input.type = 'text'; input.value = String(value);
    input.selectionStart = input.selectionEnd = input.value.length;
    const controls = new El('div'); wrap.append(input, controls);
    return { controls, getValue: () => value, setValue() {}, setReadOnly() {}, destroy() {},focus:()=>input.focus() };
  },
};

new Function(readFileSync(new URL('../../comment_component/comment_component.js', import.meta.url), 'utf8'))();
new Function(readFileSync(new URL('../../layout_core/layout_core.js', import.meta.url), 'utf8'))();
new Function(readFileSync(new URL('../../box_component/box_component.js', import.meta.url), 'utf8'))();
const RealLayoutCore = globalThis.FRBLayoutCore;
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
    getCursor:()=>this._cursor||{line:lines().length-1,ch:lines().at(-1).length},getScrollerElement:()=>input,getScrollInfo:()=>({height:0,clientHeight:100,width:0,clientWidth:100,left:0,top:0}),
    historySize:()=>({undo:0,redo:0}),somethingSelected:()=>false,setCursor:(line,ch)=>{this._cursor=typeof line==='object'?line:{line,ch};},coordsChar:()=>({line:0,ch:0}),focus:()=>input.focus(),
    markText:(from,to,opts)=>{const mark={from,to,replacedWith:opts.replacedWith,cleared:false,
      find:()=>mark.cleared?null:{from:mark.from,to:mark.to},clear:()=>{mark.cleared=true;mark.replacedWith.remove();},changed(){}};
      this.root.append(mark.replacedWith);return mark;},
    getRange:(from,to)=>lines().slice(from.line,to.line+1).join('\n')};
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

test('consecutive Markdown components form one layout flow, break_after wraps', () => {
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
  const {cm,editor,sync}=makeEditor(body());sync();cm.operation=fn=>fn();
  cm.indexFromPos=q=>cm.lines.slice(0,q.line).reduce((n,l)=>n+l.length+1,0)+q.ch;
  cm.posFromIndex=i=>{let line=0;while(line<cm.lines.length&&i>cm.lines[line].length){i-=cm.lines[line].length+1;line++;}return{line,ch:i};};
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);
  send(editor._inlineEdit.host,'Delete');
  assert.doesNotMatch(cm.getValue(),/break_after/);
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  send(editor._inlineEdit.host,'Enter');
  assert.match(cm.getValue(),/"break_after": true/);
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  editor.commitPendingEdits();assert.doesNotMatch(cm.getValue(),/frb-markdown-flow/);
});
test('ordinary source paragraphs between field components keep separate groups',()=>{
  const lines=[...fence(age).split('\n'),'','文章','',...fence(amount).split('\n')];
  const {editor,sync}=makeEditor(lines);sync();
  const [a,b]=editor._fieldComponentMarks;assert.notEqual(a.wrap.parentNode,b.wrap.parentNode);
});
test('single-line text creates an independent Markdown object and Enter starts a document row',()=>{
  const {cm,editor,sync}=makeEditor(body());sync();cm.operation=fn=>fn();
  cm.indexFromPos=q=>cm.lines.slice(0,q.line).reduce((n,l)=>n+l.length+1,0)+q.ch;
  cm.posFromIndex=i=>{let line=0;while(line<cm.lines.length&&i>cm.lines[line].length){i-=cm.lines[line].length+1;line++;}return{line,ch:i};};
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
test('prose between controls is single-line fixed; existing newline text is not lost',()=>{
  const {cm,editor,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('既存',false,{mode:'multi_line',size:'M'})).split('\n'));sync();
  const run=editor._fieldComponentMarks[1];
  // A new draft after even a multi_line-declared run is single-line.
  editor._openFlowMarkdown(run,null,'after');
  assert.equal(editor._inlineEdit.editor.options.singleLine,true);
  editor._inlineEdit.editor._raw='あいう';
  editor.commitPendingEdits();
  const next=editor._fieldComponentMarks[2];
  assert.equal(next.mode,'single_line');assert.equal(next.text,'あいう');
  assert.ok(cm.getValue().includes('<!--frb-markdown-flow mode=single_line\nあいう\n-->'));
  // Enter in the single-line prose moves to the next document row.
  editor._openFlowMarkdown(next,null,'text-end');
  send(editor._inlineEdit.host,'Enter');
  assert.equal(editor._inlineEdit.flowSide,'after-break');
  editor.commitPendingEdits();
  // An existing run whose text really contains newlines still edits
  // as multi_line so nothing is lost, but no new multi_line is made.
  const m=makeEditor((fence(amount)+'\n\n'+Flow.source('一行目\n二行目',false,{mode:'multi_line'})).split('\n'));m.sync();
  m.editor._openFlowMarkdown(m.editor._fieldComponentMarks[1],null,'text-end');
  assert.equal(m.editor._inlineEdit.editor.options.singleLine,false);
  m.editor.commitPendingEdits();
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
  assert.deepEqual(runs.map(r=>[r.text,r.mode,r.size,r.breakAfter]),[['abc','single_line',undefined,true],['XYZ','single_line',undefined,false]]);
  assert.equal(editor._inlineEdit.editor.getValue(),'XYZ');
  editor.commitPendingEdits();
});
test('legacy mode/size tokens still parse, but new prose is single-line with no size',()=>{
  const raw=Flow.source('a',false,{mode:'multi_line',size:'L'});
  const lines=raw.split('\n'),runs=Flow.scan(lines,globalThis.FRBMarkdownCore.fenceInfo(lines));
  assert.equal(runs[0].mode,'multi_line');assert.equal(runs[0].size,'L');
  assert.equal(globalThis.FRBMarkdownExport.exportStandardMarkdown(raw),'a');
  assert.throws(()=>Flow.source('a\nb',false,{mode:'single_line'}),/単一行/);
  const old=Flow.source('a\nb'),oldLines=old.split('\n');
  assert.equal(Flow.scan(oldLines,globalThis.FRBMarkdownCore.fenceInfo(oldLines))[0].mode,'multi_line');
  assert.equal(Cursor.inheritedMode({mode:'multi_line'}),'single_line');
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
  editor._openFlowMarkdown(editor._fieldComponentMarks[0]);assert.equal(editor._inlineEdit??null,null);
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

test('prose run has no frame, no settings button, and auto width to the row end',()=>{
  const {editor,sync}=makeEditor((fence(amount)+'\n\n'+Flow.source('cccc',true,{mode:'single_line',size:'S'})+'\n\n'+fence(age)).split('\n'));sync();
  const run=editor._fieldComponentMarks[1];
  assert.equal(run.flow,true);
  /* Regression (2026-12-30 real machine): the frame remained
   * because the prose wrap carried frb-source-object, whose hover
   * outline outranked the prose no-frame CSS rule. Prose is plain
   * text, not a source object with hover controls. */
  assert.equal(run.wrap.classList.contains('frb-source-object'),false);
  assert.equal(run.wrap.classList.contains('frb-component-hover-host'),false);
  assert.equal(run.wrap.querySelector('button'),null);
  assert.equal(run.wrap.querySelector('.frb-component-controls'),null);
  assert.equal(run.wrap.querySelector('.frb-layout-resize-handle'),null);
  assert.equal(editor._flowSettings,undefined);
  assert.equal(run.wrap.style.flex,'1 1 120px');
  assert.equal(run.wrap.style.width,'auto');
  assert.equal(run.wrap.dataset.layoutSize,'AUTO');
  assert.equal(run.wrap.nextElementSibling.classList.contains('frb-layout-break'),true);
  const css=readFileSync(new URL('../markdown_editor.css',import.meta.url),'utf8');
  assert.match(css,/\.frb-document-markdown-run\{[^}]*flex:1 1 120px;[^}]*border:0;outline:none/);
  assert.match(css,/\.frb-document-markdown-run\.frb-flow-draft-has-text\{flex:1 1 120px\}/);
  assert.match(css,/\.frb-markdown-editor \.frb-document-markdown-run:not\(\.frb-document-object-selected\):is\(:hover,:focus-within\)\{outline:none;border:0;box-shadow:none\}/);
  assert.doesNotMatch(css,/\.frb-document-markdown-run:hover\{outline:1px/);
  assert.doesNotMatch(css,/frb-document-markdown-run>\.frb-component-controls/);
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
  const {cm,editor,sync}=makeEditor(body());sync();cm.operation=fn=>fn();
  cm.indexFromPos=q=>cm.lines.slice(0,q.line).reduce((n,l)=>n+l.length+1,0)+q.ch;
  cm.posFromIndex=i=>{let line=0;while(line<cm.lines.length&&i>cm.lines[line].length){i-=cm.lines[line].length+1;line++;}return{line,ch:i};};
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
  // Before-caret of a row-head object stands OUTSIDE the control:
  // 2px line at bounds.left-5, the same 3px gap as after-caret's
  // bounds.right+3. Clamping it inside the group put the line inside
  // the textbox/combobox frame (2026-12-30).
  send(host,'ArrowRight');assert.equal(editor._inlineEdit.host.style.left,'-5px');
  assert.equal(editor._inlineEdit.host.style.top,'74px');
  // Same outside rule after a full-width object: no clamp back
  // inside the frame at the group's right edge either.
  const full=new El('div');full.style={};full.dataset={};
  full.getBoundingClientRect=()=>rect(100,150,500,50);
  full.querySelector=()=>null;full.parentNode=group;
  const caretHost=new El('div');caretHost.style={};caretHost.dataset={};
  globalThis.FRBComponentLayoutManager.positionDocumentCaret(caretHost,full,'after');
  assert.equal(caretHost.style.left,'503px');
  globalThis.FRBComponentLayoutManager.positionDocumentCaret(caretHost,full,'before');
  assert.equal(caretHost.style.left,'-5px');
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
  const {cm,editor,sync}=makeEditor(body());sync();cm.operation=fn=>fn();
  cm.indexFromPos=q=>cm.lines.slice(0,q.line).reduce((n,l)=>n+l.length+1,0)+q.ch;
  cm.posFromIndex=i=>{let line=0;while(line<cm.lines.length&&i>cm.lines[line].length){i-=cm.lines[line].length+1;line++;}return{line,ch:i};};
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

test('clicking empty area of a document row puts the caret at that row right end',()=>{
  const third={type:'number',dataPath:'$.data',field:'other',caption:'その他',size:'M'};
  const lines=[...fence({...age,break_after:false}).split('\n'),'',
    ...fence({...amount,break_after:true}).split('\n'),'',
    ...fence(third).split('\n')];
  const {cm,editor,sync}=makeEditor(lines);sync();
  const [a,b,c]=editor._fieldComponentMarks;
  const container=a.wrap.parentNode;
  assert.equal(b.wrap.parentNode,container);assert.equal(c.wrap.parentNode,container);
  const rect=(top,left,right)=>()=>({top,bottom:top+50,left,right,width:right-left,height:50});
  a.wrap.getBoundingClientRect=rect(0,0,220);
  b.wrap.getBoundingClientRect=rect(0,232,452);
  c.wrap.getBoundingClientRect=rect(60,0,220);
  const click=(target,clientY)=>{
    let prevented=false;
    const ev={button:0,target,clientX:800,clientY,preventDefault(){prevented=true;},stopPropagation(){}};
    for(const l of [...(container.listeners.mousedown||[])])l.fn(ev);
    return prevented;
  };
  const initial=cm.getValue();
  // Empty area to the right of row 1: caret after its rightmost object.
  assert.equal(click(container,25),true);
  assert.equal(editor._inlineEdit.flowEntry,b);
  assert.equal(editor._inlineEdit.flowSide,'after');
  assert.equal(editor._inlineEdit.host.classList.contains('frb-flow-caret-overlay'),true);
  assert.equal(document.activeElement,editor._inlineEdit.editor.cm.getInputField());
  assert.equal(cm.getValue(),initial,'empty caret persists nothing');
  editor.commitPendingEdits();
  // Empty area of row 2 lands after that row's object, not row 1's.
  assert.equal(click(container,85),true);
  assert.equal(editor._inlineEdit.flowEntry,c);
  assert.equal(editor._inlineEdit.flowSide,'after');
  editor.commitPendingEdits();
  // A click on an object itself is not the empty-area gesture.
  assert.equal(click(b.wrap,25),false);
  assert.equal(editor._inlineEdit,null);
  // Retained container after a repaint still resolves current entries.
  sync();
  const retained=editor._fieldComponentMarks;
  retained[0].wrap.getBoundingClientRect=rect(0,0,220);
  retained[1].wrap.getBoundingClientRect=rect(0,232,452);
  retained[2].wrap.getBoundingClientRect=rect(60,0,220);
  assert.equal(click(retained[0].wrap.parentNode,25),true);
  assert.equal(editor._inlineEdit.flowEntry,retained[1]);
  editor.commitPendingEdits();assert.equal(cm.getValue(),initial);
});

test('vertical row target keeps goal column, object interior lands at its head',()=>{
  const L=globalThis.FRBComponentLayoutManager;
  const rects=[
    {left:0,right:220,top:0,bottom:50},{left:232,right:452,top:0,bottom:50},
    {left:0,right:220,top:60,bottom:110},
    {left:0,right:220,top:120,bottom:170},{left:232,right:452,top:120,bottom:170},
  ];
  // Directly below x=100 is inside the row-2 object: its head, not its right end.
  assert.deepEqual(L.verticalRowTarget(rects,{x:100,y:0},1),{index:2,side:'before',inside:true});
  // Past the short row's end: after its last object.
  assert.deepEqual(L.verticalRowTarget(rects,{x:800,y:0},1),{index:2,side:'after',inside:false,atRowEnd:true});
  // In the gap, the nearer edge wins.
  assert.deepEqual(L.verticalRowTarget(rects,{x:226,y:60},1),{index:3,side:'after',inside:false});
  assert.deepEqual(L.verticalRowTarget(rects,{x:230,y:60},1),{index:4,side:'before',inside:false});
  // Before the row start / no row in that direction.
  assert.deepEqual(L.verticalRowTarget(rects,{x:-10,y:60},-1),{index:0,side:'before',inside:false,atRowStart:true});
  assert.equal(L.verticalRowTarget(rects,{x:100,y:0},-1),null);
  assert.equal(L.verticalRowTarget(rects,{x:100,y:120},1),null);
  // Regression (2026-12-30, real Trial document): a tall component
  // row (caption + input, 72px) sits 4px above a short prose row
  // (cccc, 24px), then another tall row, then prose (ffff). The
  // tall row's bottom tolerance reached the prose caret, so the
  // current row was read as the component row above: Down from
  // cccc landed back on cccc, Up from ffff skipped the component
  // row and landed on cccc. Both must land on the component row
  // between them (index 3, its head).
  const trial=[
    {left:0,right:220,top:0,bottom:72},{left:232,right:300,top:0,bottom:24},
    {left:0,right:60,top:76,bottom:100},
    {left:0,right:380,top:104,bottom:176},{left:392,right:430,top:104,bottom:128},
    {left:0,right:60,top:180,bottom:204},
  ];
  assert.deepEqual(L.verticalRowTarget(trial,{x:10,y:78},1),{index:3,side:'before',inside:true});
  assert.deepEqual(L.verticalRowTarget(trial,{x:10,y:182},-1),{index:3,side:'before',inside:true});
  assert.deepEqual(L.verticalRowTarget(trial,{x:10,y:78},-1),{index:0,side:'before',inside:true});
  assert.equal(L.verticalRowTarget(trial,{x:10,y:182},1),null);
  // Prose interior keeps the column as a point; component interior is the head.
  const host=new El('div');host.getBoundingClientRect=()=>({left:100,top:0,right:100,bottom:24});
  const mk=(flow,left,right,top)=>({flow,wrap:Object.assign(new El('div'),{getBoundingClientRect:()=>({left,right,top,bottom:top+50})})});
  const entries=[mk(false,0,220,0),mk(true,0,220,60),mk(false,232,452,60)];
  assert.deepEqual(Cursor.vertical(entries,host,1,{x:100,y:0}),
    {index:1,side:'text-start',point:{x:100,y:70}});
  assert.deepEqual(Cursor.vertical(entries,host,1,{x:300,y:0}),{index:2,side:'before'});
});

test('ArrowUp/Down move between document rows at the goal column',()=>{
  const third={type:'number',dataPath:'$.data',field:'other',caption:'その他',size:'M',break_after:true};
  const fourth={type:'number',dataPath:'$.data',field:'fourth',caption:'四つ目',size:'M'};
  const lines=[...fence({...age,break_after:false}).split('\n'),'',
    ...fence({...amount,break_after:true}).split('\n'),'',
    ...fence(third).split('\n'),'',
    ...fence(fourth).split('\n')];
  const {cm,editor,sync}=makeEditor(lines);sync();
  const [a,b,c,d]=editor._fieldComponentMarks;
  const rect=(top,left,right)=>()=>({top,bottom:top+50,left,right,width:right-left,height:50});
  a.wrap.getBoundingClientRect=rect(0,0,220);
  b.wrap.getBoundingClientRect=rect(0,232,452);
  c.wrap.getBoundingClientRect=rect(60,0,220);
  d.wrap.getBoundingClientRect=rect(120,0,220);
  const initial=cm.getValue();
  const setHostRect=(top,left)=>{editor._inlineEdit.host.getBoundingClientRect=rect(top,left,left);};
  // Caret at x=100 on row 1; directly below is inside c, so land at c's head.
  editor._openFlowMarkdown(a,null,'after');setHostRect(0,100);
  send(editor._inlineEdit.host,'ArrowDown');
  assert.equal(editor._inlineEdit.flowEntry,c);
  assert.equal(editor._inlineEdit.flowSide,'before');
  // Goal column survives the short row: next Down is inside d, at its head.
  setHostRect(60,0);
  send(editor._inlineEdit.host,'ArrowDown');
  assert.equal(editor._inlineEdit.flowEntry,d);
  assert.equal(editor._inlineEdit.flowSide,'before');
  // And back up the same column.
  setHostRect(120,0);
  send(editor._inlineEdit.host,'ArrowUp');
  assert.equal(editor._inlineEdit.flowEntry,c);
  assert.equal(editor._inlineEdit.flowSide,'before');
  setHostRect(60,0);
  send(editor._inlineEdit.host,'ArrowUp');
  assert.equal(editor._inlineEdit.flowEntry,a);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  assert.equal(cm.getValue(),initial,'vertical movement persists nothing');
  // Layout bar Up/Down is row movement too, at the bar's column (b's right end).
  const handle=b.wrap.querySelector('.frb-layout-resize-handle');
  send(b.wrap,'ArrowDown',{target:handle});
  assert.equal(editor._inlineEdit.flowEntry,c);
  assert.equal(editor._inlineEdit.flowSide,'after');
  editor.commitPendingEdits();
  assert.equal(cm.getValue(),initial);
});

test('select-delete then Enter does not resurrect deleted prose (zombie cccc)',()=>{
  for(const breakAfter of [true,false]){
    const raw=[fence(amount),Flow.source('cccc',breakAfter,{mode:'single_line',size:'S'}),fence(age)].join('\n\n');
    const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
    const run=editor._fieldComponentMarks[1];
    assert.equal(run.text,'cccc');assert.equal(run.breakAfter,breakAfter);
    editor._openFlowMarkdown(run,null,'text-end');
    // Select-all + Delete inside the child editor: value empties,
    // but nothing is committed to the document source yet.
    editor._inlineEdit.editor._raw='';
    editor._inlineEdit.editor.cm.setCursor(0,0);
    send(editor._inlineEdit.host,'Enter',{target:editor._inlineEdit.editor.cm.getInputField()});
    assert.doesNotMatch(cm.getValue(),/cccc/,`breakAfter=${breakAfter}: deleted text must stay deleted after Enter`);
    const blank=editor._fieldComponentMarks[1];
    assert.equal(blank.flow,true);assert.equal(blank.text,'');assert.equal(blank.breakAfter,true);
    assert.equal(editor._inlineEdit.flowSide,'after-break');
    editor.commitPendingEdits();
    assert.doesNotMatch(cm.getValue(),/cccc/);
  }
});

test('ArrowDown leaves an originally-empty prose row; deleted-in-session still shifts',()=>{
  // Regression (2026-12-30, real Trial document): bbbb -> Down lands
  // on the blank row left after deleting cccc, but a second Down
  // stayed there. nav() applied the -1 index correction for "the
  // emptied object disappears on commit" even when the prose object
  // was empty from the start and unchanged, so commit rewrote
  // nothing yet the landing index was pulled back onto the blank
  // row itself. The correction must apply only when text was
  // actually deleted in this session (value==='' && original!=='').
  const rect=(top,left,right)=>()=>({top,bottom:top+50,left,right,width:right-left,height:50});
  {
    const raw=[Flow.source('bbbb',true,{mode:'single_line',size:'S'}),
      Flow.source('',true,{mode:'single_line',size:'S'}),fence(age)].join('\n\n');
    const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
    const [bbbb,blank,next]=editor._fieldComponentMarks;
    assert.equal(blank.flow,true);assert.equal(blank.text,'');
    bbbb.wrap.getBoundingClientRect=rect(0,232,300);
    blank.wrap.getBoundingClientRect=rect(60,0,60);
    next.wrap.getBoundingClientRect=rect(120,0,380);
    const initial=cm.getValue();
    editor._openFlowMarkdown(bbbb,null,'text-end');
    editor._inlineEdit.host.getBoundingClientRect=rect(0,10,10);
    send(editor._inlineEdit.host,'ArrowDown',{target:editor._inlineEdit.editor.cm.getInputField()});
    assert.equal(editor._inlineEdit.flowEntry,blank,'first Down lands on the blank row');
    editor._inlineEdit.host.getBoundingClientRect=rect(60,10,10);
    send(editor._inlineEdit.host,'ArrowDown',{target:editor._inlineEdit.editor.cm.getInputField()});
    assert.equal(editor._inlineEdit.flowEntry,next,'second Down leaves the blank row for the next component');
    assert.equal(editor._inlineEdit.flowSide,'before');
    editor.commitPendingEdits();
    assert.equal(cm.getValue(),initial,'vertical movement persists nothing');
  }
  {
    // Guard the other side: text deleted inside this session does
    // remove the object on commit, so the -1 correction is still
    // required or Down would overshoot the next component.
    const raw=[Flow.source('bbbb',true,{mode:'single_line',size:'S'}),
      Flow.source('cccc',true,{mode:'single_line',size:'S'}),fence(age)].join('\n\n');
    const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
    const [bbbb,cccc,next]=editor._fieldComponentMarks;
    bbbb.wrap.getBoundingClientRect=rect(0,232,300);
    cccc.wrap.getBoundingClientRect=rect(60,0,60);
    next.wrap.getBoundingClientRect=rect(120,0,380);
    editor._openFlowMarkdown(cccc,null,'text-end');
    editor._inlineEdit.editor._raw='';
    editor._inlineEdit.editor.cm.setCursor(0,0);
    editor._inlineEdit.host.getBoundingClientRect=rect(60,10,10);
    send(editor._inlineEdit.host,'ArrowDown',{target:editor._inlineEdit.editor.cm.getInputField()});
    assert.doesNotMatch(cm.getValue(),/cccc/,'deleted text stays deleted');
    assert.equal(editor._inlineEdit.flowEntry.spec?.field,'age','Down lands on the next component, not past it');
    editor.commitPendingEdits();
  }
});

function mousedown(container,event){
  const e={button:0,preventDefault(){},stopPropagation(){},...event};
  for(const l of [...(container.listeners.mousedown||[])])if(l.capture)l.fn(e);
  return e;
}

test('left margin click puts the caret before the control',()=>{
  const lines=[...fence({...age,break_after:false}).split('\n'),'',...fence(amount).split('\n')];
  const {cm,editor,sync}=makeEditor(lines);sync();
  const [a,b]=editor._fieldComponentMarks;
  const container=a.wrap.parentNode;
  const rect=(left,right)=>()=>({top:0,bottom:72,left,right,width:right-left,height:72});
  a.wrap.getBoundingClientRect=rect(10,230);
  b.wrap.getBoundingClientRect=rect(242,462);
  const initial=cm.getValue();
  // Gap right half: the left margin of the right control.
  mousedown(container,{target:container,clientX:240,clientY:36});
  assert.equal(editor._inlineEdit.flowEntry,b);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  // Gap left half: after the left control.
  mousedown(container,{target:container,clientX:232,clientY:36});
  assert.equal(editor._inlineEdit.flowEntry,a);
  assert.equal(editor._inlineEdit.flowSide,'after');
  editor.commitPendingEdits();
  // Left of the row-head control.
  mousedown(container,{target:container,clientX:2,clientY:36});
  assert.equal(editor._inlineEdit.flowEntry,a);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  // Frame inner left edge (caption edge) of the second control.
  const label=new El('label');b.wrap.append(label);
  mousedown(container,{target:label,clientX:246,clientY:10});
  assert.equal(editor._inlineEdit.flowEntry,b);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  // Caption body keeps caption direct edit: no document caret.
  mousedown(container,{target:label,clientX:290,clientY:10});
  assert.equal(editor._inlineEdit??null,null);
  // The input itself keeps its own click even at the left edge.
  const input=b.wrap.querySelector('input');
  mousedown(container,{target:input,clientX:244,clientY:50});
  assert.equal(editor._inlineEdit??null,null);
  assert.equal(cm.getValue(),initial,'margin clicks persist nothing');
});

test('left margin outside the row container puts the caret before the row-head control',()=>{
  // Real-machine regression (2026-12-30): the visible indent left of
  // a row-head control belongs to CodeMirror's line area, not the
  // row container, so the container-only handler never saw the
  // click and the caret never came before the control.
  const lines=[...fence({...age,break_after:false}).split('\n'),'',...fence(amount).split('\n')];
  const {cm,editor,sync}=makeEditor(lines);sync();
  const [a,b]=editor._fieldComponentMarks;
  const rect=(left,right)=>()=>({top:100,bottom:172,left,right,width:right-left,height:72});
  a.wrap.getBoundingClientRect=rect(60,280);
  b.wrap.getBoundingClientRect=rect(292,512);
  editor._bindDocumentRowMarginClick();
  const lineArea={tagName:'PRE',closest:sel=>sel==='.frb-markdown-editor'?editor.root:null};
  const initial=cm.getValue();
  // Indent click left of the row-head control, at caption height and
  // at control height: both land before it.
  mousedown(editor.root,{target:lineArea,clientX:30,clientY:110});
  assert.equal(editor._inlineEdit.flowEntry,a);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  mousedown(editor.root,{target:lineArea,clientX:55,clientY:150});
  assert.equal(editor._inlineEdit.flowEntry,a);
  assert.equal(editor._inlineEdit.flowSide,'before');
  editor.commitPendingEdits();
  // Right of the last object, outside the container: after it.
  mousedown(editor.root,{target:lineArea,clientX:600,clientY:150});
  assert.equal(editor._inlineEdit.flowEntry,b);
  assert.equal(editor._inlineEdit.flowSide,'after');
  editor.commitPendingEdits();
  // A click at a height with no object row is ordinary text: no caret.
  mousedown(editor.root,{target:lineArea,clientX:30,clientY:300});
  assert.equal(editor._inlineEdit??null,null);
  // A click far left of the row (gutter) does not grab the boundary.
  mousedown(editor.root,{target:lineArea,clientX:-200,clientY:150});
  assert.equal(editor._inlineEdit??null,null);
  assert.equal(cm.getValue(),initial,'margin clicks persist nothing');
});

test('Shift+Arrow selects objects; Delete/Backspace remove, Ctrl+C copies, paste inserts back',async()=>{
  const third={type:'number',dataPath:'$.data',field:'other',caption:'その他',size:'M'};
  const lines=[...fence({...age,break_after:false}).split('\n'),'',...fence(amount).split('\n'),'',...fence(third).split('\n')];
  const {cm,editor,sync}=makeEditor(lines);sync();
  const [a,b,c]=editor._fieldComponentMarks;
  const initial=cm.getValue();
  let copied=null;
  const navigatorDescriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async text=>{copied=text;}}}});
  try{
    // Caret before b, Shift+Right selects b as one unit.
    editor._openFlowMarkdown(b,null,'before');
    send(editor._inlineEdit.host,'ArrowRight',{shiftKey:true});
    assert.deepEqual(editor._inlineEdit.documentObjectSelection,{from:1,to:2});
    assert.equal(b.wrap.classList.contains('frb-document-object-selected'),true);
    assert.equal(a.wrap.classList.contains('frb-document-object-selected'),false);
    // Extend to c, shrink back to b.
    send(editor._inlineEdit.host,'ArrowRight',{shiftKey:true});
    assert.deepEqual(editor._inlineEdit.documentObjectSelection,{from:1,to:3});
    assert.equal(c.wrap.classList.contains('frb-document-object-selected'),true);
    send(editor._inlineEdit.host,'ArrowLeft',{shiftKey:true});
    assert.deepEqual(editor._inlineEdit.documentObjectSelection,{from:1,to:2});
    // Ctrl+C copies the object component source; selection survives.
    send(editor._inlineEdit.host,'c',{ctrlKey:true});
    await Promise.resolve();
    assert.match(copied,/<!--number-box/);
    assert.match(copied,/"field": "amount"/);
    assert.deepEqual(editor._inlineEdit.documentObjectSelection,{from:1,to:2});
    // Escape clears the selection, caret stays.
    send(editor._inlineEdit.host,'Escape');
    assert.equal(editor._inlineEdit.documentObjectSelection,null);
    assert.equal(b.wrap.classList.contains('frb-document-object-selected'),false);
    // Select b again and Delete it: only the component goes, a and c stay.
    send(editor._inlineEdit.host,'ArrowRight',{shiftKey:true});
    send(editor._inlineEdit.host,'Delete');
    assert.doesNotMatch(cm.getValue(),/"field": "amount"/);
    assert.match(cm.getValue(),/"field": "age"/);
    assert.match(cm.getValue(),/"field": "other"/);
    // Paste the copied component at the caret: it returns as an object.
    const host=editor._inlineEdit.host;
    const pasteEvent={clipboardData:{getData:()=>copied},preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}};
    for(const l of [...(host.listeners.paste||[])])if(l.capture)l.fn(pasteEvent);
    assert.match(cm.getValue(),/"field": "amount"/);
    assert.equal(editor._fieldComponentMarks.length,3);
    editor.commitPendingEdits();
    // Backspace with a selection removes it too (select from after).
    const last=editor._fieldComponentMarks.at(-1);
    editor._openFlowMarkdown(last,null,'after');
    send(editor._inlineEdit.host,'ArrowLeft',{shiftKey:true});
    assert.equal(last.wrap.classList.contains('frb-document-object-selected'),true);
    send(editor._inlineEdit.host,'Backspace');
    assert.doesNotMatch(cm.getValue(),/"field": "other"/);
    editor.commitPendingEdits();
    // Multi-object selection deletes in one transaction.
    const first=editor._fieldComponentMarks[0];
    editor._openFlowMarkdown(first,null,'before');
    send(editor._inlineEdit.host,'ArrowRight',{shiftKey:true});
    send(editor._inlineEdit.host,'ArrowRight',{shiftKey:true});
    send(editor._inlineEdit.host,'Delete');
    assert.equal(editor._fieldComponentMarks.length,0);
    editor.commitPendingEdits();
  }finally{
    if(navigatorDescriptor)Object.defineProperty(globalThis,'navigator',navigatorDescriptor);
    else delete globalThis.navigator;
  }
});

test('blank row Delete removes the row and lands before the next control; Backspace at its head removes it too',()=>{
  // Regression (2026-12-30, real Trial document): deleting a blank
  // row with Delete left the caret at the far end of the next row's
  // control instead of before it, and Backspace at the head of the
  // blank row could not delete the row at all (the empty prose
  // editor had no Backspace/Delete handling of its own: Delete only
  // cleared its break, Backspace fell through to the child editor).
  const raw=[fence(age),Flow.source('',true,{mode:'single_line',size:'S'}),fence(amount)].join('\n\n');
  {
    const {cm,editor,sync}=makeEditor(raw.split('\n'));sync();
    const blank=editor._fieldComponentMarks[1];
    assert.equal(blank.flow,true);assert.equal(blank.text,'');
    editor._openFlowMarkdown(blank,null,'text-start');
    send(editor._inlineEdit.host,'Delete');
    assert.deepEqual(editor._fieldComponentMarks.map(e=>e.spec?.field),['age','amount'],'blank row object is gone');
    assert.equal(editor._inlineEdit.flowEntry.spec.field,'amount');
    assert.equal(editor._inlineEdit.flowSide,'before','caret stands before the next control, not at its end');
    assert.match(cm.getValue(),/"break_after": true/,'previous row boundary survives');
    editor.commitPendingEdits();
  }
  {
    const {editor,sync}=makeEditor(raw.split('\n'));sync();
    const blank=editor._fieldComponentMarks[1];
    editor._openFlowMarkdown(blank,null,'text-start');
    send(editor._inlineEdit.host,'Backspace');
    assert.deepEqual(editor._fieldComponentMarks.map(e=>e.spec?.field),['age','amount'],'Backspace at the blank head deletes the row');
    assert.equal(editor._inlineEdit.flowEntry.spec.field,'age');
    assert.equal(editor._inlineEdit.flowSide,'after','caret returns to the end of the previous row');
    editor.commitPendingEdits();
  }
  {
    // Same landing from the empty document caret behind the blank row:
    // Delete there removes the blank object, so the caret must also
    // land before the next control, not after-break of the previous.
    const {editor,sync}=makeEditor(raw.split('\n'));sync();
    const blank=editor._fieldComponentMarks[1];
    editor._openFlowMarkdown(blank,null,'after');
    send(editor._inlineEdit.host,'Delete');
    assert.deepEqual(editor._fieldComponentMarks.map(e=>e.spec?.field),['age','amount']);
    assert.equal(editor._inlineEdit.flowEntry.spec.field,'amount');
    assert.equal(editor._inlineEdit.flowSide,'before');
    editor.commitPendingEdits();
  }
});
test('prose text does not shift when the cursor enters (no host line padding leak)',()=>{
  /* Regression (2026-12-30, real machine): the plain prose textbox's
   * text shifted slightly down when the cursor came into it. Cause:
   * generic_editor/editor.css padded the outer document's lines with
   * a descendant selector (.forge-document-body ... >.CodeMirror
   * .CodeMirror-lines{padding-top:4px}), which also matched the
   * nested compact child editor inside the prose run and outranked
   * the compact padding:0 rule -- measured dy=+4px, preview ->
   * editing, in a headless reproduction with the real CSS + CM. */
  const hostCss=readFileSync(new URL('../../generic_editor/editor.css',import.meta.url),'utf8');
  assert.doesNotMatch(hostCss,/>\.CodeMirror \.CodeMirror-lines\{padding-top/);
  assert.match(hostCss,/>\.CodeMirror>\.CodeMirror-scroll>\.CodeMirror-sizer>div>\.CodeMirror-lines\{padding-top:4px;\}/);
  const css=readFileSync(new URL('../markdown_editor.css',import.meta.url),'utf8');
  assert.match(css,/\.frb-markdown-editor \.frb-field-widget-group>\.frb-document-markdown-run>\.frb-markdown-compact>\.CodeMirror \.CodeMirror-lines\{padding:0\}/);
});
test('inserting a Box between components lands at the document caret, not the document head',()=>{
  // Regression (2026-12-30): with the document caret between two
  // controls, inserting an existing Markdown component (Box /
  // Fieldset) went to the head of the text. insertComponent always
  // appended at the last line and the context-menu target inside a
  // component group resolved to the group mark start, so neither
  // route knew the caret boundary between the controls.
  globalThis.FRBLayoutCore={templates:{box:'<box>\n本文\n</box>',fieldset:'<fieldset>\n本文\n</fieldset>'}};
  const {cm,editor,sync}=makeEditor(body());sync();cm.operation=fn=>fn();
  cm.indexFromPos=q=>cm.lines.slice(0,q.line).reduce((n,l)=>n+l.length+1,0)+q.ch;
  cm.posFromIndex=i=>{let line=0;while(line<cm.lines.length&&i>cm.lines[line].length){i-=cm.lines[line].length+1;line++;}return{line,ch:i};};
  editor._openFlowMarkdown(editor._fieldComponentMarks[0],null,'after');
  assert.equal(editor.insertComponent('box'),true);
  const value=cm.getValue();
  assert.ok(value.indexOf('<box>')>value.indexOf('"field": "age"'),'box after age');
  assert.ok(value.indexOf('<box>')<value.indexOf('"field": "amount"'),'box before amount, not at head or end');
  // Context-menu target inside the group: click geometry in the gap
  // after age must resolve to that boundary, not the group start.
  const {editor:e2,sync:s2}=makeEditor(body());s2();
  const [a,b]=e2._fieldComponentMarks;
  a.wrap.getBoundingClientRect=()=>({left:0,right:100,top:0,bottom:50,width:100,height:50});
  b.wrap.getBoundingClientRect=()=>({left:200,right:300,top:0,bottom:50,width:100,height:50});
  const container=a.wrap.parentNode;container.closest=sel=>sel==='.frb-field-widget-group'?container:null;
  const at=e2._groupInsertionPoint({clientX:120,clientY:25,target:container});
  assert.ok(at,'gap click resolves');
  assert.equal(at.line,a.range().to.line,'insertion at end of age component');
  assert.equal(at.ch,a.range().to.ch);
});

test('comment-marker identification: space is a comment, name is a component, old fences are code',()=>{
  const lines=['<!-- 本物のコメント -->','',...fence(age).split('\n'),'',
    ...Flow.source('cccc',true,{mode:'single_line'}).split('\n'),'',
    '```number-box','{}','```','','```frb-markdown-flow break-after','old','```'];
  const structure=globalThis.FRBMarkdownDocumentStructure(lines,{});
  assert.equal(new Set(structure.comments.values()).size,1);
  assert.deepEqual([...new Set(structure.components.values())].map(b=>b.name),['number-box','frb-markdown-flow']);
  // Old fence forms are ordinary code blocks, not objects.
  const {editor,sync}=makeEditor(lines);sync();
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.flow?'flow':e.spec.field),['age','flow']);
  assert.equal(Flow.scan(lines,globalThis.FRBMarkdownCore.fenceInfo(lines)).length,1);
});
test('flow text containing --> round-trips through source, scan and export',()=>{
  for(const text of ['a --> b','--&gt; そのまま','&gt; と &amp;gt;','-->']){
    const raw=Flow.source(text,true,{mode:'single_line'});
    assert.ok(!raw.split('\n').slice(1,-1).join('\n').includes('-->'),'source body must not close the block: '+raw);
    const runs=Flow.scan(raw.split('\n'),globalThis.FRBMarkdownCore.fenceInfo(raw.split('\n')));
    assert.equal(runs.length,1);assert.equal(runs[0].text,text);assert.equal(runs[0].breakAfter,true);
    assert.equal(globalThis.FRBMarkdownExport.exportStandardMarkdown(raw),text);
  }
  // Existing size= metadata still parses; new prose writes no size.
  const sized='<!--frb-markdown-flow break-after mode=single_line size=L\ncccc\n-->';
  const run=Flow.scan(sized.split('\n'),globalThis.FRBMarkdownCore.fenceInfo(sized.split('\n')))[0];
  assert.equal(run.size,'L');assert.equal(run.text,'cccc');
  assert.doesNotMatch(Flow.source('cccc',true,{mode:'single_line'}),/size=/);
});
test('component markers inside code fences and real comments are not objects',()=>{
  const raw=['```text',fence(age),Flow.source('cccc',false,{mode:'single_line'}),'```','',
    '<!-- 引用','<!--number-box','{}','-->','-->','',fence(amount)].join('\n');
  const lines=raw.split('\n');
  assert.deepEqual(Flow.scan(lines,globalThis.FRBMarkdownCore.fenceInfo(lines)),[]);
  const {editor,sync}=makeEditor(lines);sync();
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.spec?.field),['amount']);
});

/* Box as a parent (2026-12-30, Box-only challenge): pasting a
 * component tag inside <box>...</box> did nothing -- scan claimed
 * layout lines and the box preview was static prose. Now the box
 * preview mounts the control live, the segment editor is a field
 * surface, and the top level does not mount a second copy. */
test('box preview mounts a field component inside the box, prose beside it',()=>{
  globalThis.FRBLayoutCore=RealLayoutCore;
  const inBox={type:'number',dataPath:'$.data',field:'box_age',caption:'Box内年齢',size:'M'};
  const lines=['<box>','## 見出し','',...fence(inBox).split('\n'),'','あとの文章','</box>','',...fence(amount).split('\n')];
  const {cm,editor}=makeEditor(lines);
  const writes=[];editor.options.fieldComponentHost.write=(path,v,kind)=>writes.push([path,v,kind]);
  editor._marks=[];editor._classes=[];editor._grids=[];editor._boxFieldEntries=[];
  const structure=globalThis.FRBMarkdownDocumentStructure(cm.lines,{});
  const block=[...new Set(structure.layouts.values())][0];
  assert.equal(block.kind,'box');
  editor._layoutPreview(block,cm.lines);
  assert.equal(editor._boxFieldEntries.length,1,'one live control inside the box');
  const entry=editor._boxFieldEntries[0];
  assert.equal(entry.spec.field,'box_age');
  const input=entry.wrap.querySelector('input');
  assert.ok(input,'control input rendered in preview, not after a click');
  assert.equal(input.value,'111','host value shown');
  // Prose chunks flank the control in the same segment flow.
  const group=entry.wrap.parentNode;
  assert.equal(group.classList.contains('frb-box-field-group'),true);
  assert.deepEqual(group.children.map(c=>c.className.includes('frb-box-prose')?'prose':c.className.includes('frb-field-widget')?'control':'other'),
    ['prose','control','prose']);
  // Value write goes to the bound JSON through the host, source intact.
  entry.wrap._mountOptions.onChange(222);
  assert.deepEqual(writes,[['box_age',222,'number']]);
  assert.match(cm.getValue(),/<box>/);
  // Top-level sync must not mount a second copy of the box control.
  editor._findWidgets=[];
  editor._syncFieldComponents(cm.lines,structure);
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.spec?.field),['amount']);
  // Layout patch (bar double-click = break toggle) splices the spec
  // inside the box, tags and prose preserved.
  const handle=entry.wrap.querySelector('.frb-layout-resize-handle');
  assert.ok(handle,'layout bar inside box');
  for(const l of handle.listeners.dblclick||[])l.fn({preventDefault(){},stopPropagation(){}});
  const next=cm.getValue();
  assert.match(next,/<box>[\s\S]*"field": "box_age"[\s\S]*"break_after": true[\s\S]*<\/box>/);
  assert.match(next,/あとの文章/);
  // Disposal on repaint: subscriptions/adapters do not leak.
  let destroyed=0;entry.adapter.destroy=()=>destroyed++;
  editor._clearPaint();
  assert.equal(destroyed,1);
  assert.equal(editor._boxFieldEntries.length,0);
});

test('box segment editor is a field surface; fieldset segment is not',()=>{
  globalThis.FRBLayoutCore=RealLayoutCore;
  const inBox={type:'number',dataPath:'$.data',field:'box_age',caption:'Box内年齢',size:'M'};
  const lines=['<box>','まえの文章','',...fence(inBox).split('\n'),'</box>'];
  const {cm,editor}=makeEditor(lines);
  editor._marks=[];editor._classes=[];editor._grids=[];editor._boxFieldEntries=[];
  const structure=globalThis.FRBMarkdownDocumentStructure(cm.lines,{});
  editor._layoutPreview([...new Set(structure.layouts.values())][0],cm.lines);
  const entry=editor._boxFieldEntries[0];
  const prose=entry.wrap.parentNode.children.find(c=>c.classList.contains('frb-box-prose'));
  assert.ok(prose,'prose chunk is the segment-edit entrance');
  const click=prose.listeners.click?.[0]?.fn;
  assert.ok(click,'prose chunk bound to segment editor');
  click({type:'click',button:0,ctrlKey:false,metaKey:false,clientX:10,clientY:10,target:prose,
    preventDefault(){},stopPropagation(){}});
  const child=editor._inlineEdit?.editor;
  assert.ok(child,'segment editor opened');
  assert.equal(child.options.nestedFieldComponents,true,'box segment editor mounts field components');
  assert.equal(child.options.fieldComponentHost,editor.options.fieldComponentHost);
  // The child sync itself accepts the nested surface: the pasted tag
  // is already a live entry there, not literal marker text.
  child._findWidgets=[];child._fieldComponentMarks=[];
  const childLines=child._raw.split('\n');
  child._syncFieldComponents(childLines,globalThis.FRBMarkdownDocumentStructure(childLines,{}));
  assert.deepEqual(child._fieldComponentMarks.map(e=>e.spec?.field),['box_age']);
  editor.commitPendingEdits();
});

test('box inside row does not mount controls (box-only parent)',()=>{
  globalThis.FRBLayoutCore=RealLayoutCore;
  const inBox={type:'number',dataPath:'$.data',field:'box_age',caption:'Box内年齢',size:'M'};
  globalThis.FRBRowComponent={render(children){const n=document.createElement('span');n.append(...children);return n;}};
  const lines=['<row>','<box>',...fence(inBox).split('\n'),'</box>','</row>'];
  const {cm,editor}=makeEditor(lines);
  editor._marks=[];editor._classes=[];editor._grids=[];editor._boxFieldEntries=[];
  const structure=globalThis.FRBMarkdownDocumentStructure(cm.lines,{});
  editor._layoutPreview([...new Set(structure.layouts.values())][0],cm.lines);
  assert.equal(editor._boxFieldEntries.length,0);
});
