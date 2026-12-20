(function(g){'use strict';
/* Component Layout Manager (配置管理機構).
 * Owns order-adjacent layout only: width size class, break-after, and the
 * resize operation. It knows no storage, no file, no host: the caller
 * supplies the document spec, the common ViewDef and the ViewSizeDef, and
 * receives layout patches through onLayout. Persistence is the caller's
 * responsibility (Forger: the document's own field definition; Studio:
 * ViewDef). A component never learns its neighbour or whether a break
 * precedes it; break-after is a relation between components, held here.
 *
 * Resolution order for the initial size:
 *   1. document spec.size        (文書内に持ち込んだサイズ)
 *   2. common ViewDef editor.size (共通ViewDef。文書内を外すと効く)
 *   3. component default size    (コンポーネント宣言の標準分類)
 * The size class becomes pixels through the ViewSizeDef supplied by the
 * host; STANDARD_EDITOR_SIZES is only the fallback when none is supplied.
 * Height: only components declaring resizableHeight get a height handle.
 * Single-line TextBox / ComboBox declare false, so no height operation
 * exists for them. */
const SIZE_CLASSES=Object.freeze(['XS','S','M','L','FULL']);
const STANDARD_EDITOR_SIZES=Object.freeze({XS:80,S:120,M:220,L:360,FULL:'FULL'});
const isSize=v=>SIZE_CLASSES.includes(v);
function editorSizes(sizeDefinitions){
 const def=sizeDefinitions?.definitions?.standard?.editor;
 if(!def)return STANDARD_EDITOR_SIZES;
 const out={};
 for(const k of SIZE_CLASSES)out[k]=def[k]??STANDARD_EDITOR_SIZES[k];
 return out;
}
function commonSize(spec,commonViewDefs){
 for(const viewDef of commonViewDefs||[]){
  const fields=viewDef?.fields;
  if(!fields)continue;
  for(const key of [spec?.field,spec?.item_definition]){
   const size=key&&fields[key]?.editor?.size;
   if(isSize(size))return size;
  }
 }
 return null;
}
function resolve({spec={},commonViewDefs=null,sizeDefinitions=null,defaultSize='M'}={}){
 let size=null,source='default';
 if(isSize(spec.size)){size=spec.size;source='document';}
 else{
  const common=commonSize(spec,commonViewDefs);
  if(common){size=common;source='common';}
  else size=isSize(defaultSize)?defaultSize:'M';
 }
 const width=editorSizes(sizeDefinitions)[size];
 return Object.freeze({size,source,width,breakAfter:spec.break_after===true,
  textAfter:typeof spec.text_after==='string'?spec.text_after:''});
}
// Shared geometric vertical navigation. Logical position/state belongs
// to the host (Form layout handles vs document gaps).
function nearestRowPosition(items,{x,y},direction){
 const candidates=items.map((item,index)=>({...item,index,dy:direction*(item.y-y),dx:Math.abs(item.x-x)}))
  .filter(item=>item.dy>=3).sort((a,b)=>a.dy-b.dy||a.dx-b.dx);
 const first=candidates[0];return first?candidates.filter(c=>c.dy<=first.dy+12).sort((a,b)=>a.dx-b.dx)[0]:null;
}
function formCursorEntries(wrap){
 const parent=wrap?.parentNode;if(!parent?.classList?.contains('frb-layout-flow'))return [];
 return [...parent.children].flatMap(el=>{
  if(el.hidden||!el.classList.contains('frb-layout-item')||el.getClientRects&&el.getClientRects().length===0)return [];
  const handle=el.querySelector?.('.frb-layout-form-handle');
  return handle&&!handle.disabled?[{wrap:el,handle}]:[];
 });
}
function focusFormCursor(entry,side='after'){
 if(!entry)return false;
 const {wrap,handle}=entry,r=wrap.getBoundingClientRect?.(),a=wrap.querySelector?.('[data-frb-flow-value-anchor]')?.getBoundingClientRect?.();
 handle.dataset.formCursorSide=side;
 if(r&&a)wrap.style.setProperty?.('--frb-form-caret-top',Math.max(0,a.top-r.top+(a.height-24)/2)+'px');
 handle.focus({preventScroll:true});
 wrap.scrollIntoView?.({block:'nearest',inline:'nearest'});
 return true;
}
function formCursorTarget(entries,index,side,direction){
 if(index<0)return null;
 if(direction==='ArrowRight')return side==='before'?{index,side:'after'}:index+1<entries.length?{index:index+1,side:'after'}:null;
 if(direction==='ArrowLeft')return side==='before'?null:index>0?{index:index-1,side:'after'}:{index,side:'before'};
 const current=entries[index].wrap.getBoundingClientRect?.();if(!current)return null;
 const points=entries.map(({wrap})=>{const r=wrap.getBoundingClientRect();return {x:r.right,y:r.top};});
 const dest=nearestRowPosition(points,{x:side==='before'?current.left:current.right,y:current.top},direction==='ArrowUp'?-1:1);
 return dest?{index:dest.index,side:'after'}:null;
}
/* The smallest width a drag may reach: the XS class itself. Dragging
 * below XS used to render at the CSS floor (60px), narrower than any
 * size class, clipping the label and stranding the handle. */
function dragFloor(sizeDefinitions){return editorSizes(sizeDefinitions).XS;}
function snapWidth(px,sizeDefinitions){
 const sizes=editorSizes(sizeDefinitions);
 let best='M',bestDiff=Infinity;
 for(const k of SIZE_CLASSES){
  if(k==='FULL')continue;
  const diff=Math.abs(sizes[k]-px);
  if(diff<bestDiff){best=k;bestDiff=diff;}
 }
 // Beyond the largest class midpoint the intent is the full row.
 if(px>(sizes.L+sizes.L*1.6)/2)return 'FULL';
 return best;
}
function stepSize(size,delta){
 const i=SIZE_CLASSES.indexOf(size);
 const next=Math.min(SIZE_CLASSES.length-1,Math.max(0,(i<0?2:i)+delta));
 return SIZE_CLASSES[next];
}
/* Keyboard layout operation. The vertical bar is a text-editor cursor
 * sitting after the component, so the keys behave like that cursor:
 *   - single-line input: Enter puts a break after the component;
 *     Delete with the caret at the very end of the text (nothing left
 *     to delete forward) clears the break and joins the next component
 *     onto the line -- measured 2026-12-20 in the Markdown editor,
 *     where Delete behind 年齢（Markdown） did nothing because the
 *     input classified every Delete as text editing. Delete with text
 *     ahead of the caret, Backspace and arrows stay text editing;
 *   - Shift+Enter toggles the break from every focus position inside
 *     the component (single-line, control, editable, handle, frame):
 *     Boolean toggle/checkbox/radio fields have no single-line input,
 *     and an already-broken field shows no visible change on Enter;
 *   - control (toggle/checkbox/radio/gear button): Delete/Backspace
 *     clears (no text to edit there; plain Enter/Space stay the
 *     control's own activation);
 *   - handle/frame: Enter breaks, Delete/Backspace clears; Shift+Left/Right
 *     step the size class. Plain arrows never change width or navigate.
 * Double-clicking the handle also toggles the break, for mouse-only
 * use. IME composition Enter never breaks. Returning a patch here is
 * what stops the key from reaching an ancestor editor (CodeMirror)
 * and inserting a Markdown newline instead: the wrap listens in the
 * capture phase, before the component input's own stopPropagation
 * and before any ancestor. */
const SINGLE_LINE_INPUT_TYPES=Object.freeze(['text','search','tel','url','email','password','number','date','time','datetime-local','month','week']);
function layoutKeyAction({key,targetKind='frame',breakAfter=false,caretAtEnd=false,isComposing=false,ctrlKey=false,metaKey=false,altKey=false,shiftKey=false}={}){
 if(isComposing||ctrlKey||metaKey||altKey)return null;
 if(key==='Enter'&&shiftKey)return{break_after:breakAfter?null:true};
 if(targetKind==='single-line'){
  if(key==='Enter')return{break_after:true};
  if(key==='Delete'&&caretAtEnd)return{break_after:null};
  return null;
 }
 if(targetKind==='editable')return null;
 if(key==='Delete'||key==='Backspace')return{break_after:null};
 if(targetKind==='control')return null;
 if(key==='Enter')return{break_after:true};
 if(shiftKey&&key==='ArrowRight')return{sizeStep:1};
 if(shiftKey&&key==='ArrowLeft')return{sizeStep:-1};
 /* The cursor behind the component is a text cursor: a printable
  * key (space included) typed there starts text after the component
  * instead of doing nothing on a button. Measured 2026-12-20:
  * space / ordinary characters at the bar were swallowed. */
 if(targetKind==='handle'&&key.length===1)return{textInsert:key};
 return null;
}
/* Nearest relevant ancestor decides, walking from the target up to
 * (and including) the wrap. closest() checks looked past the
 * component: an input inside a contenteditable ancestor (a Markdown
 * fence widget) classified as 'editable', so Enter never broke
 * there. */
function keyTargetKind(handle,target,wrap=null){
 if(target===handle)return'handle';
 let el=target;
 while(el&&el!==wrap?.parentNode){
  const tag=(el.tagName||'').toLowerCase();
  if(tag==='textarea'||tag==='select'||el.isContentEditable)return'editable';
  if(tag==='input')return SINGLE_LINE_INPUT_TYPES.includes((el.type||'text').toLowerCase())?'single-line':'control';
  if(tag==='button'||tag==='a'||['button','switch','checkbox','radio'].includes(el.getAttribute?.('role')))return'control';
  if(el===wrap)break;
  el=el.parentNode;
 }
 return'frame';
}
/* Caret at the very end of a single-line input, with no selection:
 * forward Delete has no text left to eat, so it is the layout cursor
 * deleting the break after the component. */
function caretAtEnd(target){
 if(!target||typeof target.selectionStart!=='number')return false;
 const len=String(target.value??'').length;
 return target.selectionStart===len&&target.selectionEnd===len;
}
/* Insert/remove the break spacer. Only inside a layout flow: in other
 * hosts (Markdown widget) there is no flex line to break, and adding a
 * sibling would corrupt the host's own DOM bookkeeping. */
function textAfterElement(wrap){
 const next=wrap.nextElementSibling;
 return next?.classList?.contains('frb-layout-text-after')?next:null;
}
function syncBreakSpacer(wrap,breakAfter){
 const parent=wrap.parentNode;
 if(!parent?.classList?.contains('frb-layout-flow'))return;
 /* Order in the flow: component, its text-after, then the spacer. */
 const afterText=textAfterElement(wrap);
 const anchor=afterText||wrap;
 const next=anchor.nextElementSibling;
 const spacer=next?.classList?.contains('frb-layout-break')?next:null;
 if(breakAfter&&!spacer){
  const el=document.createElement('div');
  el.className='frb-layout-break';el.classList.add('frb-layout-break');el.setAttribute('aria-hidden','true');
  parent.insertBefore(el,anchor.nextSibling);
 }else if(!breakAfter&&spacer)spacer.remove();
}
function apply(wrap,resolved){
 wrap.classList.add('frb-layout-item');
 wrap.dataset.layoutSize=resolved.size;
 wrap.dataset.layoutSource=resolved.source;
 wrap.classList.toggle('frb-layout-break-after',resolved.breakAfter);
 /* flex-shrink must stay 0: with shrink 1 the break-after margin (or a
  * crowded row) compresses the item to the CSS min-width, so the size
  * class stops being the rendered width and arrow keys cannot recover
  * it. Items that do not fit wrap to the next line instead. */
 if(resolved.width==='FULL'){wrap.style.width='100%';wrap.style.flex='0 0 100%';}
 else{wrap.style.width=resolved.width+'px';wrap.style.flex='0 0 '+resolved.width+'px';}
 /* Render saved text-after even without bind (read-only hosts):
  * bind() upgrades the element to editable. Never clobber the
  * element while it is being typed in. */
 if(resolved.textAfter&&wrap.parentNode?.classList?.contains('frb-layout-flow')){
  let el=textAfterElement(wrap);
  if(!el){
   el=document.createElement('span');
   el.className='frb-layout-text-after';el.classList.add('frb-layout-text-after');
   wrap.parentNode.insertBefore(el,wrap.nextSibling);
  }
  if(document.activeElement!==el&&(el.textContent??'')!==resolved.textAfter)
   el.textContent=resolved.textAfter;
 }
 syncBreakSpacer(wrap,resolved.breakAfter);
 return resolved;
}
/* Bind the resize/break operation to one component frame.
 * options: spec, commonViewDefs, sizeDefinitions, defaultSize,
 * resizable {width,height}, readOnly, onLayout(patch), onResizeLive()
 * patch keys: size (class or null to clear the document size),
 * break_after (true, or null to clear). The caller persists. */
function bind(wrap,options={}){
 const {spec={},commonViewDefs=null,sizeDefinitions=null,defaultSize='M',
  resizable={width:true,height:false},readOnly=false,onLayout,onResizeLive,onDocumentBoundary}=options;
 const documentFlow=typeof onDocumentBoundary==='function';
 const resolveLayout=next=>resolve({spec:documentFlow?{...next,text_after:undefined}:next,commonViewDefs,sizeDefinitions,defaultSize});
 let current=apply(wrap,resolveLayout(spec));
 if(readOnly||!resizable?.width)return{get resolved(){return current;},refresh(nextSpec){current=apply(wrap,resolveLayout(nextSpec??spec));return current;}};
 const handle=document.createElement(documentFlow?'span':'button');
 if(!documentFlow)handle.type='button';
 handle.className='frb-layout-resize-handle'+(documentFlow?' frb-layout-document-handle':' frb-layout-form-handle');
 /* The bar is a cursor, not a selectable object: keep it out of the
  * tab order. Focus inside the component shows it (CSS :focus-within);
  * a drag still focuses it programmatically for Enter/Delete/arrows. */
 if(!documentFlow)handle.tabIndex=-1;
 handle.title='矢印：部品間移動・幅調整（ドラッグ／Shift+←→）・文字入力で後ろに文章・Enterで改行・Shift+Enterまたは二重クリックで改行切替・Deleteで改行解除';
 if(documentFlow){handle.title='ドラッグ：幅調整 / クリック：文書カーソルを移動';handle.setAttribute('aria-hidden','true');}
 else handle.setAttribute('aria-label','コンポーネントの幅調整と改行');
 wrap.append(handle);
 const emit=patch=>{onLayout?.(patch);};
 /* Text behind the cursor (text_after): a contenteditable relation
  * element in the flow, after the component and before any break
  * spacer -- the same shape on the Form side and the Markdown side,
  * because both hosts bind through here and persist the patch
  * (Form: field definition; Markdown: fence spec). Typing is local
  * first and emitted on a short idle / blur: on the Markdown side
  * every patch rewrites the fence and rebuilds the group, so emitting
  * per keystroke would drop characters and break IME composition.
  * The host restores focus to the text element after a rebuild. */
 let textEl=null,textTimer=null,pendingText=null;
 const flushText=(extra={})=>{
  if(textTimer){clearTimeout(textTimer);textTimer=null;}
  if(pendingText===null&&!Object.keys(extra).length)return;
  const patch={...extra};
  if(pendingText!==null&&pendingText!==current.textAfter)
   patch.text_after=pendingText||null;
  pendingText=null;
  if(Object.keys(patch).length)emit(patch);
 };
 const scheduleText=()=>{
  if(textTimer)clearTimeout(textTimer);
  textTimer=setTimeout(()=>flushText(),500);
 };
 const placeCaretEnd=el=>{
  const sel=globalThis.getSelection?.();
  if(!sel||!document.createRange)return;
  const range=document.createRange();
  range.selectNodeContents(el);range.collapse(false);
  sel.removeAllRanges();sel.addRange(range);
 };
 /* Caret offset inside the text element, or null when the selection
  * is elsewhere (fake-DOM hosts): callers fall back to the end, which
  * is where typing behind the cursor normally leaves the caret. */
 const textSelection=el=>{
  const sel=globalThis.getSelection?.();
  if(!sel?.rangeCount||!document.createRange)return null;
  const range=sel.getRangeAt(0);
  if(!el.contains?.(range.startContainer)||!el.contains?.(range.endContainer))return null;
  const offset=(node,at)=>{const pre=document.createRange();
   pre.selectNodeContents(el);pre.setEnd(node,at);
   return pre.toString().length;};
  const start=offset(range.startContainer,range.startOffset),
   end=offset(range.endContainer,range.endOffset);
  return{start:Math.min(start,end),end:Math.max(start,end)};
 };
 const placeCaretOffset=(el,wanted)=>{
  const sel=globalThis.getSelection?.();
  if(!sel||!document.createRange)return;
  let rest=wanted,node=null,at=0;
  const walk=n=>{for(const c of n.childNodes||[]){
   if(node)return;
   if(c.nodeType===3){const len=c.textContent.length;
    if(rest<=len){node=c;at=rest;return;}rest-=len;}
   else walk(c);}};
  walk(el);
  const range=document.createRange();
  if(node)range.setStart(node,at);else{range.selectNodeContents(el);range.collapse(false);}
  range.collapse(true);
  sel.removeAllRanges();sel.addRange(range);
 };
 const syncText=()=>{
  const parent=wrap.parentNode;
  const inFlow=!!parent?.classList?.contains('frb-layout-flow');
  const wanted=inFlow?(pendingText??current.textAfter):'';
  if(!wanted&&(!textEl||document.activeElement!==textEl)){
   textEl?.remove();textEl=null;return;
  }
  if(!inFlow)return;
  if(!textEl||textEl.parentNode!==parent){
   /* apply() may already have rendered the saved text; upgrade that
    * element in place instead of inserting a second one. */
   textEl=textAfterElement(wrap)||document.createElement('span');
   textEl.className='frb-layout-text-after';
   textEl.classList.add('frb-layout-text-after');
   textEl.contentEditable='true';
   textEl.setAttribute('role','textbox');
   textEl.setAttribute('aria-label','コンポーネントの後ろの文章');
   if(textEl.dataset.frbTextBound){/* listeners already attached */}
   else{textEl.dataset.frbTextBound='true';
   textEl.addEventListener('input',()=>{
    pendingText=textEl.textContent??'';
    if(!textEl.isComposing)scheduleText();
   });
   textEl.addEventListener('compositionstart',()=>{textEl.isComposing=true;});
   textEl.addEventListener('compositionend',()=>{
    textEl.isComposing=false;pendingText=textEl.textContent??'';scheduleText();});
   textEl.addEventListener('blur',()=>flushText());
   textEl.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
     e.preventDefault();e.stopPropagation();
     if(e.shiftKey){
      /* Shift+Enter stays the break toggle, as everywhere else. */
      flushText({break_after:current.breakAfter?null:true});
      return;
     }
     /* Enter in the text is the text cursor's Enter: a newline goes
      * into the text at the caret and the break after it is set, in
      * one patch (the Markdown host cannot apply two patches against
      * one fence rewrite). Measured 2026-12-20 behind ユーザID
      * (Markdown): the field already had break_after:true, so the old
      * Enter only re-sent break_after:true -- the next component was
      * already below, the caret stayed beside 'aaaa', and it read as
      * 改行ができない. The newline is what the eye sees: the caret
      * drops to the next line, the next component below that. */
     const base=pendingText??textEl.textContent??'';
     const sel=textSelection(textEl)??{start:base.length,end:base.length};
     pendingText=base.slice(0,sel.start)+'\n'+base.slice(sel.end);
     textEl.textContent=pendingText;
     textEl.focus({preventScroll:true});
     placeCaretOffset(textEl,sel.start+1);
     flushText({break_after:true});
    }else if(e.key==='Delete'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
     /* Forward Delete with nothing left ahead of the caret deletes
      * the break after the text and joins the next component onto
      * the caret's line -- the pair of Enter, and the same rule as
      * Delete at the end of a single-line input. Delete with text
      * ahead stays native text editing. Measured 2026-12-20: Delete
      * in non-empty text did nothing at all. */
     const base=pendingText??textEl.textContent??'';
     const sel=textSelection(textEl)??{start:base.length,end:base.length};
     if(sel.start===sel.end&&sel.end>=base.length){
      e.preventDefault();e.stopPropagation();
      pendingText=base;
      if(!base){flushText({break_after:null});
       textEl.remove();textEl=null;handle.focus({preventScroll:true});}
      else flushText({break_after:null});
     }
    }else if(e.key==='Backspace'&&!(textEl.textContent??'')){
     /* Backspace in empty text removes the text element itself and
      * returns the cursor behind the component; Backspace in text
      * (including over the newline Enter inserted) stays native, so
      * it joins the caret's line back onto the previous one. */
     e.preventDefault();e.stopPropagation();
     pendingText='';flushText();
     textEl.remove();textEl=null;
     handle.focus({preventScroll:true});
    }
   });
   }
   if(textEl.parentNode!==parent)parent.insertBefore(textEl,wrap.nextSibling);
  }
  if(document.activeElement!==textEl&&(textEl.textContent??'')!==wanted)
   textEl.textContent=wanted;
  syncBreakSpacer(wrap,current.breakAfter);
 };
 const startText=ch=>{
  if(!wrap.parentNode?.classList?.contains('frb-layout-flow'))return false;
  pendingText=(pendingText??current.textAfter)+ch;
  syncText();
  if(!textEl)return false;
  if((textEl.textContent??'')!==pendingText)textEl.textContent=pendingText;
  textEl.focus({preventScroll:true});
  placeCaretEnd(textEl);
  scheduleText();
  return true;
 };
 if(!documentFlow)syncText();
 /* Capture on the wrap, not bubble on the handle: a component inside a
  * Markdown editor lives under CodeMirror, whose hidden textarea keeps
  * focus when the frame (not an input) is clicked. Without this, Enter
  * reached CodeMirror and inserted a Markdown newline while the layout
  * break never happened. Capture also runs before the input's own
  * keydown stopPropagation, so single-line Enter can break here while
  * Delete/arrows still fall through to text editing untouched. */
 wrap.addEventListener('keydown',e=>{
  if(documentFlow){
   // No editing or layout keys are captured from a field's value. Navigation
   // at its right boundary enters the *document's* Markdown input.
   if((e.key==='ArrowRight'||e.key==='ArrowLeft')&&!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey
      &&keyTargetKind(handle,e.target,wrap)==='single-line'&&(e.key==='ArrowRight'?caretAtEnd(e.target):e.target.selectionStart===0&&e.target.selectionEnd===0)){
    e.preventDefault();e.stopPropagation();onDocumentBoundary(e.key==='ArrowLeft'?'before':'after');
   }
   return;
  }
  const targetKind=keyTargetKind(handle,e.target,wrap);
  if(!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   const entries=formCursorEntries(wrap),index=entries.findIndex(item=>item.wrap===wrap);
   let dest=null,atBoundary=false;
   if(targetKind==='single-line'){
    if(e.key==='ArrowRight'&&caretAtEnd(e.target)){dest={index,side:'after'};atBoundary=true;}
    if(e.key==='ArrowLeft'&&e.target.selectionStart===0&&e.target.selectionEnd===0){dest=index>0?{index:index-1,side:'after'}:{index,side:'before'};atBoundary=true;}
   }else if(targetKind==='handle'||targetKind==='frame'){
    dest=formCursorTarget(entries,index,handle.dataset.formCursorSide||'after',e.key);atBoundary=true;
   }
   if(index>=0&&atBoundary){
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();
    if(dest)focusFormCursor(entries[dest.index],dest.side);
    return;
   }
  }
  const action=layoutKeyAction({key:e.key,targetKind,
   breakAfter:current.breakAfter,caretAtEnd:caretAtEnd(e.target),
   isComposing:e.isComposing||e.keyCode===229,ctrlKey:e.ctrlKey,metaKey:e.metaKey,altKey:e.altKey,shiftKey:e.shiftKey});
  if(!action)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();
  if(action.textInsert!==undefined){startText(action.textInsert);return;}
  emit(action.sizeStep?{size:stepSize(current.size,action.sizeStep)}:action);
 },true);
 /* The handle is a button: Enter/Space would otherwise fire a click that
  * bubbles to the host editor. The keydown above already consumed Enter;
  * swallow the click so it can never move focus or insert anything. */
 handle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
 /* Mouse-only break operation: the bar is a cursor, not selectable,
  * so a plain click only focuses it; double-click toggles the break. */
 if(!documentFlow)handle.addEventListener('dblclick',e=>{e.preventDefault();e.stopPropagation();
  focusFormCursor({wrap,handle});
  emit({break_after:current.breakAfter?null:true});});
 handle.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  /* preventDefault above suppresses the browser's focus-on-click, which
   * left keyboard focus on whatever was focused before (in a Markdown
   * document: CodeMirror's textarea). Focus the handle explicitly so
   * Enter/Delete/arrows after a click or drag act on the layout. */
  if(!documentFlow)focusFormCursor({wrap,handle});
  const id=e.pointerId,startX=e.clientX,startWidth=wrap.getBoundingClientRect().width;
  let width=startWidth,moved=false;
  wrap.classList.add('frb-layout-resizing');
  const move=ev=>{
   if(ev.pointerId!==id)return;
   ev.preventDefault();ev.stopPropagation();
   width=Math.round(Math.max(dragFloor(sizeDefinitions),startWidth+ev.clientX-startX));
   moved=moved||Math.abs(ev.clientX-startX)>2;
   wrap.style.width=width+'px';wrap.style.flex='0 0 '+width+'px';
   onResizeLive?.();
  };
  const finish=(ev,commit)=>{
   if(ev&&ev.pointerId!==id)return;
   handle.removeEventListener('pointermove',move);
   handle.removeEventListener('pointerup',up);
   handle.removeEventListener('pointercancel',cancel);
   handle.removeEventListener('lostpointercapture',cancel);
   wrap.classList.remove('frb-layout-resizing');
   try{if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);}catch{}
   if(commit&&moved)emit({size:snapWidth(width,sizeDefinitions)});
   else apply(wrap,current);
   onResizeLive?.();
   if(documentFlow&&commit&&!moved)onDocumentBoundary();
  };
  const up=ev=>finish(ev,true),cancel=ev=>finish(ev,false);
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',up);
  handle.addEventListener('pointercancel',cancel);
  handle.addEventListener('lostpointercapture',cancel);
  handle.setPointerCapture(id);
 });
 return{get resolved(){return current;},
  refresh(nextSpec){current=apply(wrap,resolveLayout(nextSpec??spec));if(!documentFlow){syncText();if(document.activeElement===handle)focusFormCursor({wrap,handle},handle.dataset.formCursorSide||'after');}return current;}};
}
/* Document rows align Markdown's first line to the actual value area,
 * not a caption or the full frame. The component exposes its value
 * anchor, the layout manager only measures geometry. No type dispatch. */
