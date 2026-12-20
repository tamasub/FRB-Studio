import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../component_layout_manager.js', import.meta.url), 'utf8');
new Function(src)();
const L = globalThis.FRBComponentLayoutManager;

const sizeDefinitions = { namespace:'common.view.size', def_type:'ViewSizeDef', unit:'px',
  definitions:{ standard:{ grid:{XS:60,S:100,M:160,L:280,FULL:'FULL'},
                            editor:{XS:80,S:120,M:220,L:360,FULL:'FULL'} } } };
const personView = { namespace:'common.person', fields:{
  age:{grid:{size:'XS'},editor:{size:'XS'}},
  address:{grid:{size:'L'},editor:{size:'FULL'}} } };

test('document size wins over common ViewDef', () => {
  const r = L.resolve({spec:{field:'age',size:'L'},commonViewDefs:[personView],sizeDefinitions,defaultSize:'S'});
  assert.equal(r.size,'L'); assert.equal(r.source,'document'); assert.equal(r.width,360);
});
test('removing document size lets common ViewDef apply', () => {
  const r = L.resolve({spec:{field:'age'},commonViewDefs:[personView],sizeDefinitions,defaultSize:'S'});
  assert.equal(r.size,'XS'); assert.equal(r.source,'common'); assert.equal(r.width,80);
});
test('common lookup also matches item_definition name', () => {
  const r = L.resolve({spec:{field:'x',item_definition:'address'},commonViewDefs:[personView],sizeDefinitions});
  assert.equal(r.size,'FULL'); assert.equal(r.width,'FULL');
});
test('no document/common size falls back to component default', () => {
  const r = L.resolve({spec:{field:'unknown'},commonViewDefs:[personView],sizeDefinitions,defaultSize:'S'});
  assert.equal(r.size,'S'); assert.equal(r.source,'default'); assert.equal(r.width,120);
});
test('invalid document size is ignored, break_after is a relation flag', () => {
  const r = L.resolve({spec:{field:'age',size:'XL',break_after:true},commonViewDefs:[personView],sizeDefinitions});
  assert.equal(r.size,'XS'); assert.equal(r.breakAfter,true);
});
test('drag width snaps to size classes, far right means FULL', () => {
  assert.equal(L.snapWidth(90,sizeDefinitions),'XS');
  assert.equal(L.snapWidth(200,sizeDefinitions),'M');
  assert.equal(L.snapWidth(340,sizeDefinitions),'L');
  assert.equal(L.snapWidth(900,sizeDefinitions),'FULL');
});
test('arrow step moves one class and clamps', () => {
  assert.equal(L.stepSize('M',1),'L');
  assert.equal(L.stepSize('XS',-1),'XS');
  assert.equal(L.stepSize('FULL',1),'FULL');
});
test('fallback sizes match ViewSizeDef standard editor values', () => {
  assert.deepEqual({...L.STANDARD_EDITOR_SIZES},{XS:80,S:120,M:220,L:360,FULL:'FULL'});
});

const css = readFileSync(new URL('../component_layout_manager.css', import.meta.url), 'utf8');
function fakeWrap(){
  const classes=new Set();
  return {style:{},dataset:{},classList:{
    add:c=>classes.add(c),
    toggle:(c,on)=>{on?classes.add(c):classes.delete(c);},
    contains:c=>classes.has(c)}};
}

test('apply never lets flex shrink the item below its size class', () => {
  const wrap=fakeWrap();
  L.apply(wrap,L.resolve({spec:{break_after:true},sizeDefinitions,defaultSize:'M'}));
  assert.equal(wrap.style.width,'220px');
  assert.equal(wrap.style.flex,'0 0 220px');
  assert.equal(wrap.classList.contains('frb-layout-break-after'),true);
  const full=fakeWrap();
  L.apply(full,L.resolve({spec:{size:'FULL'},sizeDefinitions}));
  assert.equal(full.style.flex,'0 0 100%');
});

test('drag floor is the XS class, not a narrower CSS floor', () => {
  assert.equal(L.dragFloor(sizeDefinitions),80);
  assert.equal(L.dragFloor(null),80);
  assert.equal(L.snapWidth(L.dragFloor(sizeDefinitions),sizeDefinitions),'XS');
  // Arrow keys can always step back up from the minimum.
  assert.equal(L.stepSize('XS',1),'S');
});

