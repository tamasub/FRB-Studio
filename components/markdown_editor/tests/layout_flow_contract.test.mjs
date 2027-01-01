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
  closest(sel) { let el = this;
    while (el) { if (sel.startsWith('.') ? el._classes?.has(sel.slice(1))
      : el.tagName === sel.toUpperCase()) return el; el = el.parentNode; }
    return null; }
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
  Object.assign(editor, { cm, _raw: bodyLines.join('\n'),
    options: { fieldComponentHost: host }, depth: 0,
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
  /* The head keeps the run's width; the split tail is a new run
   * and starts auto (no size token). */
  assert.deepEqual(runs.map(r=>[r.text,r.mode,r.size,r.breakAfter]),[['abc','single_line','L',true],['XYZ','single_line',undefined,false]]);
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

test('prose run has no frame, no settings button, and a size token fixes its width',()=>{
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
  /* The width bar is the one affordance prose gained
   * (2026-12-31): size=S in the source is honoured now, so the
   * run is 120px instead of stretching to the row end. Still no
   * frame, no settings button, no controls cluster. */
  assert.ok(run.wrap.querySelector('.frb-layout-resize-handle'));
  assert.equal(editor._flowSettings,undefined);
  assert.equal(run.wrap.style.flex,'0 0 120px');
  assert.equal(run.wrap.style.width,'120px');
  assert.equal(run.wrap.dataset.layoutSize,'S');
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
  // The real comment is a document object too (2026-12-31).
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.comment?'comment':e.flow?'flow':e.spec.field),['comment','age','flow']);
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
  // The quoting comment itself is one comment object; the marker
  // inside it is not a component.
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.comment?'comment':e.spec?.field),['comment','amount']);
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
  // Top-level sync mounts the box as a flow object plus the outside
  // control; the box control is not a second top-level copy.
  editor._findWidgets=[];
  editor._syncFieldComponents(cm.lines,structure);
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.box?'box':e.spec?.field),
    ['box','amount']);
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

test('box segment editor is a field surface with whole-body access',()=>{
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
  assert.equal(child.options.fieldComponentBody(),cm.getValue(),
    'menu field names are judged against the whole document');
  // The child sync itself accepts the nested surface: the pasted tag
  // is already a live entry there, not literal marker text.
  child._findWidgets=[];child._fieldComponentMarks=[];
  const childLines=child._raw.split('\n');
  child._syncFieldComponents(childLines,globalThis.FRBMarkdownDocumentStructure(childLines,{}));
  assert.deepEqual(child._fieldComponentMarks.map(e=>e.spec?.field),['box_age']);
  editor.commitPendingEdits();
});

test('box inside box mounts controls (frames nest)',()=>{
  globalThis.FRBLayoutCore=RealLayoutCore;
  const inBox={type:'number',dataPath:'$.data',field:'box_age',caption:'Box内年齢',size:'M'};
  const lines=['<box>','<box size=L>',...fence(inBox).split('\n'),'</box>','</box>'];
  const {cm,editor}=makeEditor(lines);
  editor._marks=[];editor._classes=[];editor._grids=[];editor._boxFieldEntries=[];editor._boxSurfaces=[];
  const structure=globalThis.FRBMarkdownDocumentStructure(cm.lines,{});
  editor._layoutPreview([...new Set(structure.layouts.values())][0],cm.lines);
  assert.equal(editor._boxFieldEntries.length,1,'box>box control is live');
  assert.equal(editor._boxFieldEntries[0].surface.kind,'box');
  editor._findWidgets=[];
  editor._syncFieldComponents(cm.lines,structure);
  assert.deepEqual(editor._fieldComponentMarks.map(e=>e.box?'box':e.spec?.field),
    ['box'],'outer box is the top-level object, inner control not duplicated');
});

/* Document surface commonisation (2026-12-30): the box segment is
 * a surface like the Body, so the same caret/prose-object code
 * runs inside <box>. The harness cm.replaceRange only syncs the
 * top level, so repaint the box preview after each write to
 * simulate the real paint that rebuilds box entries. */
function makeBoxEditor(lines) {
  globalThis.FRBLayoutCore = RealLayoutCore;
  const { cm, editor, sync } = makeEditor(lines);
  editor._marks = []; editor._classes = []; editor._grids = [];
  editor._boxFieldEntries = []; editor._boxSurfaces = [];
  const paintBox = () => {
    editor._clearPaint();
    const structure = globalThis.FRBMarkdownDocumentStructure(cm.lines, {});
    const block = [...new Set(structure.layouts.values())]
      .find(b => b.kind === 'box');
    if (block) editor._layoutPreview(block, cm.lines);
  };
  const replaceRange = cm.replaceRange.bind(cm);
  cm.replaceRange = (...args) => { replaceRange(...args); paintBox(); };
  paintBox();
  const entries = () => editor._boxSurfaces[0]?.currentEntries || [];
  return { cm, editor, sync, entries, paintBox };
}
const boxAge = { type: 'number', dataPath: '$.data', field: 'box_age', caption: 'Box内年齢', size: 'M', break_after: true };
const boxAmount = { type: 'number', dataPath: '$.data', field: 'box_amount', caption: 'Box内金額', size: 'M' };
const boxLines = () => ['<box>', '## 見出し', '', ...fence(boxAge).split('\n'), '',
  ...fence(boxAmount).split('\n'), '', 'あとの文章', '</box>'];

test('box caret: boundary arrow and empty click open it, typing inserts prose between controls', () => {
  const { cm, editor, entries } = makeBoxEditor(boxLines());
  assert.deepEqual(entries().map(e => e.spec?.field), ['box_age', 'box_amount']);
  assert.equal(entries()[0].surface.kind, 'box');
  assert.equal(entries()[0].groupKey, entries()[1].groupKey, 'blank-gap controls are one group');
  // ArrowRight at the input end crosses to the document caret
  // inside the box (after the break), not to the next control.
  keydown(entries()[0], 'ArrowRight');
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_age');
  assert.equal(editor._inlineEdit.flowSide, 'after-break');
  assert.equal(editor._inlineEdit.host.parentNode.classList.contains('frb-box-field-group'), true);
  assert.equal(editor._inlineEdit.host.classList.contains('frb-flow-caret-overlay'), true);
  // Typing there starts a prose object between the controls.
  editor._inlineEdit.editor._raw = 'あいだの文字';
  editor.commitPendingEdits();
  const value = cm.getValue();
  assert.ok(value.indexOf('あいだの文字') > value.indexOf('"field": "box_age"'));
  assert.ok(value.indexOf('あいだの文字') < value.indexOf('"field": "box_amount"'));
  assert.match(value, /## 見出し/);
  assert.match(value, /あとの文章/);
  assert.deepEqual(entries().map(e => e.flow ? 'flow:' + e.text : e.spec.field),
    ['box_age', 'flow:あいだの文字', 'box_amount']);
  // Empty-area click at the row right end lands after the last object.
  const container = entries()[0].wrap.parentNode;
  const click = (target, clientX, clientY = 25) => {
    let prevented = false;
    const ev = { button: 0, target, clientX, clientY,
      preventDefault() { prevented = true; }, stopPropagation() {} };
    for (const l of [...(container.listeners.mousedown || [])]) l.fn(ev);
    return prevented;
  };
  assert.equal(click(container, 800), true);
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_amount');
  assert.equal(editor._inlineEdit.flowSide, 'after');
  editor.commitPendingEdits();
  // Left-edge click on the first control lands before it.
  assert.equal(click(entries()[0].wrap, 4), true);
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_age');
  assert.equal(editor._inlineEdit.flowSide, 'before');
  editor.commitPendingEdits();
  assert.equal(cm.getValue(), value, 'empty caret persists nothing');
});

test('box caret: Enter makes a blank row, Delete/Backspace remove objects inside the box', () => {
  const noBreak = { ...boxAge, break_after: undefined };
  delete noBreak.break_after;
  const lines = () => ['<box>', ...fence(noBreak).split('\n'), '',
    ...fence(boxAmount).split('\n'), '</box>'];
  {
    const { cm, editor, entries } = makeBoxEditor(lines());
    editor._openFlowMarkdown(entries()[0], null, 'after');
    send(editor._inlineEdit.host, 'Enter');
    assert.match(cm.getValue(), /"break_after": true/, 'Enter sets the break inside the box');
    assert.equal(editor._inlineEdit.flowSide, 'after-break');
    send(editor._inlineEdit.host, 'Enter');
    assert.ok(entries().some(e => e.flow && e.text === ''), 'second Enter makes a blank row object');
    editor._inlineEdit.editor._raw = '次の行';
    editor.commitPendingEdits();
    assert.ok(entries().some(e => e.flow && e.text === '次の行'));
    assert.ok(cm.getValue().indexOf('次の行') < cm.getValue().indexOf('</box>'));
  }
  {
    // Delete at the caret after the first control removes the second.
    const { cm, editor, entries } = makeBoxEditor(lines());
    editor._openFlowMarkdown(entries()[0], null, 'after');
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /"field": "box_amount"/);
    assert.match(cm.getValue(), /"field": "box_age"/);
    editor.commitPendingEdits();
  }
  {
    // Backspace before the second control removes the first.
    const { cm, editor, entries } = makeBoxEditor(lines());
    editor._openFlowMarkdown(entries()[1], null, 'before');
    send(editor._inlineEdit.host, 'Backspace');
    assert.doesNotMatch(cm.getValue(), /"field": "box_age"/);
    assert.match(cm.getValue(), /"field": "box_amount"/);
    editor.commitPendingEdits();
  }
});

test('box caret: Shift+Arrow selects objects; copy, delete and paste stay inside the box', async () => {
  const { cm, editor, entries } = makeBoxEditor(boxLines());
  let copied = null;
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator',
    { configurable: true, value: { clipboard: { writeText: async text => { copied = text; } } } });
  try {
    editor._openFlowMarkdown(entries()[1], null, 'before');
    send(editor._inlineEdit.host, 'ArrowRight', { shiftKey: true });
    assert.equal(entries()[1].wrap.classList.contains('frb-document-object-selected'), true);
    send(editor._inlineEdit.host, 'c', { ctrlKey: true });
    await Promise.resolve();
    assert.match(copied, /"field": "box_amount"/);
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /"field": "box_amount"/);
    assert.match(cm.getValue(), /あとの文章/, 'prose chunk survives object deletion');
    const host = editor._inlineEdit.host;
    const pasteEvent = { clipboardData: { getData: () => copied },
      preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
    for (const l of [...(host.listeners.paste || [])]) if (l.capture) l.fn(pasteEvent);
    assert.match(cm.getValue(), /<box>[\s\S]*"field": "box_amount"[\s\S]*<\/box>/);
    assert.deepEqual(entries().map(e => e.spec?.field), ['box_age', 'box_amount']);
    editor.commitPendingEdits();
  } finally {
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    else delete globalThis.navigator;
  }
});