function alignDocumentRows(group){
 if(!group?.isConnected||!group.getBoundingClientRect)return;
 const children=[...group.children].filter(e=>!e.classList.contains('frb-layout-break')&&!e.classList.contains('frb-flow-caret-overlay'));
 const rows=[];
 for(const el of children){
  const rect=el.getBoundingClientRect(),offset=Number(el.dataset.flowValueOffset||0),top=rect.top-offset;
  let row=rows.find(r=>Math.abs(r.top-top)<3);
  if(!row){row={top,items:[]};rows.push(row);}
  row.items.push({el,rect});
 }
 for(const row of rows){
  const anchors=row.items.map(({el})=>el.querySelector('[data-frb-flow-value-anchor]')).filter(Boolean);
  const baseline=anchors.length?Math.max(...anchors.map(el=>{const r=el.getBoundingClientRect();return r.top+Math.max(0,(r.height-24)/2);})):row.top;
  for(const {el} of row.items){
   if(!el.classList.contains('frb-document-markdown-run'))continue;
   const offset=Math.max(0,Math.round(baseline-row.top));
   if(Number(el.dataset.flowValueOffset||0)!==offset){
    el.dataset.flowValueOffset=String(offset);el.style.marginTop=offset+'px';
   }
  }
 }
}
/* Empty document insertion caret: visual position only. It must never
 * contribute a flex item, a gap, or a row height. Coordinates are relative
 * to the group, so scrolling moves the caret with the document. */
