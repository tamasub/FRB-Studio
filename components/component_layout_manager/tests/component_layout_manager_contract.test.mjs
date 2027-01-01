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

test('auto width grows to the row end; a document size fixes it (prose)', () => {
  // No size token: auto width to the row end, 120px wrap floor
  // (the 2026-12-30 default, unchanged).
  const wrap=fakeWrap();
  L.apply(wrap,L.resolve({spec:{break_after:true},sizeDefinitions,autoWidth:true}),true);
  assert.equal(wrap.style.width,'auto');
  assert.equal(wrap.style.flex,'1 1 120px');
  assert.equal(wrap.dataset.layoutSize,'AUTO');
  assert.equal(wrap.classList.contains('frb-layout-break-after'),true);
  // A document size XS..L fixes the width like a control
  // (2026-12-31: short prose 'aa' must not push the next control
  // away). FULL is not a prose width and resolves to auto.
  const sized=fakeWrap();
  L.apply(sized,L.resolve({spec:{size:'S'},sizeDefinitions,autoWidth:true}),true);
  assert.equal(sized.style.width,'120px');
  assert.equal(sized.style.flex,'0 0 120px');
  assert.equal(sized.dataset.layoutSize,'S');
  assert.equal(L.resolve({spec:{size:'FULL'},sizeDefinitions,autoWidth:true}).size,'AUTO');
  // Stepping: L -> AUTO (clear the size), AUTO -> largest class
  // below the rendered width, so Shift+Left always narrows.
  assert.equal(L.stepSize('L',1,{autoWidth:true}),'AUTO');
  assert.equal(L.stepSize('AUTO',-1,{autoWidth:true,width:600}),'L');
  assert.equal(L.stepSize('AUTO',-1,{autoWidth:true,width:200}),'S');
  assert.equal(L.stepSize('AUTO',1,{autoWidth:true,width:600}),'AUTO');
  assert.equal(L.stepSize('L',1),'FULL','controls keep FULL');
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

test('single-line input Enter confirms only, Delete at caret end joins the next line', () => {
  // Plain Enter inside a single-line input is the component's confirm
  // (2026-12-29): no break, no boundary crossing, broken or not.
  // Breaking is the bar's operation: handle Enter / Shift+Enter.
  assert.equal(L.layoutKeyAction({key:'Enter',targetKind:'single-line'}),null);
  assert.equal(L.layoutKeyAction({key:'Enter',targetKind:'single-line',breakAfter:true}),null);
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'handle'}),{break_after:true});
  // Already broken at the bar: same-value patch would be dropped as a
  // no-op by every host (Enter looked dead, 2026-12-29). Cross instead.
  assert.deepEqual(L.layoutKeyAction({key:'Enter',targetKind:'handle',breakAfter:true}),{boundary:'after'});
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
  assert.match(src,/wrap\.addEventListener\('keydown',onKeydown,true\);/);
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
  assert.match(registry,/commonConfigKeys=\['caption','size','break_after'\]/);
  assert.match(registry,/const draft=applyBinding\[mode\]\(\{\.\.\.spec,/);
});

test('bind: input Enter confirms only, Delete at caret end clears, mid-text Delete does not', () => {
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
    // Plain Enter inside the input: layout stays out of the way, the
    // component confirms. No patch, no swallow.
    listeners.keydown.fn(ev('Enter'));
    assert.deepEqual(patches,[]);
    assert.equal(prevented,0); assert.equal(stopped,0);
    listeners.keydown.fn(ev('Delete'));
    listeners.keydown.fn(ev('ArrowLeft'));
    assert.equal(patches.length,0); // mid-text Delete is text editing
    input.selectionStart=input.selectionEnd=3; // caret at the very end
    listeners.keydown.fn(ev('Delete'));
    assert.deepEqual(patches[0],{break_after:null});
    // Handle focus target: Delete clears, arrows step.
    const hev=key=>({key,target:handle,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    listeners.keydown.fn(hev('Delete'));
    listeners.keydown.fn(hev('ArrowRight'));
    assert.equal(patches.length,2);
    listeners.keydown.fn({...hev('ArrowRight'),shiftKey:true});
    assert.deepEqual(patches[1],{break_after:null});
    assert.deepEqual(patches[2],{size:'L'}); // default M, one step right
  }finally{delete globalThis.document;}
});

test('bind: bar Enter on an already-broken component crosses the boundary, input Enter confirms only', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},focus(){}};
  globalThis.document={createElement:()=>handle};
  try{
    const patches=[],boundaries=[];
    L.bind(wrap,{spec:{field:'title',break_after:true},sizeDefinitions,
      onLayout:p=>patches.push(p),onDocumentBoundary:d=>boundaries.push(d)});
    const input={tagName:'INPUT',type:'text',value:'a',selectionStart:1,selectionEnd:1,parentNode:wrap,getAttribute:()=>null};
    // Inside the input, Enter confirms only even when already broken:
    // no patch, no boundary crossing.
    listeners.keydown.fn({key:'Enter',target:input,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    assert.deepEqual(patches,[]);
    assert.deepEqual(boundaries,[]);
    // At the bar (handle), Enter on an already-broken component crosses
    // the boundary instead of emitting a same-value patch.
    listeners.keydown.fn({key:'Enter',target:handle,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    assert.deepEqual(patches,[]);
    assert.deepEqual(boundaries,['after']);
    // Shift+Enter still toggles the break off, even from inside the input.
    listeners.keydown.fn({key:'Enter',shiftKey:true,target:input,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    assert.deepEqual(patches,[{break_after:null}]);
  }finally{delete globalThis.document;}
});

test('bind: inline-edit session (caption input) owns every key', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},focus(){}};
  globalThis.document={createElement:()=>handle};
  try{
    const patches=[],boundaries=[];
    L.bind(wrap,{spec:{field:'title'},sizeDefinitions,
      onLayout:p=>patches.push(p),onDocumentBoundary:d=>boundaries.push(d),
      onDocumentText:t=>patches.push({text:t})});
    // The caption inline input lives inside the wrap and is marked
    // data-frb-inline-edit by the host's inline editor.
    const caption={tagName:'INPUT',type:'text',value:'氏名',selectionStart:2,selectionEnd:2,
      parentNode:wrap,getAttribute:()=>null,
      closest:sel=>sel==='[data-frb-inline-edit]'?caption:null};
    let prevented=0,stopped=0;
    const ev=(key,extra={})=>({key,target:caption,isComposing:false,...extra,
      preventDefault:()=>prevented++,stopPropagation:()=>stopped++,
      stopImmediatePropagation:()=>stopped++});
    // Enter confirms the caption (the inline session's own handler),
    // Shift+Enter does not toggle the break mid-edit, arrows at the
    // caret ends edit text instead of jumping the boundary, and
    // typing never starts prose behind the component.
    listeners.keydown.fn(ev('Enter'));
    listeners.keydown.fn(ev('Enter',{shiftKey:true}));
    listeners.keydown.fn(ev('ArrowRight'));
    caption.selectionStart=caption.selectionEnd=0;
    listeners.keydown.fn(ev('ArrowLeft'));
    listeners.keydown.fn(ev('a'));
    assert.deepEqual(patches,[]);
    assert.deepEqual(boundaries,[]);
    assert.equal(prevented,0); assert.equal(stopped,0);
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
  // The handle is a full-height focusable span at the right edge; without
  // outline:none the UA focus outline paints a tall orange frame
  // there (2026-12-31). The blinking bar is the focus indicator.
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*outline:none/);
  assert.match(css,/\.frb-layout-item>\.frb-layout-resize-handle:is\(:hover,:focus,:focus-visible,:active\)\{[^}]*outline:none/);
  // Bar measured from the right edge: handle left edge is 8px inside
  // the item, left:10px puts the 2px bar at +2..+4px outside it.
  assert.match(css,/\.frb-layout-resize-handle::after\{[^}]*left:10px;width:2px/);
});

test('text_after is abolished: no generation, no persistence, one model', () => {
  // Printable keys at the handle do nothing; prose is an independent
  // object, never a component attribute (2026-12-29 tamasub).
  for(const key of [' ','a','あ','1'])
    assert.equal(L.layoutKeyAction({key,targetKind:'handle'}),null,key);
  assert.equal('textAfter' in L.resolve({spec:{text_after:' 円'}}),false);
  assert.doesNotMatch(src,/documentFlow|syncText|startText|flushText|patch\.text_after/);
  assert.doesNotMatch(css,/frb-layout-text-after|frb-layout-form-handle|frb-layout-document-handle/);
  const registry=readFileSync(new URL('../../editor_contract/field_registry.js',import.meta.url),'utf8');
  assert.doesNotMatch(registry,/commonConfigKeys=\[[^\]]*'text_after'/);
  assert.doesNotMatch(registry,/spec\.text_after===undefined/);
});

test('bind: boundary arrows go through the host navigation port', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],parentNode:null,nextElementSibling:null,
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},
    focus(opts){this.focused=opts;}};
  globalThis.document={createElement:()=>handle};
  try{
    const dirs=[],patches=[];
    L.bind(wrap,{spec:{field:'age'},sizeDefinitions,
      onDocumentBoundary:d=>dirs.push(d),onLayout:p=>patches.push(p)});
    const input={tagName:'INPUT',type:'text',value:'111',selectionStart:3,selectionEnd:3,parentNode:wrap,getAttribute:()=>null};
    const ev=(key,target=input)=>({key,target,isComposing:false,
      preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
    listeners.keydown.fn(ev('ArrowRight'));
    input.selectionStart=input.selectionEnd=0;
    listeners.keydown.fn(ev('ArrowLeft'));
    assert.deepEqual(dirs,['after','before']);
    // Typing at the handle with no prose port generates nothing and
    // does not jump to the next field (Form has no prose object).
    listeners.keydown.fn(ev('a',handle));
    assert.deepEqual(patches,[]);
    assert.deepEqual(dirs,['after','before']);
  }finally{delete globalThis.document;}
});

