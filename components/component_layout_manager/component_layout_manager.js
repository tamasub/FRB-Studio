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
function resolve({spec={},commonViewDefs=null,sizeDefinitions=null,defaultSize='M',autoWidth=false}={}){
 /* Auto width (prose between controls, 2026-12-31): the absence of
  * a document size IS the width -- the item grows to the right end
  * of its row segment. A document size XS..L fixes the width like
  * any control; FULL is not a prose width (a 100% basis would push
  * the next object to the next line), so it resolves to auto and
  * is never written back. No common/default size applies: auto is
  * the default state, not a fallback class. */
 if(autoWidth){
  const size=['XS','S','M','L'].includes(spec.size)?spec.size:'AUTO';
  return Object.freeze({size,source:size==='AUTO'?'auto':'document',
   width:size==='AUTO'?'AUTO':editorSizes(sizeDefinitions)[size],
   breakAfter:spec.break_after===true});
 }
 let size=null,source='default';
 if(isSize(spec.size)){size=spec.size;source='document';}
 else{
  const common=commonSize(spec,commonViewDefs);
  if(common){size=common;source='common';}
  else size=isSize(defaultSize)?defaultSize:'M';
 }
 const width=editorSizes(sizeDefinitions)[size];
 return Object.freeze({size,source,width,breakAfter:spec.break_after===true});
}
// Shared geometric vertical navigation. Logical position/state belongs
// to the host (Form layout handles vs document gaps).
function nearestRowPosition(items,{x,y},direction){
 const candidates=items.map((item,index)=>({...item,index,dy:direction*(item.y-y),dx:Math.abs(item.x-x)}))
  .filter(item=>item.dy>=3).sort((a,b)=>a.dy-b.dy||a.dx-b.dx);
 const first=candidates[0];return first?candidates.filter(c=>c.dy<=first.dy+12).sort((a,b)=>a.dx-b.dx)[0]:null;
}
/* Vertical movement like a text editor (2026-12-30): keep the goal
 * column x and land directly above/below it on the adjacent visual
 * row. Items are object rectangles {left,right,top,bottom}. When the
 * goal column falls inside an object, a caret cannot sit smoothly
 * there, so the landing is that object's head ('before', inside:true
 * so a prose host may instead place the caret at the column inside
 * its text). In a gap, the nearer object edge wins; past the row end
 * is 'after' the last object, before the row start is 'before' the
 * first. Comparing right edges only (the old nearestRowPosition use)
 * sent a caret above an object to that object's right end instead. */