test('Shift+Up/Down and drag from the document caret select whole object rows', () => {
  /* Regression (2026-12-31, real Trial document): the empty document
   * caret stood below a control and above the prose object
   * '1111111111111111111111' (a blank prose row between them), and
   * neither dragging down from the caret nor Shift+Down selected
   * the prose row, so it could not be deleted as an object.
   * Shift+Left/Right object selection existed; the vertical row
   * direction and the pointer drag did not. A blank row is one row:
   * the first Shift+Down selects it, the second reaches the prose
   * row below, exactly as Shift+Down crosses a blank text line. */
  const ones = '1111111111111111111111';
  const raw = [fence(age), Flow.source('', true, { mode: 'single_line' }),
    Flow.source(ones, true, { mode: 'single_line' }),
    Flow.source('', true, { mode: 'single_line' }), fence(amount)].join('\n\n');
  const tops = [0, 78, 108, 138, 168];
  const place = entries => entries.forEach((entry, i) => {
    entry.wrap.getBoundingClientRect = () => ({
      top: tops[i], bottom: tops[i] + (i === 0 || i === 4 ? 72 : 24),
      left: 60, right: i === 0 || i === 4 ? 280 : 400,
      width: 220, height: i === 0 || i === 4 ? 72 : 24 });
  });
  const pointer = (editor, type, event) => {
    const e = { button: 0, buttons: type === 'mouseup' ? 0 : 1,
      preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, ...event };
    for (const l of [...(editor.root.listeners[type] || [])]) if (l.capture) l.fn(e);
    return e;
  };
  {
    // Shift+Down from below the control: blank row, then the prose
    // row; Shift+Up shrinks back; Delete removes the selected rows.
    const { cm, editor, sync } = makeEditor(raw.split('\n')); sync();
    place(editor._fieldComponentMarks);
    const [control, blank, prose] = editor._fieldComponentMarks;
    assert.equal(prose.text, ones);
    editor._openFlowMarkdown(control, null, 'after-break');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 2 },
      'first Shift+Down selects the blank row under the caret');
    assert.equal(blank.wrap.classList.contains('frb-document-object-selected'), true);
    assert.equal(prose.wrap.classList.contains('frb-document-object-selected'), false);
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 },
      'second Shift+Down reaches the prose row');
    assert.equal(prose.wrap.classList.contains('frb-document-object-selected'), true);
    send(editor._inlineEdit.host, 'ArrowUp', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 2 },
      'Shift+Up shrinks the row selection');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /1111111111111111111111/,
      'Delete removes the selected prose object');
    assert.deepEqual(editor._fieldComponentMarks.map(e => e.spec?.field || e.text),
      ['age', '', 'amount'], 'control, following blank row and next control stay');
    assert.equal(editor._inlineEdit.flowEntry.spec.field, 'age');
    assert.equal(editor._inlineEdit.flowSide, 'after-break');
    editor.commitPendingEdits();
  }
  {
    // Shift+Up from below the prose row, and the same keys from the
    // blank row's own empty prose session.
    const { cm, editor, sync } = makeEditor(raw.split('\n')); sync();
    place(editor._fieldComponentMarks);
    const initial = cm.getValue();
    editor._openFlowMarkdown(editor._fieldComponentMarks[4], null, 'before');
    send(editor._inlineEdit.host, 'ArrowUp', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 3, to: 4 });
    send(editor._inlineEdit.host, 'ArrowUp', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 2, to: 4 },
      'Shift+Up extends over the prose row');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 3, to: 4 },
      'Shift+Down shrinks an upward selection');
    send(editor._inlineEdit.host, 'Escape');
    assert.equal(editor._inlineEdit.documentObjectSelection, null);
    editor.commitPendingEdits();
    const blank = editor._fieldComponentMarks[1];
    editor._openFlowMarkdown(blank, null, 'text-start');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 2 },
      'Shift+Down in the empty blank row selects that row first');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 });
    send(editor._inlineEdit.host, 'Escape');
    editor.commitPendingEdits();
    assert.equal(cm.getValue(), initial, 'selection alone persists nothing');
  }
  {
    // Drag down from the caret: mousedown in the caret's row margin,
    // drag over the prose row, release, Delete. The click that
    // follows the drag must not reopen the prose and lose it.
    const { cm, editor, sync } = makeEditor(raw.split('\n')); sync();
    place(editor._fieldComponentMarks);
    const [control, , prose] = editor._fieldComponentMarks;
    const container = control.wrap.parentNode;
    editor._openFlowMarkdown(control, null, 'after-break');
    mousedown(container, { target: container, clientX: 55, clientY: 90 });
    assert.equal(editor._inlineEdit.flowSide, 'before',
      'mousedown at the caret reopens the same boundary');
    pointer(editor, 'mousemove', { target: container, clientX: 55, clientY: 120 });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 },
      'dragging down over the prose row selects blank + prose rows');
    assert.equal(prose.wrap.classList.contains('frb-document-object-selected'), true);
    pointer(editor, 'mouseup', { target: prose.wrap, clientX: 55, clientY: 120 });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 },
      'selection survives mouseup');
    assert.equal(document.activeElement, editor._inlineEdit.editor.cm.getInputField(),
      'focus returns to the document caret for Delete');
    pointer(editor, 'click', { target: prose.wrap, clientX: 55, clientY: 120 });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 },
      'the post-drag click does not reopen the prose');
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /1111111111111111111111/);
    editor.commitPendingEdits();
  }
  {
    // Drag starting on the blank row itself (no caret open yet), a
    // plain click there still opens the blank row, and dragging up
    // from below selects the rows above.
    const { cm, editor, sync } = makeEditor(raw.split('\n')); sync();
    place(editor._fieldComponentMarks);
    const blank = editor._fieldComponentMarks[1];
    const container = blank.wrap.parentNode;
    mousedown(container, { target: blank.wrap, clientX: 100, clientY: 90 });
    for (const l of [...(blank.wrap.listeners.mousedown || [])])
      l.fn({ button: 0, target: blank.wrap, clientX: 100, clientY: 90,
        preventDefault() {}, stopPropagation() {} });
    pointer(editor, 'mousemove', { target: container, clientX: 100, clientY: 120 });
    assert.deepEqual(editor._inlineEdit?.documentObjectSelection, { from: 1, to: 3 },
      'drag from the blank row selects down over the prose row');
    pointer(editor, 'mouseup', { target: container, clientX: 100, clientY: 120 });
    pointer(editor, 'click', { target: blank.wrap, clientX: 100, clientY: 120 });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 });
    send(editor._inlineEdit.host, 'Escape');
    editor.commitPendingEdits();
    assert.match(cm.getValue(), /1111111111111111111111/, 'Escape kept the prose');
    // Plain click (no drag) in the row margin: caret only, no selection.
    mousedown(container, { target: container, clientX: 55, clientY: 90 });
    pointer(editor, 'mouseup', { target: container, clientX: 55, clientY: 90 });
    assert.equal(editor._inlineEdit.documentObjectSelection ?? null, null,
      'a click without drag selects nothing');
    editor.commitPendingEdits();
    // Drag up from the margin below the prose row.
    mousedown(container, { target: container, clientX: 55, clientY: 180 });
    assert.equal(editor._inlineEdit.flowEntry.spec.field, 'amount');
    pointer(editor, 'mousemove', { target: container, clientX: 55, clientY: 120 });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 2, to: 4 },
      'dragging up over the prose row selects it and the blank below');
    pointer(editor, 'mouseup', { target: container, clientX: 55, clientY: 120 });
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /1111111111111111111111/);
    assert.match(cm.getValue(), /"field": "amount"/);
    editor.commitPendingEdits();
  }
  {
    // The same row selection inside a Box surface.
    const lines = ['<box>', ...fence(boxAge).split('\n'), '',
      ...Flow.source('', true, { mode: 'single_line' }).split('\n'), '',
      ...Flow.source(ones, true, { mode: 'single_line' }).split('\n'), '',
      ...fence(boxAmount).split('\n'), '</box>'];
    const { cm, editor, entries } = makeBoxEditor(lines);
    place(entries());
    editor._openFlowMarkdown(entries()[0], null, 'after-break');
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    send(editor._inlineEdit.host, 'ArrowDown', { shiftKey: true });
    assert.deepEqual(editor._inlineEdit.documentObjectSelection, { from: 1, to: 3 },
      'Shift+Down row selection works inside a box');
    send(editor._inlineEdit.host, 'Delete');
    assert.doesNotMatch(cm.getValue(), /1111111111111111111111/);
    assert.match(cm.getValue(), /"field": "box_amount"/);
    editor.commitPendingEdits();
  }
});

test('box prose chunk separates groups and the caret clamps at the segment edge', () => {
  const lines = ['<box>', ...fence(boxAge).split('\n'), '', 'あいだの文章', '',
    ...fence(boxAmount).split('\n'), '</box>'];
  const { editor, entries } = makeBoxEditor(lines);
  assert.notEqual(entries()[0].groupKey, entries()[1].groupKey,
    'ordinary prose between controls is a group boundary, like a paragraph');
  editor._openFlowMarkdown(entries()[0], null, 'after');
  send(editor._inlineEdit.host, 'ArrowRight');
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_age',
    'caret does not escape into the <box> source or jump the prose chunk');
  editor.commitPendingEdits();
  // ArrowLeft before the first control clamps the same way.
  editor._openFlowMarkdown(entries()[0], null, 'before');
  send(editor._inlineEdit.host, 'ArrowLeft');
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_age');
  assert.equal(editor._inlineEdit.flowSide, 'before');
  editor.commitPendingEdits();
});

test('box prose object click edits it in place, like the top level', () => {
  const lines = ['<box>', ...fence(boxAge).split('\n'), '',
    ...Flow.source('cccc', true, { mode: 'single_line' }).split('\n'), '',
    ...fence(boxAmount).split('\n'), '</box>'];
  const { cm, editor, entries } = makeBoxEditor(lines);
  const run = entries()[1];
  assert.equal(run.flow, true);
  assert.equal(run.wrap.classList.contains('frb-source-object'), false, 'no frame in the box either');
  for (const l of run.wrap.listeners.click || []) l.fn({
    target: { closest: selector => selector === '.frb-markdown-editor' ? editor.root : null },
    clientX: 10, clientY: 10, preventDefault() {}, stopPropagation() {} });
  assert.equal(editor._inlineEdit.flowEntry, run);
  assert.equal(editor._inlineEdit.editor.getValue(), 'cccc');
  editor._inlineEdit.editor._raw = 'dddd';
  editor.commitPendingEdits();
  assert.match(cm.getValue(), /<box>[\s\S]*dddd[\s\S]*<\/box>/);
  assert.equal(entries()[1].text, 'dddd');
});

test('box caret: ArrowDown/Up move between box rows at the goal column', () => {
  const { cm, editor, entries } = makeBoxEditor(boxLines());
  const rect = (top, left, right) => () =>
    ({ top, bottom: top + 50, left, right, width: right - left, height: 50 });
  entries()[0].wrap.getBoundingClientRect = rect(0, 0, 220);
  entries()[1].wrap.getBoundingClientRect = rect(60, 0, 220);
  const initial = cm.getValue();
  editor._openFlowMarkdown(entries()[0], null, 'after');
  editor._inlineEdit.host.getBoundingClientRect = rect(0, 100, 100);
  send(editor._inlineEdit.host, 'ArrowDown');
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_amount');
  assert.equal(editor._inlineEdit.flowSide, 'before', 'inside an object lands at its head');
  editor._inlineEdit.host.getBoundingClientRect = rect(60, 0, 0);
  send(editor._inlineEdit.host, 'ArrowUp');
  assert.equal(editor._inlineEdit.flowEntry.spec.field, 'box_age');
  assert.equal(editor._inlineEdit.flowSide, 'before');
  editor.commitPendingEdits();
  assert.equal(cm.getValue(), initial, 'vertical movement persists nothing');
});

test('box segment editor empty-area click opens the document caret too', () => {
  const lines = ['<box>', 'まえの文章', '', ...fence(boxAge).split('\n'), '</box>'];
  const { editor, entries } = makeBoxEditor(lines);
  const prose = entries()[0].wrap.parentNode.children
    .find(c => c.classList.contains('frb-box-prose'));
  const click = prose.listeners.click?.[0]?.fn;
  click({ type: 'click', button: 0, ctrlKey: false, metaKey: false, clientX: 10, clientY: 10,
    target: prose, preventDefault() {}, stopPropagation() {} });
  const child = editor._inlineEdit?.editor;
  assert.ok(child, 'segment editor opened');
  child._findWidgets = []; child._fieldComponentMarks = []; child._boxSurfaces = [];
  const childLines = child._raw.split('\n');
  child._syncFieldComponents(childLines,
    globalThis.FRBMarkdownDocumentStructure(childLines, {}));
  const entry = child._fieldComponentMarks[0];
  assert.equal(entry.spec.field, 'box_age');
  const container = entry.wrap.parentNode;
  const ev = { button: 0, target: container, clientX: 800, clientY: 25,
    preventDefault() {}, stopPropagation() {} };
  for (const l of [...(container.listeners.mousedown || [])]) l.fn(ev);
  assert.equal(child._inlineEdit?.flowEntry, entry,
    'nested surface container click is not depth-guarded away');
  assert.equal(child._inlineEdit.flowSide, 'after');
  child.commitPendingEdits();
  editor.commitPendingEdits();
});

/* Next frames + context menu (2026-12-30): inside a Box the
 * コンポーネント submenu listed only Box/Row/Column/Fieldset/
 * Details/コメント -- the snippet catalog already carried every
 * registered field component, but allowed() rejected them in the
 * compact segment editor and the document caret child editor, and
 * row/column/fieldset claimed their whole range so nothing inside
 * them was a component at all. Now every layout frame is a surface
 * and the menu inserts field components on each insertion route. */
function loadSnippets() {
  globalThis.FRBLayoutCore = RealLayoutCore;
  const strategies = [
    { fence: 'textbox', label: 'TextBox', type: 'text', defaultField: 'text_value',
      defaults: { caption: 'テキスト' }, valueKind: 'string' },
    { fence: 'number-box', label: 'NumberBox', type: 'number', defaultField: 'number_value',
      defaults: { caption: '数値' }, valueKind: 'number' },
  ];
  globalThis.FRBFieldRegistry.list = () => strategies;
  globalThis.FRBFieldRegistry.fence = id => strategies.find(s => s.fence === id);
  globalThis.FRBFieldRegistry.source = spec =>
    '<!--' + strategies.find(s => s.type === spec.type).fence + '\n' +
    JSON.stringify(spec, null, 2) + '\n-->';
  new Function(readFileSync(new URL('../../slash_menu/slash_menu.js', import.meta.url), 'utf8'))();
  return globalThis.FRBMarkdownSnippets;
}
const nextField = (body, base) => {
  let i = 1;
  while (body.includes('"field": "' + (i === 1 ? base : base + '_' + i) + '"')) i++;
  return i === 1 ? base : base + '_' + i;
};

test('fieldset preview mounts field components like box', () => {
  globalThis.FRBLayoutCore = RealLayoutCore;
  for (const kind of ['fieldset']) {
    const spec = { type: 'number', dataPath: '$.data', field: kind + '_age',
      caption: kind + '内年齢', size: 'M' };
    const lines = ['<' + kind + '>',
      ...(kind === 'fieldset' ? ['<legend>枠のタイトル</legend>'] : []),
      'まえの文章', '', ...fence(spec).split('\n'), '', 'あとの文章', '</' + kind + '>'];
    const { cm, editor } = makeEditor(lines);
    editor._marks = []; editor._classes = []; editor._grids = [];
    editor._boxFieldEntries = []; editor._boxSurfaces = [];
    const structure = globalThis.FRBMarkdownDocumentStructure(cm.lines, {});
    editor._layoutPreview([...new Set(structure.layouts.values())][0], cm.lines);
    assert.equal(editor._boxFieldEntries.length, 1, kind + ' control is live');
    const entry = editor._boxFieldEntries[0];
    assert.equal(entry.surface.kind, kind);
    assert.equal(entry.wrap.parentNode.dataset.frameKind, kind);
    assert.equal(entry.wrap.querySelector('input').value, '111', kind + ' host value');
    // Top level does not mount a second copy.
    editor._findWidgets = [];
    editor._syncFieldComponents(cm.lines, structure);
    assert.deepEqual(editor._fieldComponentMarks, [], kind + ' no top-level duplicate');
    // The prose chunk opens a segment editor that is a field surface.
    const prose = entry.wrap.parentNode.children
      .find(c => c.classList.contains('frb-box-prose'));
    assert.ok(prose, kind + ' prose chunk');
    prose.listeners.click[0].fn({ type: 'click', button: 0, ctrlKey: false,
      metaKey: false, clientX: 10, clientY: 10, target: prose,
      preventDefault() {}, stopPropagation() {} });
    const child = editor._inlineEdit?.editor;
    assert.ok(child, kind + ' segment editor opened');
    assert.equal(child.options.nestedFieldComponents, true, kind + ' segment is a field surface');
    assert.equal(child.options.fieldComponentBody(), cm.getValue());
    editor.commitPendingEdits();
  }
});