test('bind: plain handle click focuses only, never crosses the boundary', () => {
  const wrapListeners={},handleListeners={};
  const wrap={style:{},dataset:{},children:[],parentNode:null,nextElementSibling:null,
    classList:{add(){},remove(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    getBoundingClientRect:()=>({width:220}),
    addEventListener(name,fn,capture){wrapListeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},
    addEventListener(name,fn){handleListeners[name]=fn;},
    removeEventListener(name){delete handleListeners[name];},
    setPointerCapture(){},hasPointerCapture:()=>true,releasePointerCapture(){},
    focus(opts){this.focused=opts;}};
  globalThis.document={createElement:()=>handle};
  try{
    const dirs=[],patches=[];
    L.bind(wrap,{spec:{field:'form_title'},sizeDefinitions,
      onDocumentBoundary:d=>dirs.push(d),onLayout:p=>patches.push(p)});
    const ev={button:0,pointerId:1,clientX:100,preventDefault(){},stopPropagation(){}};
    handleListeners.pointerdown(ev);
    handleListeners.pointerup(ev);
    assert.deepEqual(dirs,[]);
    assert.deepEqual(patches,[]);
    assert.ok(handle.focused);
  }finally{delete globalThis.document;}
});

test('bind: typing at the bar hands the first character to the prose port', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],parentNode:null,nextElementSibling:null,
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},
    focus(opts){this.focused=opts;}};
  globalThis.document={createElement:()=>handle};
  try{
    const texts=[],patches=[],dirs=[];
    L.bind(wrap,{spec:{field:'title',break_after:true},sizeDefinitions,
      onDocumentBoundary:d=>dirs.push(d),onDocumentText:t=>texts.push(t),
      onLayout:p=>patches.push(p)});
    const ev=(key,extra={})=>({key,target:handle,isComposing:false,
      preventDefault(){this.prevented=true;},stopPropagation(){},stopImmediatePropagation(){},...extra});
    // Printable keys (incl. space) start prose behind the component.
    listeners.keydown.fn(ev('a'));
    listeners.keydown.fn(ev(' '));
    listeners.keydown.fn(ev('あ'));
    assert.deepEqual(texts,['a',' ','あ']);
    // IME start opens the draft empty, without preventDefault, so
    // composition continues in the draft editor.
    const ime=ev('Process',{keyCode:229});
    listeners.keydown.fn(ime);
    assert.deepEqual(texts,['a',' ','あ','']);
    assert.equal(ime.prevented,undefined);
    // Modified keys and layout keys never start prose; Enter on the
    // already-broken component still crosses the boundary.
    listeners.keydown.fn(ev('a',{ctrlKey:true}));
    listeners.keydown.fn(ev('Enter'));
    assert.deepEqual(texts,['a',' ','あ','']);
    assert.deepEqual(dirs,['after']);
    assert.deepEqual(patches,[]);
  }finally{delete globalThis.document;}
});