test('break-after uses a full-width spacer, not auto margin (regression)', () => {
  // Measured in a real DOM: margin-right:auto is distributed after
  // line breaking, so the next item stayed on the same line (x=448 in
  // a 900px flow) and only the gap grew. A 100%-basis spacer wraps.
  assert.doesNotMatch(css,/\{margin-right:auto\}/);
  assert.match(css,/\.frb-layout-break\{flex:0 0 100%;height:0/);
  assert.doesNotMatch(css,/margin-right:calc/);
  assert.match(css,/\.frb-layout-item\{[^}]*flex-shrink:0/);
  assert.doesNotMatch(src,/flex='0 1 /);
  assert.doesNotMatch(src,/Math\.max\(60,/);
});

test('minimum width keeps label wrappable and handle grabbable', () => {
  assert.match(css,/min-width:min\(80px,100%\)/);
  assert.match(css,/\.frb-layout-item>label\{overflow-wrap:anywhere\}/);
  // Handle: 14px wide at right:-6px leaves 8px inside the item.
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*right:-6px;width:14px/);
});

test('single-line input Enter breaks, Delete at caret end joins the next line', () => {
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'single-line'}),{break_after:true});
  // The bar is a cursor behind the component: Delete with nothing
  // ahead of the caret clears the break (年齢の後ろでDelete).
  assert.deepEqual(L.layoutKeyAction({key:'Delete',targetKind:'single-line',caretAtEnd:true}),{break_after:null});
  // Delete with text ahead, Backspace and arrows stay text editing.
  for(const key of ['Delete','Backspace','ArrowLeft','ArrowRight','a'])
    assert.equal(L.layoutKeyAction({key,targetKind:'single-line'}),null,key);
  assert.equal(L.layoutKeyAction({key:'Backspace',targetKind:'single-line',caretAtEnd:true}),null);
  // Shift+Enter toggles from any focus position.
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'single-line',shiftKey:true}),{break_after:true});
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'single-line',shiftKey:true,breakAfter:true}),{break_after:null});
  // IME conversion Enter and modified Enter never break.
  assert.equal(L.layoutKeyAction({key:'Enter',targetKind:'single-line',isComposing:true}),null);
  assert.equal(L.layoutKeyAction({key:'Enter',targetKind:'single-line',ctrlKey:true}),null);
  assert.equal(L.caretAtEnd({value:'111',selectionStart:3,selectionEnd:3}),true);
  assert.equal(L.caretAtEnd({value:'111',selectionStart:1,selectionEnd:1}),false);
  assert.equal(L.caretAtEnd({value:'111',selectionStart:0,selectionEnd:3}),false);
  assert.equal(L.caretAtEnd({value:'111'}),false);
});

test('handle Enter/Delete and Shift+arrows are layout operations; plain arrows are navigation', () => {
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'handle'}),{break_after:true});
  assert.deepEqual(L.layoutKeyAction({key:'Delete',targetKind:'handle'}),{break_after:null});
  assert.deepEqual(L.layoutKeyAction({key:'Backspace',targetKind:'handle'}),{break_after:null});
  assert.equal(L.layoutKeyAction({key:'ArrowRight',targetKind:'handle'}),null);
  assert.equal(L.layoutKeyAction({key:'ArrowLeft',targetKind:'handle'}),null);
  assert.deepEqual(L.layoutKeyAction({key:'ArrowRight',targetKind:'handle',shiftKey:true}),{sizeStep:1});
  assert.deepEqual(L.layoutKeyAction({key:'ArrowLeft',targetKind:'handle',shiftKey:true}),{sizeStep:-1});
  assert.equal(L.layoutKeyAction({key:'ArrowRight',targetKind:'single-line',shiftKey:true}),null);
});