test('context menu lists field components on every insertion route', () => {
  const catalog = loadSnippets();
  const group = catalog.groups.find(g => g.label === 'コンポーネント');
  const host = { nextField };
  const labels = editor => group.items.filter(c => catalog.allowed(editor, c))
    .map(c => c.label);
  const body = { depth: 0, options: { fieldComponentHost: host } };
  const segment = { depth: 1, options: { compact: true, nestedFieldComponents: true,
    fieldComponentHost: host } };
  const caretChild = { depth: 1, options: { compact: true, fieldComponentHost: host,
    blockInsertHost: () => true } };
  const cell = { depth: 1, options: { compact: true } };
  for (const [name, editor] of [['body', body], ['segment', segment], ['caret', caretChild]]) {
    assert.ok(labels(editor).includes('TextBox'), name + ' menu has TextBox');
    assert.ok(labels(editor).includes('NumberBox'), name + ' menu has NumberBox');
    assert.ok(labels(editor).includes('Fieldset'), name + ' menu keeps frames');
  }
  assert.ok(!labels(cell).includes('TextBox'), 'table cell stays excluded');
});

test('segment menu insertion generates a unique field against the whole body', () => {
  const catalog = loadSnippets();
  let inserted = null;
  const cm = { getOption: () => false, getCursor: () => ({ line: 0, ch: 0 }),
    getSelection: () => '', getLine: () => '', indexFromPos: () => 0,
    posFromIndex: i => ({ line: 0, ch: i }), operation: fn => fn(),
    replaceRange: text => { inserted = text; }, setCursor() {}, focus() {} };
  const editor = { depth: 1, cm, getValue: () => 'セグメントの文章',
    options: { compact: true, nestedFieldComponents: true,
      fieldComponentHost: { nextField },
      fieldComponentBody: () => '<!--textbox\n{"field": "text_value"}\n-->' } };
  assert.equal(catalog.apply(editor, 'textbox',
    { from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 }, text: '' }), true);
  assert.match(inserted, /^<!--textbox\n\{/);
  assert.match(inserted, /"dataPath": "\$"/);
  assert.match(inserted, /"field": "text_value_2"/,
    'text_value already exists in the body, so the segment insert is _2');
  assert.match(inserted, /"caption": "テキスト"/, 'registry defaults');
});

test('document caret menu insertion lands inside the frame and on the body', () => {
  loadSnippets();
  // Inside a box, between the two controls.
  const box = makeBoxEditor(boxLines());
  box.editor.options.fieldComponentHost.nextField = nextField;
  box.editor._openFlowMarkdown(box.entries()[0], null, 'after');
  const child = box.editor._inlineEdit.editor;
  assert.equal(child.options.fieldComponentHost,
    box.editor.options.fieldComponentHost, 'caret child carries the host for the menu');
  assert.equal(box.editor._insertSnippetAtDocumentCaret('number-box'), true);
  const inBox = box.cm.getValue();
  assert.ok(inBox.indexOf('"field": "number_value"') > inBox.indexOf('"field": "box_age"'));
  assert.ok(inBox.indexOf('"field": "number_value"') < inBox.indexOf('"field": "box_amount"'),
    'inserted between the box controls, inside the box');
  assert.ok(inBox.indexOf('"field": "number_value"') < inBox.indexOf('</box>'));
  // On the body, between the two controls.
  const { cm, editor, sync } = makeEditor(body()); sync();
  editor.options.fieldComponentHost.nextField = nextField;
  cm.getOption = () => false;
  cm.operation = fn => fn();
  cm.indexFromPos = q => cm.lines.slice(0, q.line)
    .reduce((n, l) => n + l.length + 1, 0) + q.ch;
  cm.posFromIndex = i => { let line = 0;
    while (line < cm.lines.length && i > cm.lines[line].length) {
      i -= cm.lines[line].length + 1; line++; }
    return { line, ch: i }; };
  editor._openFlowMarkdown(editor._fieldComponentMarks[0], null, 'after');
  assert.equal(editor._insertSnippetAtDocumentCaret('textbox'), true);
  const onBody = cm.getValue();
  assert.ok(onBody.indexOf('"field": "text_value"') > onBody.indexOf('"field": "age"'));
  assert.ok(onBody.indexOf('"field": "text_value"') < onBody.indexOf('"field": "amount"'));
});

test('frame preview gap right-click menu inserts at the click boundary', () => {
  loadSnippets();
  const { cm, editor, entries } = makeBoxEditor(boxLines());
  editor.options.fieldComponentHost.nextField = nextField;
  const [a, b] = entries();
  a.wrap.getBoundingClientRect = () =>
    ({ left: 0, right: 100, top: 0, bottom: 50, width: 100, height: 50 });
  b.wrap.getBoundingClientRect = () =>
    ({ left: 200, right: 300, top: 0, bottom: 50, width: 100, height: 50 });
  const container = a.wrap.parentNode;
  container.closest = sel => sel === '.frb-field-widget-group' ? container : null;
  const boundary = editor._groupInsertionBoundary(
    { clientX: 120, clientY: 25, target: container });
  assert.ok(boundary, 'gap click resolves inside the frame');
  assert.equal(boundary.surface.kind, 'box');
  assert.equal(boundary.side, 'after');
  // The menu built for that boundary offers block components only
  // and splices the chosen one into the segment.
  let opened = null;
  globalThis.FRBContextMenu = class { open(opts) { opened = opts; } close() {} };
  editor.cm.getOption = () => false;
  try {
    editor._openCommandMenu({ original: cm.getValue(), anchor: { x: 120, y: 25 },
      selection: { from: boundary.point, to: boundary.point, text: '',
        frameBoundary: { surface: boundary.surface, point: boundary.point,
          before: false } } });
  } finally { delete globalThis.FRBContextMenu; }
  assert.ok(opened, 'menu opened');
  const paste = opened.items.find(i => i.id === 'paste');
  assert.equal(paste.disabled, true, 'paste has no segment target');
  const components = opened.items.find(i => i.label === 'コンポーネント');
  assert.ok(components, 'component submenu present');
  const labels = components.children.map(c => c.label);
  assert.ok(labels.includes('TextBox') && labels.includes('NumberBox'),
    'field components listed inside the box: ' + labels.join('/'));
  components.children.find(c => c.label === 'NumberBox').run();
  const value = cm.getValue();
  assert.ok(value.indexOf('"field": "number_value"') > value.indexOf('"field": "box_age"'));
  assert.ok(value.indexOf('"field": "number_value"') < value.indexOf('"field": "box_amount"'),
    'spliced at the clicked boundary inside the box');
});


/* Box as a width-changeable document object (2026-12-31): Row/Column
 * are insertion definitions only. Two sized boxes with no break sit
 * side by side in one flow; break-after on the left box (Enter at
 * its right edge) puts the next box below it, Delete joins it back.
 * The size/break state is the opening-line token pair, rewritten by
 * the layout manager patch and nothing else. */
function makeFlowEditor(lines) {
  globalThis.FRBLayoutCore = RealLayoutCore;
  const { cm, editor } = makeEditor(lines);
  editor._marks = []; editor._classes = []; editor._grids = [];
  editor._boxFieldEntries = []; editor._boxSurfaces = [];
  const syncFlow = () => {
    editor._clearPaint();
    editor._findWidgets = [];
    return editor._syncFieldComponents(cm.lines,
      globalThis.FRBMarkdownDocumentStructure(cm.lines, {}));
  };
  const replaceRange = cm.replaceRange.bind(cm);
  // makeEditor's replaceRange already syncs with a fenceInfo map;
  // repaint through the full structure like the real paint does.
  cm.replaceRange = (next, from, to, origin) => {
    const docLines = cm.lines;
    replaceRange(next, from, to, origin);
    if (cm.lines !== docLines) syncFlow();
  };
  syncFlow();
  return { cm, editor, syncFlow };
}
const boxObj = (head, text) => [head, text, '</box>'];

test('two sized boxes form one flow side by side, no break spacer', () => {
  const lines = [...boxObj('<box size=L>', '**左側AA**'), '',
    ...boxObj('<box size=L>', '**右側BB**')];
  const { editor } = makeFlowEditor(lines);
  const [aa, bb] = editor._fieldComponentMarks;
  assert.equal(aa.box, true); assert.equal(bb.box, true);
  assert.equal(aa.wrap.parentNode, bb.wrap.parentNode);
  assert.equal(aa.wrap.parentNode.classList.contains('frb-layout-flow'), true);
  assert.equal(aa.wrap.style.width, '360px', 'size L from the opening line');
  assert.equal(aa.wrap.nextElementSibling, bb.wrap, 'no break: BB is beside AA');
  assert.ok(aa.wrap.querySelector('.frb-layout-resize-handle'), 'width bar exists');
  assert.equal(Cursor.hasBreak(aa), false);
});

test('Enter at the left box right edge breaks; next box goes below, Delete joins', () => {
  const lines = [...boxObj('<box size=L>', '**左側AA**'), '',
    ...boxObj('<box size=L>', '**右側BB**')];
  const { cm, editor } = makeFlowEditor(lines);
  let [aa, bb] = editor._fieldComponentMarks;
  const handle = aa.wrap.querySelector('.frb-layout-resize-handle');
  send(aa.wrap, 'Enter', { target: handle });
  assert.match(cm.getValue(), /^<box size=L break-after>/m,
    'break-after token written, size kept');
  [aa, bb] = editor._fieldComponentMarks;
  assert.equal(Cursor.hasBreak(aa), true);
  assert.equal(aa.wrap.nextElementSibling.classList.contains('frb-layout-break'), true,
    'spacer after AA: BB wraps below');
  assert.equal(aa.wrap.nextElementSibling.nextElementSibling, bb.wrap);
  // Delete behind AA clears the break; BB joins the line again.
  const handle2 = aa.wrap.querySelector('.frb-layout-resize-handle');
  send(aa.wrap, 'Delete', { target: handle2 });
  assert.match(cm.getValue(), /^<box size=L>$/m);
  [aa, bb] = editor._fieldComponentMarks;
  assert.equal(aa.wrap.nextElementSibling, bb.wrap);
});

test('Shift+Arrow at the box bar steps the size class and persists it', () => {
  const lines = [...boxObj('<box size=M>', 'AA'), '', ...boxObj('<box size=M>', 'BB')];
  const { cm, editor } = makeFlowEditor(lines);
  const [aa] = editor._fieldComponentMarks;
  const handle = aa.wrap.querySelector('.frb-layout-resize-handle');
  send(aa.wrap, 'ArrowRight', { target: handle, shiftKey: true });
  assert.match(cm.getValue(), /^<box size=L>$/m, 'M -> L written to the opening line');
  assert.equal(editor._fieldComponentMarks[0].wrap.style.width, '360px');
});

test('token-less box keeps the historical FULL width; box and control share a row', () => {
  const lines = [...boxObj('<box>', 'AA'), '', ...fence(amount).split('\n')];
  const { editor } = makeFlowEditor(lines);
  const [aa, ctl] = editor._fieldComponentMarks;
  assert.equal(aa.box, true);
  assert.equal(aa.wrap.style.width, '100%');
  assert.equal(aa.wrap.parentNode, ctl.wrap.parentNode);
});

test('controls inside a flow box mount once, on the box surface', () => {
  const lines = ['<box size=L>', ...fence(boxAge).split('\n'), '</box>', '',
    ...boxObj('<box size=L>', 'BB')];
  const { editor } = makeFlowEditor(lines);
  assert.deepEqual(editor._fieldComponentMarks.map(e => e.box ? 'box' : e.spec?.field),
    ['box', 'box'], 'inner control is not a top-level entry');
  const inner = editor._boxSurfaces.flatMap(s => s?.currentEntries || []);
  assert.deepEqual(inner.map(e => e.spec?.field), ['box_age']);
  assert.equal(inner[0].surface.kind, 'box');
});

test('old row/column tags are ordinary source, not layout objects', () => {
  const lines = ['<row>', ...boxObj('<box size=L>', 'AA'), '</row>'];
  const structure = globalThis.FRBMarkdownDocumentStructure(lines, {});
  const blocks = [...new Set(structure.layouts.values())];
  assert.deepEqual(blocks.map(b => b.kind), ['box'],
    'only the inner box parses; <row> stays visible source');
});

test('retained box group keeps its inner control across paint', () => {
  const lines = ['<box size=L>', ...fence(boxAge).split('\n'), '</box>'];
  const { editor, syncFlow } = makeFlowEditor(lines);
  const inner = editor._boxFieldEntries[0];
  assert.equal(inner.spec.field, 'box_age');
  let destroyed = 0; inner.adapter.destroy = () => destroyed++;
  syncFlow();
  assert.equal(destroyed, 0, 'box DOM retained, inner adapter not disposed');
  assert.equal(editor._boxFieldEntries[0], inner, 'same inner entry');
  editor._clearFieldComponents();
  assert.equal(destroyed, 1, 'clearing the group disposes the inner control');
  assert.equal(editor._boxFieldEntries.length, 0);
});

/* Box as a simple document object, recursively (2026-12-31, Trial v8
 * report): nested boxes side by side, cursor bar between them, Enter
 * could not break. The inner boxes were not entries on any document
 * surface -- only a special renderBox binding with no caret, no
 * typing, no arrows, and its break spacer never inserted because the
 * parent was not a layout flow. Now a frame interior is one surface
 * whose children are controls, prose and boxes alike. */