test('layout bar is the low 24px cursor everywhere, aligned to the value row',()=>{
  // Regression (2026-12-30, real Trial document): the bar behind a
  // captioned control stretched the full frame height (caption +
  // control) while the document caret beside the same control was
  // the low 24px line. Two cursor heights for one position confused
  // the eye; the bar is a next-character guide, so it takes the low
  // height and sits on the value-anchor row like the document caret.
  // The grab area itself stays full height.
  assert.match(css,/\.frb-layout-resize-handle\{[^}]*height:100%/);
  assert.match(css,/\.frb-layout-resize-handle::after\{[^}]*height:24px/);
  assert.doesNotMatch(css,/\.frb-layout-resize-handle::after\{[^}]*bottom:2px/);
  assert.match(css,/\.frb-layout-resize-handle::after\{[^}]*top:var\(--frb-form-caret-top,/);
  // Focus entering the component (input, toggle, combo...) refreshes
  // the anchor offset; before this the variable was only set when
  // the bar itself was clicked/dragged/arrow-landed, and no CSS read
  // it at all.
  const listeners={};const vars={};
  const anchor={getBoundingClientRect:()=>({top:121,height:29})};
  const wrap={style:{setProperty:(k,v)=>{vars[k]=v;}},dataset:{},children:[],parentNode:null,nextElementSibling:null,
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    getBoundingClientRect:()=>({top:100,height:72}),
    querySelector:sel=>sel==='[data-frb-flow-value-anchor]'?anchor:null,
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},focus(){}};
  globalThis.document={createElement:()=>handle};
  try{
    L.bind(wrap,{spec:{field:'age'},sizeDefinitions});
    assert.equal(typeof listeners.focusin?.fn,'function','bind listens for focus entering the component');
    listeners.focusin.fn({target:wrap});
    assert.equal(vars['--frb-form-caret-top'],'23.5px');
  }finally{delete globalThis.document;}
});