function verticalRowTarget(items,{x,y},direction){
 const rects=items.map((item,index)=>({...item,index})).filter(item=>[item.left,item.right,item.top].every(Number.isFinite));
 if(!rects.length)return null;
 const rows=[];
 for(const item of rects.slice().sort((a,b)=>a.top-b.top||a.left-b.left)){
  let row=rows.find(r=>Math.abs(r.top-item.top)<12);
  if(!row){row={top:item.top,bottom:item.bottom??item.top,items:[]};rows.push(row);}
  row.bottom=Math.max(row.bottom,item.bottom??item.top);row.items.push(item);
 }
 rows.sort((a,b)=>a.top-b.top);
 /* The current row is the LAST row containing y, not the first
  * (2026-12-30, real Trial document): a component row is tall
  * (caption + input), so its bottom+6 tolerance reaches into the
  * short prose row right below it. First-match then read the prose
  * caret (cccc) as still on the component row above -- Down landed
  * back on cccc itself, and Up from the prose below the next
  * component row (ffff) skipped that row and landed on cccc. */
 let current=-1;
 rows.forEach((r,i)=>{if(y>=r.top-6&&y<=r.bottom+6)current=i;});
 let row=null;
 if(current>=0)row=rows[current+direction]||null;
 else if(direction>0)row=rows.find(r=>r.top>y+6)||null;
 else row=rows.filter(r=>r.bottom<y-6).at(-1)||null;
 if(!row)return null;
 const sorted=row.items.slice().sort((a,b)=>a.left-b.left);
 for(let i=0;i<sorted.length;i++){
  const item=sorted[i];
  if(x<=item.left){
   if(i===0)return{index:item.index,side:'before',inside:false,atRowStart:true};
   const prev=sorted[i-1];
   return x-prev.right<=item.left-x?{index:prev.index,side:'after',inside:false}:{index:item.index,side:'before',inside:false};
  }
  if(x<item.right)return{index:item.index,side:'before',inside:true};
  if(x===item.right)return{index:item.index,side:'after',inside:false};
 }
 return{index:sorted.at(-1).index,side:'after',inside:false,atRowEnd:true};
}
function formCursorEntries(wrap){
 const parent=wrap?.parentNode;if(!parent?.classList?.contains('frb-layout-flow'))return [];
 return [...parent.children].flatMap(el=>{
  if(el.hidden||!el.classList.contains('frb-layout-item')||el.getClientRects&&el.getClientRects().length===0)return [];
  const handle=el.querySelector?.('.frb-layout-resize-handle');
  return handle&&!handle.disabled?[{wrap:el,handle}]:[];
 });
}
/* The visible bar is the low 24px cursor everywhere (2026-12-30):
 * the same height as the document caret beside the component, on
 * the value-anchor row, never stretched over caption + control.
 * The grab area stays full height; only the painted line is low.
 * CSS reads --frb-form-caret-top, so refresh it whenever focus
 * enters the component, not only when the bar itself is focused. */
/* The value anchor that belongs to this item itself. A frame item
 * (a box) contains other items with their own anchors; aligning the
 * box's bar/caret to an inner control's row would put the cursor
 * deep inside the frame instead of beside the box object. */