test('controls keep native activation, Delete clears, Shift+Enter toggles', () => {
  for(const key of ['Enter','ArrowLeft','ArrowRight'])
    assert.equal(L.layoutKeyAction({key,targetKind:'control'}),null,'control '+key);
  assert.deepEqual(L.layoutKeyAction({key:'Delete',targetKind:'control'}),{break_after:null});
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'control',shiftKey:true,breakAfter:true}),{break_after:null});
  for(const key of ['Enter','Delete','Backspace','ArrowLeft','ArrowRight'])
    assert.equal(L.layoutKeyAction({key,targetKind:'editable'}),null,'editable '+key);
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'editable',shiftKey:true}),{break_after:true});
});

test('key target classification separates input, control and frame', () => {
  const el=(tagName,type,parentNode=null)=>({tagName,type,parentNode,getAttribute:()=>null});
  const wrap=el('DIV');
  const handle={};
  assert.equal(L.keyTargetKind(handle,handle,wrap),'handle');
  assert.equal(L.keyTargetKind(handle,el('INPUT','text',wrap),wrap),'single-line');
  assert.equal(L.keyTargetKind(handle,el('INPUT','checkbox',wrap),wrap),'control');
  assert.equal(L.keyTargetKind(handle,el('INPUT','radio',wrap),wrap),'control');
  assert.equal(L.keyTargetKind(handle,el('BUTTON','button',wrap),wrap),'control');
  assert.equal(L.keyTargetKind(handle,el('TEXTAREA','',wrap),wrap),'editable');
  assert.equal(L.keyTargetKind(handle,el('DIV','',wrap),wrap),'frame');
  // An input inside a contenteditable ancestor (Markdown fence widget)
  // is still a single-line input: the walk stops at the wrap.
  const editableAncestor=el('DIV');editableAncestor.isContentEditable=true;
  const mdWrap=el('DIV','',editableAncestor);
  assert.equal(L.keyTargetKind(handle,el('INPUT','text',mdWrap),mdWrap),'single-line');
});

test('wrap capture consumes layout keys before ancestor editors', () => {
  // Capture phase on the wrap: CodeMirror (ancestor) must never see a
  // layout Enter, and the input's own stopPropagation cannot pre-empt it.
  assert.match(src,/wrap\.addEventListener\('keydown',[\s\S]*?\},true\);/);
  assert.match(src,/e\.stopImmediatePropagation/);
  // Clicking/dragging the handle must focus it (preventDefault alone
  // left focus on CodeMirror's hidden textarea).
  assert.match(src,/handle\.focus\(\{preventScroll:true\}\)/);
  // Button click from Enter/Space is swallowed, never bubbles to host.
  assert.match(src,/handle\.addEventListener\('click'/);
});