const nestedBoxLines = () => ['<box>', '外側Boxの中です。', '',
  ...boxObj('<box size=L>', '**内側左**'), '',
  ...boxObj('<box size=L>', '**内側右**'), '', '</box>'];
const innerBoxEntries = editor => (editor._boxSurfaces || [])
  .flatMap(s => s?.currentEntries || []).filter(e => e.box);

test('nested boxes are document objects: Enter at inner left bar breaks, Delete joins, focus stays on bar', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  let [left, right] = innerBoxEntries(editor);
  assert.ok(left && right, 'inner boxes are entries on the outer box surface');
  assert.equal(left.surface.kind, 'box');
  assert.equal(left.wrap.parentNode, right.wrap.parentNode);
  assert.equal(left.wrap.parentNode.classList.contains('frb-layout-flow'), true);
  assert.equal(left.wrap.nextElementSibling, right.wrap, 'side by side, no spacer');
  const handle = left.wrap.querySelector('.frb-layout-resize-handle');
  document.activeElement = handle;
  send(left.wrap, 'Enter', { target: handle });
  assert.match(cm.getValue(), /<box size=L break-after>\n\*\*内側左\*\*/,
    'break-after token on the inner left box only');
  [left, right] = innerBoxEntries(editor);
  assert.equal(Cursor.hasBreak(left), true);
  assert.equal(left.wrap.nextElementSibling.classList.contains('frb-layout-break'), true,
    'spacer after inner left: inner right wraps below');
  assert.equal(left.wrap.nextElementSibling.nextElementSibling, right.wrap);
  assert.equal(document.activeElement,
    left.wrap.querySelector('.frb-layout-resize-handle'),
    'bar focus survives the repaint, so Delete can follow');
  send(left.wrap, 'Delete', { target: document.activeElement });
  assert.doesNotMatch(cm.getValue(), /break-after/);
  [left, right] = innerBoxEntries(editor);
  assert.equal(left.wrap.nextElementSibling, right.wrap, 'joined again');
});

test('document caret between nested boxes: Enter breaks, typing inserts prose, arrows and Shift selection work', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  let [left, right] = innerBoxEntries(editor);
  // Caret after inner left, Enter = break-after, caret below the break.
  editor._openFlowMarkdown(left, null, 'after');
  send(editor._inlineEdit.host, 'Enter');
  assert.match(cm.getValue(), /<box size=L break-after>\n\*\*内側左\*\*/);
  assert.equal(editor._inlineEdit.flowSide, 'after-break');
  // Backspace at the after-break caret removes the break, not the box.
  send(editor._inlineEdit.host, 'Backspace');
  assert.doesNotMatch(cm.getValue(), /break-after/);
  assert.match(cm.getValue(), /内側右/);
  editor.commitPendingEdits();
  // Typing at the caret between the boxes inserts a prose object there.
  [left, right] = innerBoxEntries(editor);
  editor._openFlowMarkdown(left, null, 'after');
  editor._inlineEdit.editor._raw = 'あいだ';
  editor.commitPendingEdits();
  const value = cm.getValue();
  assert.ok(value.indexOf('あいだ') > value.indexOf('内側左'));
  assert.ok(value.indexOf('あいだ') < value.indexOf('内側右'));
  assert.ok(value.indexOf('あいだ') < value.lastIndexOf('</box>'), 'prose stays inside outer box');
  // ArrowRight from after the prose lands after inner right; back again.
  const entries = () => (editor._boxSurfaces || [])
    .flatMap(s => s?.currentEntries || []);
  const prose = entries().find(e => e.flow && e.text === 'あいだ');
  editor._openFlowMarkdown(prose, null, 'after');
  send(editor._inlineEdit.host, 'ArrowRight');
  assert.match(editor._inlineEdit.flowEntry.raw, /内側右/);
  send(editor._inlineEdit.host, 'ArrowLeft');
  assert.equal(editor._inlineEdit.flowEntry.flow, true, 'back to the prose object');
  editor.commitPendingEdits();
  // Shift+Arrow selects the inner right box as one object; Delete removes it.
  [left, right] = innerBoxEntries(editor);
  editor._openFlowMarkdown(right, null, 'before');
  send(editor._inlineEdit.host, 'ArrowRight', { shiftKey: true });
  assert.equal(right.wrap.classList.contains('frb-document-object-selected'), true);
  send(editor._inlineEdit.host, 'Delete');
  assert.doesNotMatch(cm.getValue(), /内側右/);
  assert.match(cm.getValue(), /内側左/);
  editor.commitPendingEdits();
});

test('typing at a nested box bar starts prose behind it; width step persists', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  const [left] = innerBoxEntries(editor);
  const handle = left.wrap.querySelector('.frb-layout-resize-handle');
  send(left.wrap, 'x', { target: handle });
  assert.ok(editor._inlineEdit, 'draft caret opened from the bar');
  assert.equal(editor._inlineEdit.editor.getValue(), 'x');
  editor._inlineEdit.editor._raw = 'xyz';
  editor.commitPendingEdits();
  assert.ok(cm.getValue().indexOf('xyz') > cm.getValue().indexOf('内側左'));
  assert.ok(cm.getValue().indexOf('xyz') < cm.getValue().indexOf('内側右'));
  const [left2] = innerBoxEntries(editor);
  const handle2 = left2.wrap.querySelector('.frb-layout-resize-handle');
  send(left2.wrap, 'ArrowLeft', { target: handle2, shiftKey: true });
  assert.match(cm.getValue(), /<box size=M>\n\*\*内側左\*\*/, 'L -> M on the opening line');
});

test('boxes inside a fieldset are document objects on the fieldset surface', () => {
  const lines = ['<fieldset>', '<legend>枠</legend>', '',
    ...boxObj('<box size=L>', '**Fieldset内左**'), '',
    ...boxObj('<box size=L>', '**Fieldset内右**'), '', '</fieldset>'];
  const { cm, editor } = makeFlowEditor(lines);
  // A top-level fieldset is a standalone paint widget (not a flow
  // entry); the paint loop calls _layoutPreview for it. Simulate
  // that paint, and the repaint after the source write.
  const paintFieldset = () => {
    const structure = globalThis.FRBMarkdownDocumentStructure(cm.lines, {});
    const block = [...new Set(structure.layouts.values())]
      .find(b => b.kind === 'fieldset');
    editor._layoutPreview(block, cm.lines);
  };
  paintFieldset();
  let [left, right] = innerBoxEntries(editor);
  assert.ok(left && right, 'fieldset inner boxes are entries');
  assert.equal(left.surface.kind, 'fieldset');
  const handle = left.wrap.querySelector('.frb-layout-resize-handle');
  document.activeElement = handle;
  send(left.wrap, 'Enter', { target: handle });
  assert.match(cm.getValue(), /<box size=L break-after>\n\*\*Fieldset内左\*\*/);
  editor._boxSurfaces = [];
  paintFieldset();
  [left, right] = innerBoxEntries(editor);
  assert.equal(left.wrap.nextElementSibling.classList.contains('frb-layout-break'), true);
  assert.equal(left.wrap.nextElementSibling.nextElementSibling, right.wrap);
});

test('inner control keys are not stolen by the surrounding boxes', () => {
  const lines = ['<box>', '<box size=L>', ...fence(boxAge).split('\n'), '</box>', '',
    ...boxObj('<box size=L>', '**右**'), '', '</box>'];
  const { cm, editor } = makeFlowEditor(lines);
  const control = editor._boxFieldEntries.find(e => e.spec?.field === 'box_age');
  assert.ok(control, 'control inside nested box is live');
  const input = control.wrap.querySelector('input');
  const [innerLeft] = innerBoxEntries(editor);
  const outer = editor._fieldComponentMarks.find(e => e.box);
  const before = cm.getValue();
  // Capture handlers of both surrounding boxes must yield to the input.
  send(outer.wrap, 'Enter', { target: input });
  send(innerLeft.wrap, 'Enter', { target: input });
  send(outer.wrap, 'Delete', { target: input });
  assert.equal(cm.getValue(), before, 'no box break from the control input');
  // The control's own Shift+Enter toggles its break, not the box's,
  // and focus returns to the rebuilt control input.
  document.activeElement = input;
  send(control.wrap, 'Enter', { target: input, shiftKey: true });
  assert.doesNotMatch(cm.getValue(), /"break_after": true/,
    'control break toggled off');
  assert.doesNotMatch(cm.getValue(), /<box[^>]*break-after/,
    'no box break token appeared');
  const rebuilt = editor._boxFieldEntries.find(e => e.spec?.field === 'box_age');
  assert.equal(document.activeElement, rebuilt.wrap.querySelector('input'),
    'input focus survives the repaint inside nested boxes');
});

test('empty-area click between nested boxes opens the caret there; bar arrows cross to it', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  const [left, right] = innerBoxEntries(editor);
  const rect = (leftPx, rightPx) => () =>
    ({ left: leftPx, right: rightPx, top: 0, bottom: 50, width: rightPx - leftPx, height: 50 });
  left.wrap.getBoundingClientRect = rect(0, 360);
  right.wrap.getBoundingClientRect = rect(372, 732);
  const container = left.wrap.parentNode;
  const ev = { button: 0, target: container, clientX: 364, clientY: 25,
    preventDefault() {}, stopPropagation() {} };
  for (const l of [...(container.listeners.mousedown || [])]) l.fn(ev);
  assert.ok(editor._inlineEdit, 'caret opened from the gap click');
  assert.match(editor._inlineEdit.flowEntry.raw, /内側左/);
  assert.equal(editor._inlineEdit.flowSide, 'after');
  send(editor._inlineEdit.host, 'Enter');
  assert.match(cm.getValue(), /<box size=L break-after>\n\*\*内側左\*\*/,
    'Enter at the gap caret breaks the inner left box');
  editor.commitPendingEdits();
  // ArrowRight at the inner left bar crosses to the document caret.
  const [left2] = innerBoxEntries(editor);
  const handle = left2.wrap.querySelector('.frb-layout-resize-handle');
  send(left2.wrap, 'ArrowRight', { target: handle });
  assert.match(editor._inlineEdit.flowEntry.raw, /内側左/);
  assert.equal(editor._inlineEdit.flowSide, 'after-break');
  editor.commitPendingEdits();
});

test('right-click boundary between nested boxes splices inside the outer box', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  const [left, right] = innerBoxEntries(editor);
  const rect = (leftPx, rightPx) => () =>
    ({ left: leftPx, right: rightPx, top: 0, bottom: 50, width: rightPx - leftPx, height: 50 });
  left.wrap.getBoundingClientRect = rect(0, 360);
  right.wrap.getBoundingClientRect = rect(372, 732);
  const container = left.wrap.parentNode;
  container.closest = sel => sel === '.frb-field-widget-group' ? container : null;
  const boundary = editor._groupInsertionBoundary(
    { clientX: 364, clientY: 25, target: container });
  assert.ok(boundary, 'gap resolves to a boundary');
  assert.equal(boundary.surface.kind, 'box');
  assert.equal(boundary.side, 'after');
  const inserted = editor._insertSourceAtBoundary(
    { surface: boundary.surface, point: boundary.point, before: false },
    '<box size=S>\n**まんなか**\n</box>');
  assert.equal(inserted, true);
  const value = cm.getValue();
  assert.ok(value.indexOf('まんなか') > value.indexOf('内側左'));
  assert.ok(value.indexOf('まんなか') < value.indexOf('内側右'));
  assert.equal(innerBoxEntries(editor).length, 3, 'inserted box is an object too');
});