function ownValueAnchor(wrap){
 const anchor=wrap?.querySelector?.('[data-frb-flow-value-anchor]');
 if(!anchor)return null;
 const owner=typeof anchor.closest==='function'?anchor.closest('.frb-layout-item'):null;
 return owner&&owner!==wrap&&wrap.contains?.(anchor)?null:anchor;
}
function syncCaretTop(wrap){
 const r=wrap?.getBoundingClientRect?.(),a=ownValueAnchor(wrap)?.getBoundingClientRect?.();
 if(r&&a)wrap.style?.setProperty?.('--frb-form-caret-top',Math.max(0,a.top-r.top+(a.height-24)/2)+'px');
 else wrap?.style?.removeProperty?.('--frb-form-caret-top');
}
function focusFormCursor(entry,side='after'){
 if(!entry)return false;
 const {wrap,handle}=entry;
 handle.dataset.formCursorSide=side;
 syncCaretTop(wrap);
 handle.focus({preventScroll:true});
 wrap.scrollIntoView?.({block:'nearest',inline:'nearest'});
 return true;
}
function formCursorTarget(entries,index,side,direction){
 if(index<0)return null;
 if(direction==='ArrowRight')return side==='before'?{index,side:'after'}:index+1<entries.length?{index:index+1,side:'after'}:null;
 if(direction==='ArrowLeft')return side==='before'?null:index>0?{index:index-1,side:'after'}:{index,side:'before'};
 const current=entries[index].wrap.getBoundingClientRect?.();if(!current)return null;
 const rects=entries.map(({wrap})=>wrap.getBoundingClientRect());
 const dest=verticalRowTarget(rects,{x:side==='before'?current.left:current.right,y:current.top},direction==='ArrowUp'?-1:1);
 return dest?{index:dest.index,side:dest.side}:null;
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
function stepSize(size,delta,{autoWidth=false,width=null,sizeDefinitions=null}={}){
 /* AUTO sits past L for an auto-width item: stepping right from L
  * returns to auto (the caller clears the document size), and
  * stepping left from auto lands on the largest class below the
  * rendered width, so the first Shift+Left always narrows instead
  * of jumping to a blind default class wider than the row segment
  * the item currently fills. */
 if(autoWidth&&size==='AUTO'){
  if(delta>=0)return'AUTO';
  const sizes=editorSizes(sizeDefinitions);
  const below=['L','M','S','XS'].find(k=>width==null||sizes[k]<width);
  return below||'XS';
 }
 const i=SIZE_CLASSES.indexOf(size);
 const next=Math.min(SIZE_CLASSES.length-1,Math.max(0,(i<0?2:i)+delta));
 if(autoWidth&&SIZE_CLASSES[next]==='FULL')return'AUTO';
 return SIZE_CLASSES[next];
}
/* Keyboard layout operation. The vertical bar is a text-editor cursor
 * sitting after the component, so the keys behave like that cursor:
 *   - single-line input: plain Enter is the component's own confirm
 *     (2026-12-29: Enter inside a TextBox / caption input must confirm
 *     only, never break the line or cross the boundary; the break
 *     operation lives on the bar -- handle/frame Enter -- and on
 *     Shift+Enter / double-click). Delete with the caret at the very
 *     end of the text (nothing left to delete forward) clears the break and joins the next component
 *     onto the line -- measured 2026-12-20 in the Markdown editor,
 *     where Delete behind 年齢（Markdown） did nothing because the
 *     input classified every Delete as text editing. Delete with text
 *     ahead of the caret, Backspace and arrows stay text editing;
 *   - Shift+Enter toggles the break from every focus position inside
 *     the component (single-line, control, editable, handle, frame;
 *     an inline-edit session such as the caption input excepted):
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
  // Plain Enter inside a single-line input is confirm only: no break,
  // no boundary crossing, whatever the current break state. The key
  // falls through to the component (TextBox confirms, MultiSelect
  // opens its list, the caption inline edit finishes). Breaking is
  // the bar's operation: handle/frame Enter, Shift+Enter, dblclick.
  if(key==='Delete'&&caretAtEnd)return{break_after:null};
  return null;
 }
 if(targetKind==='editable')return null;
 if(key==='Delete'||key==='Backspace')return{break_after:null};
 if(targetKind==='control')return null;
 if(key==='Enter')return breakAfter?{boundary:'after'}:{break_after:true};
 if(shiftKey&&key==='ArrowRight')return{sizeStep:1};
 if(shiftKey&&key==='ArrowLeft')return{sizeStep:-1};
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
function syncBreakSpacer(wrap,breakAfter){
 const parent=wrap.parentNode;
 if(!parent?.classList?.contains('frb-layout-flow'))return;
 const anchor=wrap;
 const next=anchor.nextElementSibling;
 const spacer=next?.classList?.contains('frb-layout-break')?next:null;
 if(breakAfter&&!spacer){
  const el=document.createElement('div');
  el.className='frb-layout-break';el.classList.add('frb-layout-break');el.setAttribute('aria-hidden','true');
  parent.insertBefore(el,anchor.nextSibling);
 }else if(!breakAfter&&spacer)spacer.remove();
}
function apply(wrap,resolved,autoWidth=false){
 wrap.classList.add('frb-layout-item');
 const auto=resolved.width==='AUTO';
 wrap.dataset.layoutSize=auto?'AUTO':resolved.size;
 wrap.dataset.layoutSource=resolved.source;
 wrap.classList.toggle('frb-layout-break-after',resolved.breakAfter);
 /* flex-shrink must stay 0: with shrink 1 the break-after margin (or a
  * crowded row) compresses the item to the CSS min-width, so the size
  * class stops being the rendered width and arrow keys cannot recover
  * it. Items that do not fit wrap to the next line instead. */
 /* Auto width (prose between controls, 2026-12-30): no size class;
  * the item grows to the right end of its row segment. The 120px
  * basis is only the line-breaking floor -- if that much room is
  * not left on the row, the item wraps and then fills its row.
  * A document size XS..L (2026-12-31) fixes the width instead,
  * exactly like a control, so short prose no longer pushes the
  * next object away. */
 if(auto){wrap.style.width='auto';wrap.style.flex='1 1 120px';}
 else if(resolved.width==='FULL'){wrap.style.width='100%';wrap.style.flex='0 0 100%';}
 else{wrap.style.width=resolved.width+'px';wrap.style.flex='0 0 '+resolved.width+'px';}
 /* Legacy text_after elements are not rendered (2026-12-29: the
  * concept is abolished; prose is an independent object). */
 wrap.nextElementSibling?.classList?.contains('frb-layout-text-after')&&wrap.nextElementSibling.remove();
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
  resizable={width:true,height:false},readOnly=false,autoWidth=false,onLayout,onResizeLive,onDocumentBoundary,onDocumentText,onDocumentVertical}=options;
 /* One model for every host (2026-12-29): no host switch,
  * no text_after. onDocumentBoundary is only the host's navigation
  * port at the component boundary (Markdown: into the document
  * cursor; Form: to the neighbouring field). onDocumentText is the
  * host's prose port: typing at the bar (the cursor after the
  * component) hands the first character to the host, which opens
  * its independent prose object there. Hosts without prose behind
  * the component (Form) simply do not provide it, and typing at
  * the bar stays inert instead of jumping to the next field. */
 const resolveLayout=next=>resolve({spec:next,commonViewDefs,sizeDefinitions,defaultSize,autoWidth});
 /* Rebinding the same wrap replaces the previous binding: a prose
  * wrap is rebound after every edit session (its preview rebuild
  * removes the handle), and stacked keydown listeners would step
  * the size once per past edit. One wrap, one layout binding. */
 wrap._frbLayoutDispose?.();wrap._frbLayoutDispose=null;
 let current=apply(wrap,resolveLayout(spec),autoWidth);
 if(readOnly||!resizable?.width)return{get resolved(){return current;},refresh(nextSpec){current=apply(wrap,resolveLayout(nextSpec??spec),autoWidth);syncCaretTop(wrap);return current;}};
 const handle=document.createElement('span');
 handle.className='frb-layout-resize-handle';
 /* The bar is a cursor, not a selectable object: keep it out of the
  * tab order. Focus inside the component shows it (CSS :focus-within);
  * a drag still focuses it programmatically for Enter/Delete/arrows. */
 handle.tabIndex=-1;
 handle.title='矢印：部品間移動・幅調整（ドラッグ／Shift+←→）・Enterで改行・Shift+Enterまたは二重クリックで改行切替・Deleteで改行解除';
 handle.setAttribute('aria-label','コンポーネントの幅調整と改行');
 wrap.append(handle);
 const onFocusIn=()=>syncCaretTop(wrap);
 wrap.addEventListener?.('focusin',onFocusIn);
 const emit=patch=>{onLayout?.(patch);};
 /* Capture on the wrap, not bubble on the handle: a component inside a
  * Markdown editor lives under CodeMirror, whose hidden textarea keeps
  * focus when the frame (not an input) is clicked. Without this, Enter
  * reached CodeMirror and inserted a Markdown newline while the layout
  * break never happened. Capture also runs before the input's own
  * keydown stopPropagation, so layout keys win here while text editing
  * keys fall through untouched. One exception: an inline-edit session
  * inside the component (the caption input, marked
  * data-frb-inline-edit by the host's inline editor) owns every key --
  * its Enter confirms the caption, its arrows edit the caption text;
  * the layout must not turn either into a break or a boundary jump
  * (2026-12-29: caption Enter broke the line instead of confirming,
  * because this capture ran before the inline input's own handler). */
 const onKeydown=e=>{
  /* An auto-width item's interior is text (prose): layout keys
   * belong to its bar only. Shift+Enter / Shift+arrows inside the
   * text editor stay text operations, never a break or resize. */
  if(autoWidth&&e.target!==handle)return;
  if(e.target?.closest?.('[data-frb-inline-edit]'))return;
  /* An inline-edit entrance inside the item (prose chunk / frame
   * interior / caption label, marked data-frb-inline-target by the
   * host) owns plain keys: Enter there opens that editor, it does
   * not break the surrounding box. Shift+Enter / Shift+arrows stay
   * the layout operation from every focus position. */
  if(e.target!==handle&&!e.shiftKey&&e.target?.closest?.('[data-frb-inline-target]'))return;
  /* A nested layout item (a control inside a Box, a Box inside a
   * Box) owns its keys: this outer binding must not turn the inner
   * item's Enter/Delete/arrows into the outer item's break. The
   * handle is a direct child, so bar operation is unaffected. */
  const innerItem=e.target?.closest?.('.frb-layout-item');
  if(innerItem&&innerItem!==wrap)return;
  const targetKind=keyTargetKind(handle,e.target,wrap);
  if(!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   const entries=formCursorEntries(wrap),index=entries.findIndex(item=>item.wrap===wrap);
   let dest=null,atBoundary=false,boundary=null;
   if(targetKind==='single-line'){
    if(e.key==='ArrowRight'&&caretAtEnd(e.target)){boundary='after';atBoundary=true;}
    if(e.key==='ArrowLeft'&&e.target.selectionStart===0&&e.target.selectionEnd===0){boundary='before';atBoundary=true;}
   }else if(targetKind==='handle'||targetKind==='frame'){
    dest=formCursorTarget(entries,index,handle.dataset.formCursorSide||'after',e.key);atBoundary=true;
    boundary=e.key==='ArrowLeft'||e.key==='ArrowUp'?'before':'after';
   }
   if(atBoundary){
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();
    /* Up/Down at the bar is row movement, not a boundary crossing:
     * the host that owns document rows (Markdown) receives the
     * direction and the bar's goal column. Hosts without the port
     * keep the Form handle movement computed above. */
    if((e.key==='ArrowUp'||e.key==='ArrowDown')&&onDocumentVertical){
     const r=wrap.getBoundingClientRect?.();
     onDocumentVertical(e.key==='ArrowUp'?-1:1,handle.dataset.formCursorSide==='before'?r?.left:r?.right);
    }
    else if(onDocumentBoundary)onDocumentBoundary(boundary);
    else if(dest)focusFormCursor(entries[dest.index],dest.side);
    return;
   }
  }
  /* Typing at the bar: the bar is a text cursor after the component,
   * so a printable key there starts prose behind it (this worked
   * before text_after was abolished, 2026-12-29: the prose object
   * replaced the attribute, but the typing entrance must remain).
   * The handle itself is not editable, so hand the character to the
   * host port and let it open/focus its prose draft with it. An IME
   * start (Process/229/composing) opens the draft empty and is NOT
   * preventDefaulted, so composition continues in the draft. */
  if(onDocumentText&&(targetKind==='handle'||targetKind==='frame')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   if(e.isComposing||e.keyCode===229||e.key==='Process'){
    e.stopPropagation();e.stopImmediatePropagation?.();
    onDocumentText('');
    return;
   }
   if(typeof e.key==='string'&&e.key.length===1){
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();
    onDocumentText(e.key);
    return;
   }
  }
  const action=layoutKeyAction({key:e.key,targetKind,
   breakAfter:current.breakAfter,caretAtEnd:caretAtEnd(e.target),
   isComposing:e.isComposing||e.keyCode===229,ctrlKey:e.ctrlKey,metaKey:e.metaKey,altKey:e.altKey,shiftKey:e.shiftKey});
  if(!action)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();
  if(action.boundary){onDocumentBoundary?.(action.boundary);return;}
  if(action.sizeStep){
   const next=stepSize(current.size,action.sizeStep,
    {autoWidth,width:wrap.getBoundingClientRect?.().width,sizeDefinitions});
   emit({size:next==='AUTO'?null:next});
  }else emit(action);
 };
 wrap.addEventListener('keydown',onKeydown,true);
 wrap._frbLayoutDispose=()=>{
  wrap.removeEventListener?.('keydown',onKeydown,true);
  wrap.removeEventListener?.('focusin',onFocusIn);
  handle.remove();
 };
 /* Swallow handle clicks so they never bubble to the host editor. */
 handle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
 /* Mouse-only break operation: the bar is a cursor, not selectable,
  * so a plain click only focuses it; double-click toggles the break. */
 handle.addEventListener('dblclick',e=>{e.preventDefault();e.stopPropagation();
  focusFormCursor({wrap,handle});
  emit({break_after:current.breakAfter?null:true});});
 handle.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  /* preventDefault above suppresses the browser's focus-on-click, which
   * left keyboard focus on whatever was focused before (in a Markdown
   * document: CodeMirror's textarea). Focus the handle explicitly so
   * Enter/Delete/arrows after a click or drag act on the layout. */
  focusFormCursor({wrap,handle});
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
   if(commit&&moved){
    const snapped=snapWidth(width,sizeDefinitions);
    /* Dragging an auto-width item back out past L restores auto:
     * the document size is cleared, never written as FULL. */
    emit({size:autoWidth&&snapped==='FULL'?null:snapped});
   }else apply(wrap,current,autoWidth);
   onResizeLive?.();
   /* A plain click only focuses the handle (pointerdown above).
    * It must not cross the boundary: Form has no prose object behind
    * the component, so moving to the next field on click is a jump
    * the user did not ask for. Boundary crossing is arrows only. */
  };
  const up=ev=>finish(ev,true),cancel=ev=>finish(ev,false);
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',up);
  handle.addEventListener('pointercancel',cancel);
  handle.addEventListener('lostpointercapture',cancel);
  handle.setPointerCapture(id);
 });
 return{get resolved(){return current;},
  refresh(nextSpec){current=apply(wrap,resolveLayout(nextSpec??spec),autoWidth);syncCaretTop(wrap);return current;}};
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
  const anchors=row.items.map(({el})=>ownValueAnchor(el)).filter(Boolean);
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
 const bounds=target.getBoundingClientRect(),anchor=ownValueAnchor(target)?.getBoundingClientRect?.();
 // The caret belongs OUTSIDE the control on both sides, with the same
 // 3px gap: the 2px caret line sits at bounds.left-5 before the object
 // and at bounds.right+3 after it. Never clamp it back inside the
 // group -- at a row head (or after a full-width object) that clamp
 // put the line inside the textbox/combobox frame, which reads as
 // "editing the value" instead of "standing beside the object"
 // (2026-12-30). The editor's line padding (16px) leaves room for
 // the outside position at both document edges.
 x=edge==='left'?bounds.left-5:bounds.right+3;
 y=anchor?anchor.top+Math.max(0,(anchor.height-24)/2):bounds.top;
 host.style.left=Math.round(x-frame.left)+'px';host.style.top=Math.round(y-frame.top)+'px';
 host.dataset.flowValueOffset=String(Math.round(y-bounds.top+Number(target.dataset.flowValueOffset||0)));
}
g.FRBComponentLayoutManager=Object.freeze({SIZE_CLASSES,STANDARD_EDITOR_SIZES,SINGLE_LINE_INPUT_TYPES,isSize,editorSizes,resolve,snapWidth,stepSize,dragFloor,layoutKeyAction,keyTargetKind,caretAtEnd,apply,bind,syncBreakSpacer,alignDocumentRows,positionDocumentCaret,nearestRowPosition,verticalRowTarget,formCursorTarget});
})(globalThis);