test('bind: inline-edit entrance inside the item owns plain keys, Shift+Enter stays layout', () => {
  const listeners={};
  const wrap={style:{},dataset:{},children:[],
    classList:{add(){},toggle(){},contains:()=>false},
    append(el){this.children.push(el);},
    addEventListener(name,fn,capture){listeners[name]={fn,capture};}};
  const handle={style:{},dataset:{},setAttribute(){},addEventListener(){},focus(){}};
  globalThis.document={createElement:()=>handle};
  try{
    const patches=[],boundaries=[],texts=[];
    L.bind(wrap,{spec:{size:'L'},sizeDefinitions,
      onLayout:p=>patches.push(p),onDocumentBoundary:d=>boundaries.push(d),
      onDocumentText:t=>texts.push(t)});
    // A prose chunk / frame interior inside a box: the host marks it
    // data-frb-inline-target; Enter there opens its editor.
    const chunk={tagName:'DIV',parentNode:wrap,getAttribute:()=>null,
      closest:sel=>sel==='[data-frb-inline-target]'?chunk:null};
    let prevented=0,stopped=0;
    const ev=(key,extra={})=>({key,target:chunk,isComposing:false,...extra,
      preventDefault:()=>prevented++,stopPropagation:()=>stopped++,
      stopImmediatePropagation:()=>stopped++});
    listeners.keydown.fn(ev('Enter'));
    listeners.keydown.fn(ev('Delete'));
    listeners.keydown.fn(ev('a'));
    listeners.keydown.fn(ev('ArrowRight'));
    assert.deepEqual(patches,[]);
    assert.deepEqual(boundaries,[]);
    assert.deepEqual(texts,[]);
    assert.equal(prevented,0); assert.equal(stopped,0);
    // Shift+Enter from the same spot is still the break toggle.
    listeners.keydown.fn(ev('Enter',{shiftKey:true}));
    assert.deepEqual(patches,[{break_after:true}]);
  }finally{delete globalThis.document;}
});