test('pasting a copied box at the caret between nested boxes inserts it as an object', () => {
  const { cm, editor } = makeFlowEditor(nestedBoxLines());
  const [left] = innerBoxEntries(editor);
  editor._openFlowMarkdown(left, null, 'after');
  const host = editor._inlineEdit.host;
  const pasteEvent = {
    clipboardData: { getData: () => '<box size=S>\n**貼り付け**\n</box>' },
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
  for (const l of [...(host.listeners.paste || [])]) if (l.capture) l.fn(pasteEvent);
  const value = cm.getValue();
  assert.ok(value.indexOf('貼り付け') > value.indexOf('内側左'));
  assert.ok(value.indexOf('貼り付け') < value.indexOf('内側右'));
  assert.equal(innerBoxEntries(editor).length, 3);
  editor.commitPendingEdits();
});

test('interior editor of a box with nested boxes mounts them as objects', () => {
  const { editor } = makeFlowEditor(nestedBoxLines());
  const [left] = innerBoxEntries(editor);
  const container = left.wrap.parentNode;
  const prose = container.children.find(c => c.classList.contains('frb-box-prose'));
  assert.ok(prose, 'outer prose chunk is the interior-edit entrance');
  prose.listeners.click[0].fn({ type: 'click', button: 0, ctrlKey: false,
    metaKey: false, clientX: 10, clientY: 10, target: prose,
    preventDefault() {}, stopPropagation() {} });
  const child = editor._inlineEdit?.editor;
  assert.ok(child, 'interior editor opened');
  assert.match(child.getValue(), /内側左/);
  child._findWidgets = []; child._fieldComponentMarks = []; child._boxSurfaces = [];
  const childLines = child._raw.split('\n');
  child._syncFieldComponents(childLines,
    globalThis.FRBMarkdownDocumentStructure(childLines, {}));
  assert.deepEqual(child._fieldComponentMarks.map(e => e.box ? 'box' : e.spec?.field),
    ['box', 'box'], 'nested boxes are top-level objects in the interior editor');
  editor.commitPendingEdits();
});

test('top-level boxes: caret Enter breaks, bar focus survives for Delete', () => {
  const lines = [...boxObj('<box size=L>', '**左側AA**'), '',
    ...boxObj('<box size=L>', '**右側BB**')];
  const { cm, editor } = makeFlowEditor(lines);
  let [aa] = editor._fieldComponentMarks;
  editor._openFlowMarkdown(aa, null, 'after');
  send(editor._inlineEdit.host, 'Enter');
  assert.match(cm.getValue(), /^<box size=L break-after>/m);
  editor.commitPendingEdits();
  [aa] = editor._fieldComponentMarks;
  const handle = aa.wrap.querySelector('.frb-layout-resize-handle');
  document.activeElement = handle;
  send(aa.wrap, 'Delete', { target: handle });
  assert.doesNotMatch(cm.getValue(), /break-after/);
  [aa] = editor._fieldComponentMarks;
  assert.equal(document.activeElement,
    aa.wrap.querySelector('.frb-layout-resize-handle'));
});

test('clicking a nested box frame stands the caret after it', () => {
  const { editor } = makeFlowEditor(nestedBoxLines());
  const [left] = innerBoxEntries(editor);
  const frame = left.wrap.children.find(c => c.classList.contains('frb-layout-box'));
  assert.ok(frame, 'rounded frame node inside the entry wrap');
  for (const l of [...(left.wrap.listeners.click || [])])
    l.fn({ target: frame, preventDefault() {}, stopPropagation() {} });
  assert.ok(editor._inlineEdit, 'caret opened');
  assert.match(editor._inlineEdit.flowEntry.raw, /内側左/);
  assert.equal(editor._inlineEdit.flowSide, 'after');
  editor.commitPendingEdits();
});

test('document surface rows keep vertical breathing room (2026-12-31)', () => {
  // Regression: the surface flow had column-gap only, so boxes that
  // wrapped below a neighbour touched its bottom border (red-circled
  // overlap in Trial v9). One row-gap unit separates every visual
  // row; the break spacer is its own line, so an explicit break
  // reads as two units and needs no extra margin on the next box.
  const css = readFileSync(new URL('../markdown_editor.css', import.meta.url), 'utf8');
  assert.match(css, /\.frb-field-widget-group\{[^}]*row-gap:6px/);
  const layoutCss = readFileSync(new URL('../../layout_core/layout_core.css', import.meta.url), 'utf8');
  assert.doesNotMatch(layoutCss, /\.frb-layout-break\+\.frb-box-object[^{]*\{margin-top:/);
});

test('frame border is per-box: off on A leaves B, parent and child on (2026-12-31)', () => {
  // Regression: the border toggle was an editor-wide preference, so
  // turning it off from one Box's gear turned every Box off. The
  // state now rides on that frame's opening line as a border-off
  // token (same vocabulary family as break-after, no new attribute
  // name), and only that frame's border node carries data off.
  const lines = ['<box>', '外側A', '', ...boxObj('<box size=L>', '内側'), '',
    '</box>', '', ...boxObj('<box>', 'B')];
  const { cm, editor } = makeFlowEditor(lines);
  const ports = [];
  editor.options.onOpenSettings = port => ports.push(port);
  // Rebuild so the gears capture the host port (a retained group
  // would keep the gear-less DOM from the first build).
  editor._clearPaint(); editor._findWidgets = [];
  editor._fieldComponentMarks = []; editor._boxSurfaces = [];
  editor._boxFieldEntries = [];
  editor._syncFieldComponents(cm.lines,
    globalThis.FRBMarkdownDocumentStructure(cm.lines, {}));
  const [a, b] = editor._fieldComponentMarks;
  const frameOf = wrap => wrap.children.find(c =>
    c.classList.contains('frb-layout-box'));
  assert.equal(frameOf(a.wrap).dataset.frameBorder, 'on');
  assert.equal(frameOf(b.wrap).dataset.frameBorder, 'on');
  // Outer A's gear is the last gear inside A's wrap (the nested
  // box's cluster is built first, inside the interior).
  const gears = findButtons(a.wrap)
    .filter(x => x.title === 'マークダウンエディターの設定');
  assert.equal(gears.length, 2, 'outer and nested box each carry a gear');
  for (const l of gears.at(-1).listeners.click || [])
    l.fn({ preventDefault() {}, stopPropagation() {} });
  const port = ports.at(-1);
  assert.ok(port, 'gear hands the host a frame-scoped port');
  assert.equal(port.kind, 'box');
  assert.equal(port.border(), true);
  assert.equal(port.setBorder(false), true);
  const value = cm.getValue();
  assert.match(value, /^<box border-off>$/m, 'token on A only');
  assert.match(value, /^<box size=L>$/m, 'nested box untouched');
  assert.equal((value.match(/border-off/g) || []).length, 1);
  const [a2, b2] = editor._fieldComponentMarks;
  assert.equal(frameOf(a2.wrap).dataset.frameBorder, 'off');
  assert.equal(frameOf(b2.wrap).dataset.frameBorder, 'on',
    'B keeps its border');
  const inner = innerBoxEntries(editor)[0];
  assert.equal(frameOf(inner.wrap).dataset.frameBorder, 'on',
    'child keeps its border when the parent goes off');
  // Off keeps the 1px border box (transparent), so toggling never
  // shifts the document; the rule names the frame node itself, so
  // a parent off cannot cascade into a child frame.
  const boxCss = readFileSync(new URL('../../box_component/box_component.css', import.meta.url), 'utf8');
  assert.match(boxCss, /\.frb-layout-box\[data-frame-border="?off"?\]\{border-color:transparent\}/);
  assert.doesNotMatch(boxCss, /data-frame-border="?off"?\] \.frb-layout-box/);
  const layoutCss = readFileSync(new URL('../../layout_core/layout_core.css', import.meta.url), 'utf8');
  assert.match(layoutCss, /\.frb-layout-fieldset\[data-frame-border="?off"?\]\{border-color:transparent\}/);
});

test('border-off token parses and rewrites for box and fieldset (2026-12-31)', () => {
  const core = RealLayoutCore;
  assert.equal(core.parseBoxLine('<box size=L break-after border-off>').borderOff, true);
  assert.equal(core.parseBoxLine('<box>').borderOff, false);
  assert.equal(core.withLayout('<box size=L>\nA\n</box>', { border_off: true }),
    '<box size=L border-off>\nA\n</box>');
  assert.equal(core.withLayout('<box size=L border-off>\nA\n</box>', { border_off: false }),
    '<box size=L>\nA\n</box>');
  assert.equal(core.withLayout('<fieldset>\n<legend>x</legend>\n</fieldset>', { border_off: true }),
    '<fieldset border-off>\n<legend>x</legend>\n</fieldset>');
  const structure = globalThis.FRBMarkdownDocumentStructure(
    ['<fieldset border-off>', '<legend>x</legend>', '本文', '</fieldset>'], {});
  const block = [...new Set(structure.layouts.values())][0];
  assert.equal(block.kind, 'fieldset');
  assert.equal(block.borderOff, true);
});

test('editor settings dialog border toggle is frame-scoped, not global (2026-12-31)', () => {
  const host = readFileSync(new URL('../../generic_editor/markdown_field.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(host, /frb\.markdown\.frameBorder/);
  assert.doesNotMatch(host, /frb-frame-border-changed/);
  assert.match(host, /この.*枠線を表示する/);
  assert.match(host, /setBorder/);
});

test('caption keeps a readable width at small size classes (2026-12-31)', () => {
  // Regression (Trial v11 screenshot): a size=S date control is
  // 120px wide and its caption reserved a fixed 76px for the hover
  // cluster, leaving 44px -- the caption wrapped vertically. The
  // reservation now yields so the caption keeps at least 112px
  // (or the full width when narrower than that).
  const css = readFileSync(new URL(
    '../../component_layout_manager/component_layout_manager.css', import.meta.url), 'utf8');
  assert.match(css, /\.frb-layout-flow>\.frb-layout-item>label\{[^}]*padding-right:min\(76px,max\(0px,calc\(100% - 112px\)\)\)/);
});

test('menu insertion settles the document caret first (2026-12-31)', () => {
  // Regression (Trial v11, still broken after the height fix):
  // stand the document caret in the empty area of a Box holding
  // controls, right-click, insert a Box. The menu buttons
  // preventDefault on mousedown, so focus stayed in the caret and
  // the session survived the insertion; _paint refuses to repaint
  // while an inline edit is open, so the inserted Box never
  // appeared (stale DOM), and committing the caret afterwards
  // threw "entry changed". The menu command must settle the
  // caret before splicing, on every surface.
  loadSnippets();
  const lines = ['<box>', '## 見出し', '',
    ...fence({ type: 'number', dataPath: '$', field: 'date_value',
      caption: '日付', size: 'S' }).split('\n'), '',
    ...fence({ type: 'number', dataPath: '$', field: 'text_value',
      caption: 'テキスト', size: 'M' }).split('\n'),
    '</box>'];
  const { cm, editor } = makeFlowEditor(lines);
  const entries = () => (editor._boxSurfaces || [])
    .flatMap(s => s?.currentEntries || []);
  const last = entries().at(-1);
  cm.getOption = () => false;
  editor._openFlowMarkdown(last, null, 'after');
  assert.ok(editor._inlineEdit?.flowEntry, 'caret stands after the text control');
  // Record whether the caret was still open at splice time: in the
  // real editor that is exactly what blocks _paint (this harness
  // repaints synchronously, so post-state alone cannot see it).
  let caretOpenAtSplice = null;
  const replaceRange = last.surface.replaceRange;
  last.surface.replaceRange = (...args) => {
    caretOpenAtSplice = !!editor._inlineEdit;
    return replaceRange(...args);
  };
  let popup = null;
  globalThis.FRBContextMenu = class {
    constructor() { popup = this; }
    open({ items }) { this.items = items; }
    close() {}
  };
  try {
    editor._openCommandMenu({
      selection: { from: last.range().to, to: last.range().to, text: '',
        frameBoundary: { surface: last.surface, point: last.range().to, before: false } },
      original: cm.getValue(), anchor: { x: 0, y: 0 } });
    const group = popup.items.find(i => i.label === 'コンポーネント');
    const boxItem = group.children.find(i => i.label === 'Box');
    boxItem.run();
  } finally { delete globalThis.FRBContextMenu; }
  assert.equal(caretOpenAtSplice, false,
    'caret settled before insertion, so repaint is not blocked');
  assert.equal(editor._inlineEdit, null);
  assert.deepEqual(entries().map(e => e.spec?.field || (e.box ? 'box' : '?')),
    ['date_value', 'text_value', 'box'], 'inserted box is a live entry');
  assert.ok(cm.getValue().indexOf('ここに文章を書く。') <
    cm.getValue().lastIndexOf('</box>'), 'inside the outer box');
});

/* Box settings button + nested insertion height (2026-12-31 report):
 * tamasub reads a Box as a Markdown editor too, so its top-right
 * cluster carries the same editor-settings gear as the Body bar
 * (frame border on/off lives in that dialog). And inserting a Box
 * into a Box that already holds controls grows the frame height:
 * that growth must reach CodeMirror (mark.changed), or the lines
 * below keep the old height and the document paints broken. */
const findButtons = el => [el, ...el.children.flatMap(findButtons)]
  .filter(n => n.tagName === 'BUTTON');

test('frame cluster carries the editor settings gear (2026-12-31)', () => {
  const { editor } = makeFlowEditor(boxObj('<box>', '**枠**'));
  // Rebuild with the host port present, like markdown_field mounts it.
  const ports = [];
  editor.options.onOpenSettings = port => ports.push(port);
  const lines = boxObj('<box>', '**枠**');
  const structure = globalThis.FRBMarkdownDocumentStructure(lines, {});
  editor._layoutPreview([...new Set(structure.layouts.values())][0], lines);
  const wrap = editor._findWidgets.at(-1).wrap;
  const gear = findButtons(wrap)
    .find(b => b.title === 'マークダウンエディターの設定');
  assert.ok(gear, 'box top-right cluster has the settings gear');
  assert.equal(gear.textContent, '⚙');
  for (const l of gear.listeners.click || [])
    l.fn({ preventDefault() {}, stopPropagation() {} });
  assert.equal(ports.length, 1, 'gear opens the existing settings dialog');
  assert.equal(ports[0].kind, 'box', 'with this frame scoped port');
  assert.equal(ports[0].border(), true);
  // The host owns the one dialog; the frame gear only calls the port.
  const host = readFileSync(
    new URL('../../generic_editor/markdown_field.mjs', import.meta.url), 'utf8');
  assert.match(host, /onOpenSettings/);
  assert.match(host, /settings\.onclick=\(\)=>openSettings\(null\)/);
});

test('inserting a Box into a Box with controls notifies height (2026-12-31)', () => {
  loadSnippets();
  const lines = ['<box>', '## 見出し', '',
    ...fence({ type: 'number', dataPath: '$', field: 'date_value',
      caption: '日付' }).split('\n'), '',
    ...fence({ type: 'number', dataPath: '$', field: 'text_value',
      caption: 'テキスト' }).split('\n'),
    '</box>'];
  const { cm, editor } = makeFlowEditor(lines);
  const entries = () => (editor._boxSurfaces || [])
    .flatMap(s => s?.currentEntries || []);
  assert.deepEqual(entries().map(e => e.spec?.field),
    ['date_value', 'text_value']);
  const last = entries().at(-1);
  assert.equal(editor._insertSourceAtBoundary(
    { surface: last.surface, point: last.range().to, before: false },
    globalThis.FRBLayoutCore.templates.box), true);
  const value = cm.getValue();
  assert.ok(value.indexOf('ここに文章を書く。') >
    value.indexOf('"field": "text_value"'), 'inner box after the controls');
  assert.ok(value.indexOf('ここに文章を書く。') <
    value.lastIndexOf('</box>'), 'inner box inside the outer box');
  assert.deepEqual(entries().map(e => e.spec?.field || (e.box ? 'box' : '?')),
    ['date_value', 'text_value', 'box']);
  // Height growth inside the frame reaches the CodeMirror mark:
  // a resize signal on the outer (and inner) box wrap forwards to
  // the surface, exactly like a field component wrap already does.
  const outer = editor._fieldComponentMarks.find(e => e.box);
  let changed = 0;
  outer.mark.changed = () => changed++;
  outer.wrap.dispatchEvent(new Event('frb-diagram-resize'));
  assert.ok(changed > 0, 'outer box resize notifies the mark');
  const inner = entries().find(e => e.box);
  changed = 0;
  inner.wrap.dispatchEvent(new Event('frb-diagram-resize'));
  assert.ok(changed > 0, 'inner box resize chains to the mark');
});

test('group ResizeObserver reports height-only growth (2026-12-31)', () => {
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe() {} disconnect() {}
  };
  try {
    const { editor } = makeFlowEditor(boxObj('<box>', '**枠**'));
    const outer = editor._fieldComponentMarks.find(e => e.box);
    let changed = 0;
    outer.mark.changed = () => changed++;
    const observer = observers.at(-1);
    assert.ok(observer, 'group container is observed');
    observer.fn([{ contentRect: { width: 800, height: 100 } }]);
    const afterFirst = changed;
    observer.fn([{ contentRect: { width: 800, height: 220 } }]);
    assert.ok(changed > afterFirst,
      'same width, taller frame still notifies CodeMirror');
  } finally { delete globalThis.ResizeObserver; }
});

/* Button row + heading caret (2026-12-31 report, Trial v12):
 * (1) Editing a Box interior (segment editor) showed the expand
 * button floating above/outside the Box cluster [copy][</>][gear]:
 * that editor created its expansion with no controls, so it fell
 * back to the floating placement (top:-26px) while the cluster
 * sits inside the frame (top:3px). An expansion that lives inside
 * a component with a cluster joins that cluster as its first
 * button, like bounded source already did -- for every surface
 * (Box/Fieldset segment, legend, details, ...), not Box only.
 * (2) The green caret on a heading line sat far above the glyphs:
 * the low-caret cap (max-height:1.7em, meant for the tall replaced
 * group line) also truncated text lines, whose line box includes
 * the heading font-size and padding, and it leaked by descendant
 * selector into nested compact editors. The cap now applies only
 * while the caret is on a replaced-widget line, scoped to this
 * editor's own CodeMirror. Horizontal position was measured exact
 * in headless Chromium; the displacement was vertical. */
test('expansion inside a component joins its cluster (2026-12-31)', () => {
  const editor = Object.create(MarkdownEditor.prototype);
  editor.cm = { getWrapperElement: () => ({ clientWidth: 800, clientHeight: 400 }),
    getScrollInfo: () => ({ left: 0, top: 0 }), scrollTo() {} };
  const wrap = new El('div'); wrap.className = 'frb-source-object';
  const cluster = new El('span'); cluster.className = 'frb-component-controls';
  const copy = new El('button'); cluster.append(copy);
  const node = new El('span'); node.className = 'frb-layout-text';
  wrap.append(cluster, node);
  const input = new El('textarea');
  Object.assign(input, { clientWidth: 100, clientHeight: 50,
    scrollWidth: 100, scrollHeight: 200 });
  const expansion = editor._sourceExpansion(input,
    { frame: node, multiline: true, notify() {} });
  const expand = cluster.children[0];
  assert.ok(expand && expand !== copy,
    'expand is prepended into the existing cluster');
  assert.ok(expand.classList.contains('frb-source-expand-cluster'),
    'cluster placement, not floating');
  assert.ok(!expand.classList.contains('frb-source-expand-floating'));
  assert.equal(node.children.includes(expand), false,
    'expand no longer floats on the interior node');
  expansion.dispose();
  assert.equal(cluster.children.includes(expand), false,
    'dispose removes it from the cluster');
  // No enclosing cluster: the floating fallback is unchanged.
  const lone = new El('span'); const loneInput = new El('textarea');
  Object.assign(loneInput, { clientWidth: 100, clientHeight: 50,
    scrollWidth: 100, scrollHeight: 200 });
  const loneExpansion = editor._sourceExpansion(loneInput,
    { frame: lone, multiline: true, notify() {} });
  assert.ok(lone.children[0]?.classList
    .contains('frb-source-expand-floating'));
  loneExpansion.dispose();
});

test('low caret cap only on replaced-widget lines (2026-12-31)', () => {
  const editor = Object.create(MarkdownEditor.prototype);
  let line = 0;
  editor.cm = { getCursor: () => ({ line, ch: 0 }) };
  const structure = {
    layouts: new Map([[5, {}], [6, {}]]),
    tables: new Map([[8, {}]]),
    html: new Map([[10, {}]]),
    comments: new Map([[12, {}]]),
  };
  const logosLines = new Set([14, 15]);
  const properties = { end: 2 };
  line = 3;
  assert.equal(editor._caretOnWidgetLine(structure, logosLines, properties),
    false, 'heading line is a text line');
  line = 4;
  assert.equal(editor._caretOnWidgetLine(structure, logosLines, properties),
    false, 'plain text line');
  for (const widgetLine of [1, 5, 8, 10, 12, 14]) {
    line = widgetLine;
    assert.equal(
      editor._caretOnWidgetLine(structure, logosLines, properties), true,
      'widget line ' + widgetLine + ' keeps the low caret');
  }
  const css = readFileSync(new URL('../markdown_editor.css', import.meta.url),
    'utf8');
  assert.doesNotMatch(css,
    /:not\(\.frb-markdown-compact\)>\.CodeMirror \.CodeMirror-cursors/,
    'cap no longer leaks into nested compact editors');
  assert.match(css,
    /\.frb-caret-widget-line>\.CodeMirror>\.CodeMirror-scroll>\.CodeMirror-sizer>div>\.CodeMirror-lines>div>\.CodeMirror-cursors>\.CodeMirror-cursor\{max-height:1\.7em\}/,
    'cap scoped to this editor and widget caret state');
  assert.match(css,
    /\.frb-component-controls>\.frb-source-expand\{width:23px;height:23px\}/,
    'expand matches the 23px cluster buttons');
  const js = readFileSync(new URL('../markdown_editor.js', import.meta.url),
    'utf8');
  assert.match(js, /frb-caret-widget-line/,
    'paint toggles the widget-caret state');
});

/* Heading size unification (2026-12-31, Trial v13 report): the same
 * number of '#' must be the same size everywhere -- Box inside and
 * outside, preview and editing. The preview the human pointed at
 * (segment/prose preview, markdown_core.css: h1 1.45em / h2 1.27em /
 * h3 1.12em / h4-h6 1em, line-height 1.4, weight 750) is the
 * standard. Before this, three other scales existed: the document
 * typography (h2 1.769em, which also leaked by descendant selector
 * into nested compact segment editors, so focusing a Box heading
 * grew it from 16.51px to 23px at the 13px document base, row
 * 51.7px with its padding), the compact scale (h2 1.36em), and the
 * readme HTML scale. Document rules are now scoped to this
 * editor's own lines so they cannot leak into a nested editor, and
 * the text caret is capped at a modest 1.85em of the body size
 * (24px at 13px, the low-caret class) instead of spanning the
 * whole heading row; the widget-line cap stays lower (1.7em). */
test('one heading scale: preview is the standard everywhere (2026-12-31)', () => {
  const core = readFileSync(
    new URL('../../markdown_core/markdown_core.css', import.meta.url), 'utf8');
  const doc = readFileSync(
    new URL('../markdown_document.css', import.meta.url), 'utf8');
  const layoutCss = readFileSync(
    new URL('../../layout_core/layout_core.css', import.meta.url), 'utf8');
  // Preview standard (unchanged sizes, h4-h6 now explicit).
  assert.match(core,
    /\.frb-md-heading\{font-weight:750;line-height:1\.4;margin:\.12em 0 \.18em;\}/);
  assert.match(core, /\.frb-md-h1\{font-size:1\.45em\}/);
  assert.match(core, /\.frb-md-h2\{font-size:1\.27em\}/);
  assert.match(core, /\.frb-md-h3\{font-size:1\.12em\}/);
  assert.match(core,
    /\.frb-md-h4,\.frb-md-h5,\.frb-md-h6\{font-size:1em\}/);
  // No second scale survives in the document sheet.
  assert.doesNotMatch(doc,
    /1\.65em|1\.36em|1\.18em|1\.923|1\.769|1\.461|1\.230|1\.153|1\.076/,
    'old compact/document heading scales are gone');
  // Compact, document and readme headings all use the preview scale.
  for (const [level, size] of [[1, '1\\.45'], [2, '1\\.27'], [3, '1\\.12']]) {
    assert.match(doc, new RegExp(
      'pre\\.frb-heading-' + level + '\\{font-size:' + size +
      'em;font-weight:750;line-height:1\\.4;\\}'),
      'compact h' + level + ' matches preview');
    assert.match(doc, new RegExp(
      '--frb-document-h' + level + ':' + size + 'em'),
      'document h' + level + ' matches preview');
  }
  assert.match(doc, /--frb-document-h4:1em;--frb-document-h5:1em;--frb-document-h6:1em/);
  assert.match(doc,
    /pre:is\(\.frb-heading-4,\.frb-heading-5,\.frb-heading-6\)\{font-size:1em;font-weight:750;line-height:1\.4;\}/);
  // Editing row footprint equals the preview footprint: preview is
  // min-height 1.55em plus .12/.18em margins; the edit line is
  // line-height 1.4 plus .12/.33em padding (same 1.85em, glyphs on
  // the same spot), for compact and document lines alike.
  assert.match(doc,
    /pre:is\(\.frb-heading-1,\.frb-heading-2,\.frb-heading-3,\.frb-heading-4,\.frb-heading-5,\.frb-heading-6\)\{padding-top:\.12em;padding-bottom:\.33em;\}/,
    'heading edit padding mirrors the preview footprint');
  // Document rules apply to this editor's own lines only: no
  // descendant selector from the outer CodeMirror into nested
  // compact editors (the leak that grew Box headings on focus).
  assert.doesNotMatch(doc,
    /:not\(\.frb-markdown-compact\)\s*>\s*\.CodeMirror\s+(pre|\.)/,
    'document rules do not leak into nested editors');
  assert.match(doc,
    /:not\(\.frb-markdown-compact\)>\.CodeMirror>\.CodeMirror-scroll>\.CodeMirror-sizer>div>\.CodeMirror-lines>div>\.CodeMirror-code>pre\.frb-heading-2/,
    'document heading rule is scoped to own lines');
  // The layout-widget preview no longer zeroes the heading margin,
  // so its footprint matches the segment preview and the edit row.
  assert.doesNotMatch(layoutCss, /\.frb-md-heading\{margin:0;\}/);
});

test('heading caret is modest, low caret unchanged (2026-12-31)', () => {
  const css = readFileSync(new URL('../markdown_editor.css', import.meta.url),
    'utf8');
  // Every editor's own caret (document, nested compact, standalone
  // compact) is capped at 1.85em of the body size: 24px at the 13px
  // document base, covering heading glyphs without spanning the
  // whole heading row (51.7px before). Body-text carets (22.1px
  // document / 20.1px compact) are below the cap and unchanged.
  assert.match(css,
    /\.frb-markdown-editor>\.CodeMirror>\.CodeMirror-scroll>\.CodeMirror-sizer>div>\.CodeMirror-lines>div>\.CodeMirror-cursors>\.CodeMirror-cursor\{max-height:1\.85em\}/,
    'own-editor caret cap');
  assert.match(css,
    /\.frb-caret-widget-line>\.CodeMirror>\.CodeMirror-scroll>\.CodeMirror-sizer>div>\.CodeMirror-lines>div>\.CodeMirror-cursors>\.CodeMirror-cursor\{max-height:1\.7em\}/,
    'widget-line low caret cap remains the lower one');
});

/* Prose width (2026-12-31, Trial v14 report): 'aa' between two
 * controls stretched to the right end of its row segment, pushing
 * the next control away with a gap that could not be narrowed.
 * Prose now rides the same layout bar as a control/Box: no size
 * token is still auto width to the row end (default unchanged),
 * narrowing writes the existing size= token (XS/S/M/L), and
 * stepping/dragging back past L clears the token to auto again.
 * FULL is never written for prose: a 100% basis would push the
 * next control to the next line, which is the gap being fixed. */
function proseHandle(entry) {
  return entry.wrap.querySelector('.frb-layout-resize-handle');
}
function proseBarKey(entry, key, extra = {}) {
  const handle = proseHandle(entry);
  assert.ok(handle, 'prose width bar exists');
  send(entry.wrap, key, { target: handle, ...extra });
}
function dragProseBar(entry, startWidth, dx) {
  const handle = proseHandle(entry);
  assert.ok(handle, 'prose width bar exists');
  handle.setPointerCapture = () => {};
  handle.hasPointerCapture = () => false;
  entry.wrap.getBoundingClientRect = () => ({ left: 0, right: startWidth,
    top: 0, bottom: 24, width: startWidth, height: 24 });
  const ev = x => ({ button: 0, pointerId: 1, clientX: x,
    preventDefault() {}, stopPropagation() {} });
  for (const l of handle.listeners.pointerdown || []) l.fn(ev(startWidth));
  for (const l of handle.listeners.pointermove || []) l.fn(ev(startWidth + dx));
  for (const l of handle.listeners.pointerup || []) l.fn(ev(startWidth + dx));
}

test('prose width: no size stays auto, Shift+arrows narrow and restore auto', () => {
  const lines = [...fence(amount).split('\n'), '',
    ...Flow.source('aa', false, { mode: 'single_line' }).split('\n'), '',
    ...fence(age).split('\n')];
  const { cm, editor } = makeFlowEditor(lines);
  let run = editor._fieldComponentMarks[1];
  assert.equal(run.flow, true);
  // Default unchanged: auto width to the row end, no size token.
  assert.equal(run.wrap.style.flex, '1 1 120px');
  assert.equal(run.wrap.style.width, 'auto');
  assert.equal(run.wrap.dataset.layoutSize, 'AUTO');
  assert.doesNotMatch(cm.getValue(), /frb-markdown-flow[^\n]*size=/);
  assert.ok(proseHandle(run), 'right-edge bar exists on auto prose');
  // The bar is discoverable on hover (prose has no frame to focus)
  // and its painted line sits on the text row.
  const css = readFileSync(new URL('../markdown_editor.css', import.meta.url), 'utf8');
  assert.match(css,
    /\.frb-document-markdown-run:hover>\.frb-layout-resize-handle\{opacity:1\}/);
  assert.match(css,
    /\.frb-document-markdown-run>\.frb-layout-resize-handle::after\{top:0\}/);
  // Shift+Left from a wide auto run steps to the largest class
  // below the rendered width (600px -> L), not a blind default.
  run.wrap.getBoundingClientRect = () => ({ left: 0, right: 600, top: 0,
    bottom: 24, width: 600, height: 24 });
  proseBarKey(run, 'ArrowLeft', { shiftKey: true });
  assert.match(cm.getValue(), /<!--frb-markdown-flow mode=single_line size=L\naa\n-->/);
  run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.style.width, '360px');
  assert.equal(run.wrap.style.flex, '0 0 360px');
  assert.equal(run.wrap.dataset.layoutSize, 'L');
  proseBarKey(run, 'ArrowLeft', { shiftKey: true });
  assert.match(cm.getValue(), /size=M\naa/);
  run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.style.width, '220px');
  proseBarKey(run, 'ArrowRight', { shiftKey: true });
  assert.match(cm.getValue(), /size=L\naa/);
  // Stepping right past L returns to auto: the token disappears,
  // no size=FULL is written.
  run = editor._fieldComponentMarks[1];
  proseBarKey(run, 'ArrowRight', { shiftKey: true });
  assert.doesNotMatch(cm.getValue(), /frb-markdown-flow[^\n]*size=/);
  run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.style.flex, '1 1 120px');
  assert.equal(run.wrap.dataset.layoutSize, 'AUTO');
  // Read-only prose gets no bar.
  const ro = makeEditor(lines);
  ro.editor._readonly = true; ro.sync();
  assert.equal(proseHandle(ro.editor._fieldComponentMarks[1]), null);
});