test('property grid has no width/break rows, saved values are kept', () => {
  const registry=readFileSync(new URL('../../editor_contract/field_registry.js',import.meta.url),'utf8');
  assert.doesNotMatch(registry,/幅サイズ（空=共通ViewDef）/);
  assert.doesNotMatch(registry,/label:'後で改行'/);
  // Persistence keys remain, so drag/Enter results still save and a
  // settings publish never strips size/break_after from the spec.
  assert.match(registry,/commonConfigKeys=\['caption','size','break_after','text_after'\]/);
  assert.match(registry,/const draft=applyBinding\[mode\]\(\{\.\.\.spec,/);
});

test('bind: input Enter breaks, Delete at caret end clears, mid-text Delete does not', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},
    focus(opts){this.focused=opts;}};
  globalThis.document={createElement:()=>handle};
  try{
    const patches=[];
    L.bind(wrap,{spec:{field:'age'},sizeDefinitions,onLayout:p=>patches.push(p)});
    assert.equal(listeners.keydown.capture,true);
    const input={tagName:'INPUT',type:'text',value:'111',selectionStart:1,selectionEnd:1,parentNode:wrap,getAttribute:()=>null};
    let stopped=0,prevented=0;
    const ev=key=>({key,target:input,isComposing:false,
      preventDefault:()=>prevented++,stopPropagation:()=>stopped++,
      stopImmediatePropagation:()=>stopped++});
    listeners.keydown.fn(ev('Enter'));
    assert.deepEqual(patches,[{break_after:true}]);
    assert.ok(prevented>0&&stopped>0);
    listeners.keydown.fn(ev('Delete'));
    listeners.keydown.fn(ev('ArrowLeft'));
    assert.equal(patches.length,1); // mid-text Delete is text editing
    input.selectionStart=input.selectionEnd=3; // caret at the very end
    listeners.keydown.fn(ev('Delete'));
    assert.deepEqual(patches[1],{break_after:null});
    // Handle focus target: Delete clears, arrows step.
    const hev=key=>({key,target:handle,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    listeners.keydown.fn(hev('Delete'));
    listeners.keydown.fn(hev('ArrowRight'));
    assert.equal(patches.length,3);
    listeners.keydown.fn({...hev('ArrowRight'),shiftKey:true});
    assert.deepEqual(patches[2],{break_after:null});
    assert.deepEqual(patches[3],{size:'L'}); // default M, one step right
  }finally{delete globalThis.document;}
});

test('apply inserts/removes the break spacer inside a layout flow', () => {
  const mkEl=()=>({style:{},dataset:{},children:[],nextSibling:null,nextElementSibling:null,parentNode:null,
    classList:{_s:new Set(),add(c){this._s.add(c);},toggle(c,on){on?this._s.add(c):this._s.delete(c);},contains(c){return this._s.has(c);}},
    setAttribute(){},remove(){this.parentNode?.children.splice(this.parentNode.children.indexOf(this),1);relink(this.parentNode);}});
  const relink=parent=>{parent.children.forEach((el,i)=>{el.parentNode=parent;
    el.nextSibling=parent.children[i+1]??null;el.nextElementSibling=el.nextSibling;});};
  const flow=mkEl();flow.classList.add('frb-layout-flow');
  flow.insertBefore=(el,ref)=>{flow.children.splice(ref?flow.children.indexOf(ref):flow.children.length,0,el);relink(flow);};
  const a=mkEl(),b=mkEl();flow.children=[a,b];relink(flow);
  globalThis.document={createElement:()=>mkEl()};
  try{
    L.apply(a,L.resolve({spec:{break_after:true},sizeDefinitions}));
    assert.equal(flow.children.length,3);
    assert.equal(flow.children[1].classList.contains('frb-layout-break'),true);
    // Idempotent: refreshing with the break still set adds no second spacer.
    L.apply(a,L.resolve({spec:{break_after:true},sizeDefinitions}));
    assert.equal(flow.children.length,3);
    // Clearing removes it, so the next item returns to the same line.
    L.apply(a,L.resolve({spec:{},sizeDefinitions}));
    assert.deepEqual(flow.children,[a,b]);
    // Outside a layout flow no sibling is inserted (host DOM untouched).
    const lone=mkEl();lone.parentNode=mkEl();lone.parentNode.children=[lone];
    L.apply(lone,L.resolve({spec:{break_after:true},sizeDefinitions}));
    assert.equal(lone.parentNode.children.length,1);
  }finally{delete globalThis.document;}
});

test('layout bar is a focus-only blinking cursor in the cursor colour', () => {
  // Hidden at rest and on hover/break-after: no always-on vertical bar.
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*opacity:0/);
  assert.doesNotMatch(css,/\.frb-layout-item:hover>\.frb-layout-resize-handle/);
  assert.doesNotMatch(css,/frb-layout-break-after>\.frb-layout-resize-handle\{opacity/);
  // Shown only while focus is inside the component, blinking like the
  // CodeMirror cursor (530ms half-period), steady while dragging.
  assert.match(css,/\.frb-layout-item:focus-within>\.frb-layout-resize-handle\{opacity:1\}/);
  assert.match(css,/animation:frb-layout-cursor-blink 1\.06s step-end infinite/);
  assert.match(css,/@keyframes frb-layout-cursor-blink/);
  assert.match(css,/\.frb-layout-resizing>\.frb-layout-resize-handle::after\{animation:none\}/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  // Same colour as the other cursors (.CodeMirror-cursor: --frb-accent).
  assert.match(css,/\.frb-layout-resize-handle::after\{[^}]*background:var\(--frb-accent,/);
  // Not selectable, and out of the tab order; the grab area stays.
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*user-select:none/);
  assert.match(src,/handle\.tabIndex=-1/);
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*right:-6px;width:14px[^}]*cursor:ew-resize/);
});