test('document caret beside a frame ignores anchors of items inside it', () => {
  const mk=(rect,anchor,parentItem)=>({style:{},dataset:{},parentNode:null,
    getBoundingClientRect:()=>rect,
    querySelector:sel=>sel==='[data-frb-flow-value-anchor]'?anchor:null,
    closest:sel=>sel==='.frb-layout-item'?parentItem:null});
  const group=mk({left:0,right:800,top:0,bottom:200,width:800,height:200},null,null);
  // Box object: its only value anchor belongs to a control inside it.
  const innerItem={};
  const innerAnchor=mk({left:20,right:200,top:120,bottom:150,width:180,height:30},null,innerItem);
  const box=mk({left:0,right:360,top:10,bottom:190,width:360,height:180},innerAnchor,null);
  box.parentNode=group;box.contains=el=>el===innerAnchor;
  const host=mk({left:0,right:0,top:0,bottom:0,width:0,height:0},null,null);
  L.positionDocumentCaret(host,box,'after');
  assert.equal(host.style.left,'363px');
  assert.equal(host.style.top,'10px','caret at the box top, not the inner control row');
  // A control's own anchor still aligns the caret to its value row.
  const control=mk({left:0,right:220,top:10,bottom:70,width:220,height:60},null,null);
  const ownAnchor=mk({left:0,right:220,top:36,bottom:66,width:220,height:30},null,control);
  control.querySelector=sel=>sel==='[data-frb-flow-value-anchor]'?ownAnchor:null;
  control.parentNode=group;
  L.positionDocumentCaret(host,control,'after');
  assert.equal(host.style.top,'39px');
});

test('controls cluster never covers the value row right corner; item width is border-box', () => {
  // Measured 2026-12-31 (headless Chromium, real CSS, 13px document,
  // Fieldset: number S + prose 'bbeee' XS + combo M): the hover
  // cluster is 23px tall at top:0/right:0 with an opaque background,
  // while the caption row is 18.2px + 2px margin, so the cluster
  // bottom (23px) covered the input's top border and right corner
  // arc by 2.8px -- the right end looked cut beside the prose.
  // In Form (12px caption: 16.8px + 2px) the overlap was 4.2px.
  // The common layout rule lifts the cluster 5px so its bottom
  // (18px) clears the value row in both hosts, inside the 6px
  // row gap. Bounded-source / above-frame clusters keep their
  // own placement.
  assert.match(css,/\.frb-layout-flow>\.frb-layout-item\.frb-component-hover-host:not\(\.frb-bounded-source-open\):not\(\.frb-bounded-source-short\)>\.frb-component-controls:not\(\.frb-controls-above\)\{top:-5px\}/);
  // The size class is the item's outer width: without border-box a
  // padded/bordered wrap (or a host without the global * rule)
  // renders wider than its class and eats the 12px column gap
  // toward the neighbouring object.
  assert.match(css,/\.frb-layout-item\{[^}]*box-sizing:border-box/);
  assert.match(css,/\.frb-layout-flow\{[^}]*column-gap:12px/);
});