test('prose width in a Box: dragging the right edge narrows aa, dragging out restores auto', () => {
  const date = { type: 'number', dataPath: '$.data', field: 'box_date',
    caption: '日付（Box内）', size: 'S' };
  const text = { type: 'number', dataPath: '$.data', field: 'box_text',
    caption: 'テキスト（Box内）', size: 'M' };
  const lines = ['<box>', ...fence(date).split('\n'), '',
    ...Flow.source('aa', false, { mode: 'single_line' }).split('\n'), '',
    ...fence(text).split('\n'), '</box>'];
  const { cm, editor } = makeFlowEditor(lines);
  const entries = () => (editor._boxSurfaces || [])
    .flatMap(s => s?.currentEntries || []);
  let run = entries().find(e => e.flow);
  assert.ok(run, 'aa is a prose object inside the box');
  assert.equal(run.wrap.style.flex, '1 1 120px', 'auto by default in the box');
  assert.equal(run.wrap.parentNode,
    entries().find(e => e.spec?.field === 'box_text').wrap.parentNode,
    'aa and the next control share the box flow');
  // Drag the right edge left: 500px auto -> 140px, snaps to S.
  dragProseBar(run, 500, -360);
  assert.match(cm.getValue(),
    /<!--frb-markdown-flow mode=single_line size=S\naa\n-->/,
    'size token written inside the box, text untouched');
  run = entries().find(e => e.flow);
  assert.equal(run.wrap.style.width, '120px');
  assert.equal(run.wrap.dataset.layoutSize, 'S');
  // Drag back out past L: auto again, token cleared.
  dragProseBar(run, 120, 580);
  assert.doesNotMatch(cm.getValue(), /frb-markdown-flow[^\n]*size=/);
  run = entries().find(e => e.flow);
  assert.equal(run.wrap.style.flex, '1 1 120px');
  assert.equal(run.wrap.dataset.layoutSize, 'AUTO');
});