function positionDocumentCaret(host,wrap,side){
 const group=wrap?.parentNode;if(!group?.getBoundingClientRect||!wrap.getBoundingClientRect)return;
 const frame=group.getBoundingClientRect(),r=wrap.getBoundingClientRect();
 let target=wrap,edge=side==='before'?'left':'right',x=0,y=0;
 if(side==='after-break'){
  // Skip the transient input host and the actual break spacer.
  let next=wrap.nextElementSibling,spacer=null;
  while(next&&(next===host||next.classList.contains('frb-layout-break')||next.classList.contains('frb-flow-caret-overlay'))){
   if(next.classList.contains('frb-layout-break'))spacer=next;
   next=next.nextElementSibling;
  }
  if(next){target=next;edge='left';}
  else{
   x=frame.left;y=spacer?.getBoundingClientRect?.().top??r.bottom;
   host.style.left=(x-frame.left)+'px';host.style.top=(y-frame.top)+'px';host.dataset.flowValueOffset='0';return;
  }
 }
 const bounds=target.getBoundingClientRect(),anchor=target.querySelector?.('[data-frb-flow-value-anchor]')?.getBoundingClientRect?.();
 x=edge==='left'?bounds.left-5:bounds.right+3;
 // A full-width component has no room to the right. Keep its boundary
 // visible within the document without making the component narrower.
 x=Math.min(x,frame.right-10);
 y=anchor?anchor.top+Math.max(0,(anchor.height-24)/2):bounds.top;
 host.style.left=Math.round(x-frame.left)+'px';host.style.top=Math.round(y-frame.top)+'px';
 host.dataset.flowValueOffset=String(Math.round(y-bounds.top+Number(target.dataset.flowValueOffset||0)));
}
g.FRBComponentLayoutManager=Object.freeze({SIZE_CLASSES,STANDARD_EDITOR_SIZES,SINGLE_LINE_INPUT_TYPES,isSize,editorSizes,resolve,snapWidth,stepSize,dragFloor,layoutKeyAction,keyTargetKind,caretAtEnd,apply,bind,syncBreakSpacer,alignDocumentRows,positionDocumentCaret,nearestRowPosition,formCursorTarget});
})(globalThis);