test('cursor focus does not tint the background, bar sits right of the edge', () => {
  // Host button:hover (0-1-1) beat the handle background (0-1-0) and
  // painted the grab area blue-grey on hover/focus; other controls do
  // not tint on focus, so every handle state stays transparent.
  assert.match(css,/\.frb-layout-item>\.frb-layout-resize-handle:is\(:hover,:focus,:focus-visible,:active\)\{background:transparent/);
  // Bar measured from the right edge: handle left edge is 8px inside
  // the item, left:10px puts the 2px bar at +2..+4px outside it.
  assert.match(css,/\.frb-layout-resize-handle::after\{[^}]*left:10px;width:2px/);
});

test('printable keys at the cursor start text after the component', () => {
  for(const key of [' ','a','あ','1'])
    assert.deepEqual(L.layoutKeyAction({key,targetKind:'handle'}),{textInsert:key},key);
  // Modified / composing keys never insert; input typing stays native.
  assert.equal(L.layoutKeyAction({key:'a',targetKind:'handle',ctrlKey:true}),null);
  assert.equal(L.layoutKeyAction({key:'a',targetKind:'handle',isComposing:true}),null);
  assert.equal(L.layoutKeyAction({key:'a',targetKind:'single-line'}),null);
  assert.equal(L.layoutKeyAction({key:' ',targetKind:'control'}),null);
  // Saved text resolves as a layout relation, non-strings are dropped.
  assert.equal(L.resolve({spec:{text_after:' 円'}}).textAfter,' 円');
  assert.equal(L.resolve({spec:{text_after:3}}).textAfter,'');
  assert.equal(L.resolve({spec:{}}).textAfter,'');
  // Persistence: text_after is a common config key with no property
  // row, validated as a string, stripped when empty in settings.
  const registry=readFileSync(new URL('../../editor_contract/field_registry.js',import.meta.url),'utf8');
  assert.match(registry,/spec\.text_after===undefined\|\|typeof spec\.text_after==='string'/);
  assert.doesNotMatch(registry,/key:'text_after'/);
  assert.match(css,/\.frb-layout-text-after\{[^}]*white-space:pre-wrap/);
});

test('apply renders text-after between component and break spacer', () => {
  const mkEl=()=>({style:{},dataset:{},children:[],nextSibling:null,nextElementSibling:null,parentNode:null,textContent:'',
    classList:{_s:new Set(),add(c){this._s.add(c);},toggle(c,on){on?this._s.add(c):this._s.delete(c);},contains(c){return this._s.has(c);}},
    setAttribute(){},remove(){this.parentNode?.children.splice(this.parentNode.children.indexOf(this),1);relink(this.parentNode);}});
  const relink=parent=>{parent.children.forEach((el,i)=>{el.parentNode=parent;
    el.nextSibling=parent.children[i+1]??null;el.nextElementSibling=el.nextSibling;});};
  const flow=mkEl();flow.classList.add('frb-layout-flow');
  flow.insertBefore=(el,ref)=>{flow.children.splice(ref?flow.children.indexOf(ref):flow.children.length,0,el);relink(flow);};
  const a=mkEl(),b=mkEl();flow.children=[a,b];relink(flow);
  globalThis.document={createElement:()=>mkEl(),activeElement:null};
  try{
    L.apply(a,L.resolve({spec:{text_after:' 円',break_after:true},sizeDefinitions}));
    assert.deepEqual(flow.children.map(el=>[...el.classList._s].join(' ')),
      ['frb-layout-item frb-layout-break-after','frb-layout-text-after','frb-layout-break','']);
    assert.equal(flow.children[1].textContent,' 円');
    // Refresh is idempotent: no duplicate text or spacer.
    L.apply(a,L.resolve({spec:{text_after:' 円',break_after:true},sizeDefinitions}));
    assert.equal(flow.children.length,4);
    // Clearing the break keeps the text on the line.
    L.apply(a,L.resolve({spec:{text_after:' 円'},sizeDefinitions}));
    assert.deepEqual(flow.children.map(el=>[...el.classList._s].join(' ')),
      ['frb-layout-item','frb-layout-text-after','']);
  }finally{delete globalThis.document;}
});

test('bind: typing at the cursor creates editable text and emits text_after', () => {
  class El{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;
      this.style={};this.dataset={};this.textContent='';this.listeners={};
      this._classes=new Set();
      this.classList={add:c=>this._classes.add(c),
        toggle:(c,on)=>{on?this._classes.add(c):this._classes.delete(c);},
        contains:c=>this._classes.has(c)};}
    set className(v){this._classes=new Set(String(v).split(/\s+/).filter(Boolean));}
    get className(){return [...this._classes].join(' ');}
    get nextSibling(){const p=this.parentNode;return p?p.children[p.children.indexOf(this)+1]??null:null;}
    get nextElementSibling(){return this.nextSibling;}
    append(el){el.parentNode=this;this.children.push(el);}
    insertBefore(el,ref){el.parentNode=this;
      this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,el);}
    remove(){const p=this.parentNode;if(p)p.children.splice(p.children.indexOf(this),1);this.parentNode=null;}
    setAttribute(){}
    addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
    focus(){globalThis.document.activeElement=this;}
    contains(el){return el===this||this.children.includes(el);}
  }
  const flow=new El('div');flow.classList.add('frb-layout-flow');
  const wrap=new El('div');flow.append(wrap);
  const next=new El('div');flow.append(next);
  globalThis.document={createElement:tag=>new El(tag),activeElement:null};
  try{
    const patches=[];
    const layout=L.bind(wrap,{spec:{field:'amount'},sizeDefinitions,
      onLayout:p=>{patches.push(p);layout.refresh({field:'amount',...p});}});
    const handle=wrap.children.find(el=>el.classList.contains('frb-layout-resize-handle'));
    assert.ok(handle);
    const key=(target,k)=>{for(const fn of wrap.listeners.keydown||[])
      fn({key:k,target,isComposing:false,preventDefault(){},stopPropagation(){},
        stopImmediatePropagation(){}});};
    // Space at the cursor: text element appears after the component,
    // before the next component, focused and editable.
    key(handle,' ');
    const textEl=wrap.nextElementSibling;
    assert.equal(textEl.classList.contains('frb-layout-text-after'),true);
    assert.equal(textEl.textContent,' ');
    assert.equal(textEl.contentEditable,'true');
    assert.equal(globalThis.document.activeElement,textEl);
    assert.equal(flow.children[2],next);
    // Further typing is native contenteditable input; blur flushes
    // one text_after patch (no per-keystroke host rewrite).
    textEl.textContent=' 円';
    for(const fn of textEl.listeners.input)fn({});
    assert.deepEqual(patches,[]);
    for(const fn of textEl.listeners.blur)fn({});
    assert.deepEqual(patches,[{text_after:' 円'}]);
    // Enter in the text puts a newline into the text and breaks
    // after it, in a single patch. Regression (2026-12-20, ユーザID
    // Markdown, already break_after:true): Enter only re-sent
    // break_after:true, nothing visibly changed, 改行ができない.
    textEl.textContent=' 円です';
    for(const fn of textEl.listeners.input)fn({});
    for(const fn of textEl.listeners.keydown)
      fn({key:'Enter',isComposing:false,preventDefault(){},stopPropagation(){}});
    assert.deepEqual(patches[1],{text_after:' 円です\n',break_after:true});
    assert.equal(textEl.textContent,' 円です\n');
    // Delete at the end of the text clears the break (the pair of
    // Enter); it used to do nothing in non-empty text.
    for(const fn of textEl.listeners.keydown)
      fn({key:'Delete',isComposing:false,preventDefault(){},stopPropagation(){}});
    assert.deepEqual(patches[2],{break_after:null});
    // Backspace in empty text removes the element and returns the
    // cursor behind the component.
    textEl.textContent='';
    for(const fn of textEl.listeners.input)fn({});
    for(const fn of textEl.listeners.keydown)
      fn({key:'Backspace',isComposing:false,preventDefault(){},stopPropagation(){}});
    assert.equal(flow.children.includes(textEl),false);
    assert.equal(globalThis.document.activeElement,handle);
  }finally{delete globalThis.document;}
});