test('sized prose keeps its size through text edit and break toggle', () => {
  const lines = [...fence(amount).split('\n'), '',
    ...Flow.source('aa', false, { mode: 'single_line', size: 'XS' }).split('\n'), '',
    ...fence(age).split('\n')];
  const { cm, editor } = makeFlowEditor(lines);
  let run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.style.width, '80px');
  // Editing the text must not drop the width.
  editor._openFlowMarkdown(run, null, 'text-end');
  editor._inlineEdit.editor._raw = 'bb';
  editor.commitPendingEdits();
  assert.match(cm.getValue(), /<!--frb-markdown-flow mode=single_line size=XS\nbb\n-->/);
  run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.style.width, '80px', 'width survives save/reload of the entry');
  // Enter at the bar breaks after the prose, size kept; Delete joins.
  proseBarKey(run, 'Enter');
  assert.match(cm.getValue(),
    /<!--frb-markdown-flow break-after mode=single_line size=XS\nbb\n-->/);
  run = editor._fieldComponentMarks[1];
  assert.equal(run.wrap.nextElementSibling.classList.contains('frb-layout-break'), true);
  proseBarKey(run, 'Delete');
  assert.match(cm.getValue(), /<!--frb-markdown-flow mode=single_line size=XS\nbb\n-->/);
});

test('prose bar keys stay on the bar; rebind after edit does not stack listeners', () => {
  const lines = [...fence(amount).split('\n'), '',
    ...Flow.source('aa', false, { mode: 'single_line', size: 'M' }).split('\n'), '',
    ...fence(age).split('\n')];
  const { cm, editor } = makeFlowEditor(lines);
  const run = editor._fieldComponentMarks[1];
  const before = cm.getValue();
  editor._openFlowMarkdown(run, null, 'text-end');
  const input = editor._inlineEdit.editor.cm.getInputField();
  // Shift+Enter / Shift+Left inside the text editor are text
  // operations, never a break toggle or a resize.
  send(editor._inlineEdit.host, 'Enter', { target: input, shiftKey: true });
  send(editor._inlineEdit.host, 'ArrowLeft', { target: input, shiftKey: true });
  assert.equal(cm.getValue(), before);
  editor.commitPendingEdits();
  assert.equal(cm.getValue(), before);
  // The session-end preview rebinds the layout; exactly one layout
  // keydown listener may live on the wrap afterwards.
  const after = editor._fieldComponentMarks[1];
  assert.equal(after, run, 'unchanged commit retains the entry');
  assert.equal((after.wrap.listeners.keydown || []).filter(l => l.capture).length, 1);
  proseBarKey(after, 'ArrowLeft', { shiftKey: true });
  assert.match(cm.getValue(), /size=S\naa/, 'one Shift+Left steps exactly once');
});

test('row spacing tightened: one 6px unit, caption close to input (2026-12-31)', () => {
  // tamasub (Trial v15): rows inside a Box read too airy -- prose +
  // date, explicit break, prose + number. Measured with the real CSS
  // in headless Chromium before the fix: row pitch 82.2px, the blank
  // between the input and the next row 20px (explicit break = two
  // 10px row-gap units), caption box 22.1px and input 36.1px because
  // the document prose line-height (1.7) leaked into the field
  // components through line-height:inherit. The same control in Form
  // is caption 16.8px + 4px + input 29px, so the Markdown height was
  // a place-dependent difference, not the component's own size.
  // One vertical unit is now 6px everywhere (surface row-gap, frame
  // interior row-gap, Form field margin), an explicit break reads as
  // 12px, the caption sits 2px above its input, and a field keeps
  // its own line-height ratio (1.35, caption 1.4) at the document
  // font size instead of inheriting the prose ratio.
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const css = read('../markdown_editor.css');
  assert.match(css, /\.frb-field-widget-group\{[^}]*row-gap:6px/);
  assert.doesNotMatch(css, /\.frb-field-widget-group\{[^}]*row-gap:10px/);
  const boxCss = read('../../box_component/box_component.css');
  assert.match(boxCss, /\.frb-layout-box\{[^}]*row-gap:6px;column-gap:10px[^}]*padding:10px/);
  const layoutCss = read('../../layout_core/layout_core.css');
  assert.match(layoutCss, /\.frb-layout-fieldset\{[^}]*row-gap:6px;column-gap:10px[^}]*margin:2px 0;padding:10px 12px 12px/);
  // Every caption-bearing field component: 2px caption margin, and in
  // Markdown the component's own line-height ratio, not inherit.
  for (const [file, field, label] of [
    ['../../editor_contract/string_field.css', 'frb-string-field', null],
    ['../../boolean_box/boolean_box.css', 'frb-boolean-field', 'frb-boolean-label'],
    ['../../combo_box/combo_box.css', 'frb-combo-box-field', 'frb-combo-box-label'],
    ['../../multi_select/multi_select.css', 'frb-multi-select-field', 'frb-multi-select-label'],
    ['../../string_array/string_array.css', 'frb-string-array-field', 'frb-string-array-label'],
    ['../../asset_approval/asset_approval.css', 'frb-asset-approval', 'frb-asset-approval-label'],
  ]) {
    const sheet = read(file);
    assert.match(sheet, /margin:0 0 2px/, file + ' caption margin');
    assert.doesNotMatch(sheet, /margin:0 0 4px/, file + ' old caption margin');
    assert.match(sheet, new RegExp(
      '\\.frb-markdown-editor \\.' + field + '\\{[^}]*line-height:1\\.35[;}]'),
      file + ' field line-height');
    assert.doesNotMatch(sheet, /line-height:inherit/,
      file + ' no prose line-height leak');
    if (label) assert.match(sheet, new RegExp(
      '\\.frb-markdown-editor \\.' + field + '>\\.' + label +
      '\\{font-size:inherit;line-height:1\\.4;?\\}'), file + ' caption line-height');
  }
  // String field caption is a bare label element.
  assert.match(read('../../editor_contract/string_field.css'),
    /\.frb-markdown-editor \.frb-string-field>label\{font-size:inherit;line-height:1\.4;?\}/);
  // Boolean toggle size is untouched by the tightening.
  assert.match(read('../../boolean_box/boolean_box.css'),
    /\.frb-boolean-toggle\{[^}]*width:38px;height:22px/);
  // Form native fields share the same unit: 2px caption gap, 6px
  // between fields (the wrap-row gap the Markdown surface uses).
  const hostCss = read('../../generic_editor/editor.css');
  assert.match(hostCss, /\.field\{[^}]*gap:2px;margin-bottom:6px/);
});

test('box segment prose aligns when the segment is inserted after preview (2026-12-31)', () => {
  // tamasub (Trial v16 applied): inside a Box, prose beside a captioned
  // control sat at caption height right after loading, and dropped to
  // the value row only when the cursor was placed. Measured in
  // headless Chromium with the real CSS: preview prose top was 20.2px
  // above the value anchor (caption 18.2px + 2px gap, no margin), the
  // cursor-path align set marginTop 23px and the prose centred on the
  // 29.5px anchor. Cause: a frame segment aligned only once, by
  // requestAnimationFrame right after building the preview. A segment
  // built for a line CodeMirror has not rendered yet is not connected
  // at that frame, alignDocumentRows returns without measuring, and
  // nothing retried when the widget was inserted on scroll. The Body
  // surface already watches its group with a ResizeObserver; the frame
  // segment (Box / Fieldset, any depth) must do the same, so insertion
  // and later size changes align without a cursor.
  globalThis.FRBLayoutCore = RealLayoutCore;
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; observers.push(this); }
    observe(el) { this.el = el; }
    disconnect() { this.disconnected = true; }
    fire(width, height) { this.cb([{ contentRect: { width, height } }]); }
  };
  try {
    const inBox = { type: 'number', dataPath: '$.data', field: 'box_age', caption: '数値（Box内）', size: 'M' };
    const lines = ['<box>',
      ...Flow.source('aaaa', false, { mode: 'single_line', size: 'XS' }).split('\n'), '',
      ...fence(inBox).split('\n'), '</box>'];
    const { cm, editor } = makeEditor(lines);
    editor._marks = []; editor._classes = []; editor._grids = []; editor._boxFieldEntries = [];
    const structure = globalThis.FRBMarkdownDocumentStructure(cm.lines, {});
    const block = [...new Set(structure.layouts.values())][0];
    editor._layoutPreview(block, cm.lines);
    const entries = editor._boxSurfaces[0].entries();
    const run = entries.find(e => e.flow), field = entries.find(e => e.spec);
    assert.ok(run && field, 'prose and control mounted in the segment');
    const group = run.wrap.parentNode;
    assert.equal(field.wrap.parentNode, group);
    // Geometry as measured: caption 18.2px + 2px gap puts the value
    // anchor at 20.2px, anchor height 29.5px, prose row 24px.
    const anchor = new El('div');
    anchor.parentNode = field.wrap;
    anchor.getBoundingClientRect = () => ({ left: 100, right: 320, top: 20.2, bottom: 49.7, width: 220, height: 29.5 });
    const fieldQuery = field.wrap.querySelector.bind(field.wrap);
    field.wrap.querySelector = sel => sel === '[data-frb-flow-value-anchor]' ? anchor : fieldQuery(sel);
    field.wrap.getBoundingClientRect = () => ({ left: 100, right: 320, top: 0, bottom: 49.7, width: 220, height: 49.7 });
    run.wrap.getBoundingClientRect = () => {
      const top = Number(run.wrap.dataset.flowValueOffset || 0);
      return { left: 0, right: 80, top, bottom: top + 24, width: 80, height: 24 };
    };
    assert.equal(run.wrap.style.marginTop, undefined,
      'preview align already ran before insertion geometry existed');
    const observer = observers.find(o => o.el === group);
    assert.ok(observer, 'segment group is watched for insertion/resize');
    observer.fire(600, 120);
    assert.equal(run.wrap.style.marginTop, '23px',
      'insertion aligns prose to the value row without a cursor');
    // Same size again: no re-align churn, margin stays.
    observer.fire(600, 120);
    assert.equal(run.wrap.style.marginTop, '23px');
    // Repaint disposal disconnects the watcher with its surface.
    editor._clearPaint();
    assert.equal(observer.disconnected, true);
  } finally {
    delete globalThis.ResizeObserver;
  }
});

test('document find selects the hit characters and F3 steps from anywhere (2026-12-31)', () => {
  // tamasub (Trial v17): searching aaxxxaa found 1/1 inside a Box
  // prose object, but nothing showed WHICH characters matched, and
  // F3 did not visibly move. Cause: a hit inside any widget painted
  // the whole widget wrap, and the Box frame's opaque surface
  // covered that paint; F3 was only heard on the editor root while
  // the bar was open. The current hit must be character-level
  // (highlight + real selection) on every surface the source search
  // reaches -- plain text, Box prose, control caption -- and
  // F3 / Shift+F3 must step from the search bar, the editor, or
  // outside the editor root, resuming after the bar was closed.
  globalThis.FRBLayoutCore = RealLayoutCore;
  const spec = { type: 'number', dataPath: '$.data', field: 'find_age',
    caption: 'aaxxxaa 数値', size: 'M' };
  const lines = ['まえ aaxxxaa うしろ', '<box>',
    ...Flow.source('xx aaxxxaa yy aaxxxaa', false,
      { mode: 'single_line' }).split('\n'),
    '</box>', '', ...fence(spec).split('\n')];
  const { cm, editor, sync } = makeEditor(lines);
  editor._marks = []; editor._classes = []; editor._grids = [];
  editor._boxFieldEntries = []; editor._boxSurfaces = [];
  editor._findWidgets = [];
  editor._syncFieldComponents(cm.lines,
    globalThis.FRBMarkdownDocumentStructure(cm.lines, {}));
  // The registry mock mounts no caption label; the real component
  // renders one, so stand it in.
  const control = editor._fieldComponentMarks.find(e => e.spec);
  const caption = new El('span'); caption.textContent = 'aaxxxaa 数値';
  control.wrap.append(caption);
  const box = editor._fieldComponentMarks.find(e => e.box);
  assert.ok(box && control, 'box and control mounted: '+JSON.stringify(editor._fieldComponentMarks.map(e=>[e.box,e.flow,e.spec?.field])));

  const selections = [];
  Object.assign(cm, {
    on() {}, operation: fn => fn(), refresh() {}, scrollTo() {},
    lineCount: () => cm.lines.length,
    getSelection: () => '', getScrollInfo: () => ({ left: 0, top: 0 }),
    getScrollerElement: () => editor.root, scrollIntoView() {},
    setSelection: (from, to) => selections.push([from, to]),
    markText: (from, to, opts) => ({ from, to, opts, cleared: false,
      find() { return this.cleared ? null : { from, to }; },
      clear() { this.cleared = true; }, changed() {} }),
  });
  const docKeys = [];
  const realAdd = document.addEventListener;
  document.addEventListener = (name, fn, capture) => {
    if (name === 'keydown') docKeys.push({ fn, capture: !!capture });
  };
  const registry = new Map();
  globalThis.CSS = { highlights: registry };
  globalThis.Highlight = class {
    constructor(...ranges) { this.ranges = ranges; }
    get size() { return this.ranges.length; }
  };
  document.createRange = () => ({
    setStart(node, offset) { this.startNode = node; this.startOffset = offset; },
    setEnd(node, offset) { this.endNode = node; this.endOffset = offset; },
    toString() {
      return String(this.startNode.textContent ?? '')
        .slice(this.startOffset, this.endOffset);
    },
    getBoundingClientRect: () =>
      ({ left: 0, right: 50, top: 0, bottom: 20, width: 50, height: 20 }),
  });
  const windowSelection = { ranges: [], anchorNode: null,
    removeAllRanges() { this.ranges = []; this.anchorNode = null; },
    addRange(range) { this.ranges.push(range); this.anchorNode = range.startNode; } };
  globalThis.getSelection = () => windowSelection;
  try {
    editor._findHits = []; editor._findIndex = -1; editor._findMarks = [];
    editor._mountFind();
    editor._findInput.select = () => {};
    editor._findInput.value = '';
    editor.openFind();
    editor._findInput.value = 'aaxxxaa';
    for (const l of editor._findInput.listeners.input || [])
      l.fn({ isComposing: false });
    const original = cm.getValue();
    assert.equal(editor._findHits.length, 4, 'plain + box prose x2 + caption');
    assert.equal(editor._findStatus.textContent, '1 / 4');
    // Character-level assignment on every surface, in source order.
    assert.deepEqual(editor._findAssignments.map(a =>
      a.kind === 'text' ? [a.kind, a.start, a.end] : [a.kind]),
      [['cm'], ['text', 3, 10], ['text', 14, 21], ['text', 0, 7]]);
    assert.equal(box.wrap.classList.contains('frb-find-current'), false,
      'the whole Box is not painted');
    assert.equal(box.wrap.classList.contains('frb-find-hit'), false);
    assert.equal(registry.get('frb-find-hit')?.size, 3,
      'non-current widget hits are character highlights');
    assert.deepEqual(selections.at(-1),
      [{ line: 0, ch: 3 }, { line: 0, ch: 10 }],
      'current plain hit is really selected in CodeMirror');

    const f3 = (extra = {}) => {
      let prevented = false;
      const event = { key: 'F3', target: document.body, isComposing: false,
        preventDefault() { prevented = true; }, stopPropagation() {},
        stopImmediatePropagation() {}, ...extra };
      for (const l of docKeys) if (l.capture) l.fn(event);
      return prevented;
    };
    assert.ok(docKeys.some(l => l.capture),
      'F3 is heard at document capture, before ancestor handlers');
    assert.equal(f3(), true, 'browser F3 is prevented');
    assert.equal(editor._findStatus.textContent, '2 / 4');
    assert.equal(registry.get('frb-find-current')?.ranges[0]?.toString(),
      'aaxxxaa', 'current Box hit is a character highlight');
    assert.equal(windowSelection.ranges[0]?.toString(), 'aaxxxaa',
      'current Box hit is really selected');
    assert.equal(f3({ shiftKey: true }), true);
    assert.equal(editor._findStatus.textContent, '1 / 4', 'Shift+F3 goes back');
    f3(); f3(); f3();
    assert.equal(editor._findStatus.textContent, '4 / 4', 'caption hit');
    f3();
    assert.equal(editor._findStatus.textContent, '1 / 4', 'wraps around');
    // IME composition and modified F3 are not find steps.
    f3({ isComposing: true }); f3({ ctrlKey: true }); f3({ altKey: true });
    assert.equal(editor._findStatus.textContent, '1 / 4');
    // Closing keeps the query: F3 resumes at the next hit without
    // stealing focus from wherever the user is.
    editor._closeFind();
    assert.equal(registry.has('frb-find-hit'), false, 'highlights cleared');
    const outside = new El('input'); document.body.append(outside);
    outside.focus();
    assert.equal(f3({ target: outside }), true);
    assert.equal(editor._findBar.hidden, false, 'bar reopens');
    assert.equal(editor._findStatus.textContent, '2 / 4', 'resumes at next');
    assert.equal(document.activeElement, outside, 'focus is not stolen');
    assert.equal(cm.getValue(), original, 'find never rewrites the source');
  } finally {
    document.addEventListener = realAdd;
    delete document.createRange;
    delete globalThis.CSS; delete globalThis.Highlight;
    delete globalThis.getSelection;
  }
});

/* Comment as a document object on every surface (2026-12-31):
 * tamasub inserted '<!-- コメント -->' inside a Box and it stayed
 * literal text in the preview -- the frame segment items were
 * field/prose/frame only, so the comment fell into a prose chunk
 * (or, alone in the box, the static preview) and renderCell showed
 * the marker itself. A real comment is an ordinary document
 * object like a control, a prose run and a box: same entry, same
 * caret/selection/deletion, on the Body and inside any frame. */
test('comment is a document object on the body and inside frames', () => {
  globalThis.FRBLayoutCore = RealLayoutCore;
  // Body, between controls with no blank lines around it.
  const lines = [...fence(age).split('\n'), '<!-- Bodyのコメント -->',
    ...fence(amount).split('\n')];
  const { cm, editor, sync } = makeEditor(lines); sync();
  assert.deepEqual(editor._fieldComponentMarks.map(
    e => e.comment ? 'comment:' + e.text : e.spec?.field),
    ['age', 'comment:Bodyのコメント', 'amount']);
  const bodyComment = editor._fieldComponentMarks[1];
  assert.equal(bodyComment.wrap.classList.contains('frb-comment-preview'), true);
  assert.equal(bodyComment.wrap.querySelector('.frb-comment-marker-text')
    .textContent, 'Bodyのコメント');
  // Editing the comment source round-trips through the entry.
  bodyComment.replace('<!-- 書き換えた -->');
  assert.match(cm.getValue(), /<!-- 書き換えた -->/);
  assert.deepEqual(editor._fieldComponentMarks.map(
    e => e.comment ? e.text : e.spec?.field),
    ['age', '書き換えた', 'amount']);
  // Hidden comments stay entries (caret/selection still see the
  // object) with an empty wrap; showing them rebuilds the band.
  editor._commentsVisible = false; sync();
  assert.equal(editor._fieldComponentMarks[1].comment, true);
  assert.equal(editor._fieldComponentMarks[1].wrap.classList
    .contains('frb-comment-hidden'), true);
  editor._commentsVisible = true; sync();
  assert.equal(editor._fieldComponentMarks[1].wrap.classList
    .contains('frb-comment-preview'), true);
  // Alone in a box (the reported screenshot), beside a control and
  // prose, in a fieldset, and in a nested box: never literal text.
  for (const [label, frameLines] of [
    ['box only', ['<box>', '<!-- コメント -->', '</box>']],
    ['box with control', ['<box>', 'まえの文章', '',
      ...fence(boxAge).split('\n'), '', '<!-- 箱のコメント -->', '',
      'あとの文章', '</box>']],
    ['fieldset', ['<fieldset>', '<legend>題</legend>',
      '<!-- 枠のコメント -->', '</fieldset>']],
    ['nested box', ['<box>', '<box>', '<!-- 内側のコメント -->',
      '</box>', '</box>']],
    ['multiline in box', ['<box>', '<!-- ', '一行目', '二行目', '-->',
      '</box>']],
  ]) {
    const made = makeEditor(frameLines);
    made.editor._marks = []; made.editor._classes = [];
    made.editor._grids = []; made.editor._boxFieldEntries = [];
    made.editor._boxSurfaces = [];
    const structure = globalThis.FRBMarkdownDocumentStructure(
      made.cm.lines, {});
    made.editor._layoutPreview(
      [...new Set(structure.layouts.values())][0], made.cm.lines);
    const all = (made.editor._boxSurfaces || [])
      .flatMap(s => s?.currentEntries || []);
    const comment = all.find(e => e.comment);
    assert.ok(comment, label + ': comment entry exists');
    assert.equal(comment.wrap.classList.contains('frb-comment-preview'),
      true, label + ': comment preview, not literal text');
    assert.ok(comment.wrap.querySelector('.frb-comment-marker-text')
      .textContent.length, label + ': marker text shown');
    const proseText = [];
    const walk = el => { if (el.classList?.contains('frb-box-prose'))
      proseText.push(el.children[0]?.textContent || '');
      for (const c of el.children || []) walk(c); };
    walk(comment.wrap.parentNode);
    assert.ok(!proseText.join('\n').includes('<!--'),
      label + ': no literal comment marker in prose chunks');
    // Source edit splices back into the frame, tags preserved.
    comment.replace('<!-- 編集後 -->');
    assert.match(made.cm.getValue(), /<!-- 編集後 -->/,
      label + ': edit round-trips');
    assert.match(made.cm.getValue(), /<\/(?:box|fieldset)>/,
      label + ': frame tags preserved');
  }
});

test('comment insertion and paste at a frame caret land inside the frame', () => {
  loadSnippets();
  const { cm, editor, entries } = makeBoxEditor(boxLines());
  editor._openFlowMarkdown(entries()[0], null, 'after');
  assert.equal(editor._insertSnippetAtDocumentCaret('comment'), true);
  const value = cm.getValue();
  assert.ok(value.indexOf('<!-- コメント -->') >
    value.indexOf('"field": "box_age"'), 'inserted after the caret object');
  assert.ok(value.indexOf('<!-- コメント -->') <
    value.indexOf('"field": "box_amount"'), 'inside the box, not the body');
  assert.ok(entries().some(e => e.comment && e.text === 'コメント'),
    'inserted comment is an object in the box');
  // Pasting a copied comment at the caret inserts it as an object,
  // not as literal marker text inside a prose draft.
  editor._openFlowMarkdown(entries()[0], null, 'after');
  const host = editor._inlineEdit.host;
  let prevented = false;
  const event = { clipboardData: { getData: () => '<!-- 貼ったコメント -->' },
    preventDefault() { prevented = true; }, stopPropagation() {},
    stopImmediatePropagation() {} };
  for (const l of host.listeners.paste || []) l.fn(event);
  assert.equal(prevented, true, 'comment paste is an object paste');
  assert.ok(cm.getValue().includes('<!-- 貼ったコメント -->'));
  assert.ok(entries().some(e => e.comment && e.text === '貼ったコメント'),
    'pasted comment is an object in the box');
});
