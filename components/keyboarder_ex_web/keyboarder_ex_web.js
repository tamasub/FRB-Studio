(function(g){'use strict';
// A focused trigger uses the same activation path as a mouse or Enter click.
function bindTrigger(anchor){
 const key=e=>{
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.key!=='/'||e.ctrlKey||e.altKey||e.metaKey||anchor.disabled)return;
  if((anchor.getRootNode?.().activeElement||anchor.ownerDocument.activeElement)!==anchor)return;
  e.preventDefault();e.stopPropagation();
  if(!e.repeat)anchor.click();
 };
 anchor.addEventListener('keydown',key);
 return ()=>anchor.removeEventListener('keydown',key);
}
// Optional search ownership: a list with a search field routes printable
// characters and Backspace there, without losing the initiating keystroke.
function routeListSearch(e,search,{toggle}){
 if(!search||search.disabled||e.ctrlKey||e.altKey||e.metaKey)return false;
 if(e.isComposing||e.keyCode===229||e.key==='Process'||e.key==='Dead'){
  // The real text field, not a synthetic character, owns IME/dead-key input.
  search.focus({preventScroll:true});
  return true;
 }
 if(e.key==='0'&&!e.shiftKey&&(e.code==='Numpad0'||e.location===3))return false;
 if(e.key===' '&&toggle)return false;
 const erase=e.key==='Backspace',text=typeof e.key==='string'&&[...e.key].length===1;
 if(!erase&&!text)return false;
 e.preventDefault();e.stopPropagation();
 search.focus({preventScroll:true});
 let start=search.selectionStart??search.value.length,end=search.selectionEnd??start;
 if(erase&&start===end&&start>0)start-=Array.from(search.value.slice(0,start)).at(-1).length;
 search.setRangeText(erase?'':e.key,start,end,'end');
 search.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
 return true;
}
// Browser navigation adapter: same arrow-key intent as Launch's Qt Keyboarder Ex.
function bindList(el,{next,back,toggle,search}={}){
 el.addEventListener('keydown',e=>{
  if(e.defaultPrevented)return;
  const items=[...el.querySelectorAll('[data-kex-item]:not(:disabled)')],i=items.indexOf(el.getRootNode?.().activeElement||el.ownerDocument.activeElement);
  if(i<0)return;
  const editing=e.target.closest('input,textarea,select,[contenteditable=true]');
  if(!editing&&routeListSearch(e,search,{toggle}))return;
  if(e.isComposing||e.keyCode===229)return;
  // Keep legacy activation for callers without search; in searchable lists
  // reserve only the keypad zero (Finger Zero), leaving digit 0 searchable.
  if(e.key==='0'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!editing&&(!search||e.code==='Numpad0'||e.location===3)){e.preventDefault();e.stopPropagation();items[i].click();return;}
  if(['ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   const target=items[Math.max(0,Math.min(items.length-1,i+(e.key==='ArrowDown'?1:-1)))];
   if(el.closest('.frb-kex-popup,.frb-airgrid-window')||el.getRootNode?.().host?.closest('.frb-kex-popup')){
    target?.focus({preventScroll:true});
    if(target){const a=target.getBoundingClientRect(),b=el.getBoundingClientRect();if(a.top<b.top)el.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)el.scrollTop+=a.bottom-b.bottom;}
   }else target?.focus();
  }else if(e.key==='ArrowRight'&&next){e.preventDefault();next(items[i]);}
  else if(e.key==='ArrowLeft'&&back){e.preventDefault();back();}
  else if(e.key===' '&&toggle){e.preventDefault();toggle(items[i]);}
 });
}
// Row navigation is distinct from cell drill-down; cells are reachable with Tab.
function bindGrid(el,{next,back,toggle}={}){el.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229||e.defaultPrevented)return;const target=el.ownerDocument.activeElement,row=target?.closest('.frb-data-row');if(!row||!el.contains(row))return;const rows=[...el.querySelectorAll('.frb-data-row')],i=rows.indexOf(row);if(e.key==='0'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();e.stopPropagation();target.click();return;}if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const dest=rows[Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowDown'?1:-1)))];const cell=target.dataset.field===undefined?null:[...dest.querySelectorAll('[data-field]:not(:disabled)')].find(x=>x.dataset.field===target.dataset.field);(cell||dest).focus();}else if(e.key==='ArrowRight'&&next){e.preventDefault();next(target.dataset.field===undefined?row:target);}else if(e.key==='ArrowLeft'&&back){e.preventDefault();back();}else if(e.key===' '&&toggle){e.preventDefault();toggle(target.dataset.field===undefined?row:target);}});}
// One floating surface per document. No layout participation and no scroll-to-focus.
let activePopup;
function createPopup(anchor,{width=520,mount=null,bounds=null,align="start",onClose,companion}={}) {
 const doc=anchor.ownerDocument,win=doc.defaultView;
 const panel=doc.createElement('div');panel.className='frb-kex-popup';panel.hidden=true;
 panel.setAttribute('role','dialog');panel.setAttribute('aria-label',anchor.getAttribute('aria-label')||anchor.textContent);
 anchor.setAttribute('aria-expanded','false');anchor.setAttribute('aria-haspopup','dialog');
 let opened=false,disposed=false;
 const focus=target=>target?.focus({preventScroll:true});
 function position(){
  if(!opened)return;
  const r=anchor.getBoundingClientRect(),w=doc.documentElement.clientWidth,h=doc.documentElement.clientHeight,margin=8,gap=5;
  const limit=bounds?.getBoundingClientRect();
  const left=Math.max(0,limit?.left??0)+margin,top=Math.max(0,limit?.top??0)+margin;
  const right=Math.min(w,limit?.right??w)-margin,bottom=Math.min(h,limit?.bottom??h)-margin;
  if(!anchor.isConnected||!anchor.getClientRects().length||r.bottom<=top-margin||r.top>=bottom+margin||r.right<=left-margin||r.left>=right+margin||right<=left||bottom<=top){close(false);return;}
  const pw=Math.min(width,right-left),x=align==='end'?r.right-pw:r.left;
  panel.style.width=pw+'px';panel.style.left=Math.max(left,Math.min(x,right-pw))+'px';
  const below=Math.max(0,bottom-r.bottom-gap),above=Math.max(0,r.top-gap-top);
  const desired=Math.min(340,bottom-top),down=below>=desired||below>=above;
  const room=down?below:above,maxHeight=Math.min(desired,room>=120?room:bottom-top);
  panel.style.maxHeight=Math.max(0,maxHeight)+'px';
  const ph=panel.getBoundingClientRect().height;
  panel.style.top=Math.max(top,Math.min(down?r.bottom+gap:r.top-gap-ph,bottom-ph))+'px';
 }
 function outside(e){if(!panel.contains(e.target)&&!anchor.contains(e.target)&&!companion?.()?.contains(e.target))close(false);}
 function key(e){if(e.key==='Escape'&&!companion?.()&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();close();}}
 function moved(e){if(!panel.contains(e.target))position();}
 function show(){if(disposed)return false;if(opened)return true;activePopup?.close(false);activePopup=controller;opened=true;(mount||doc.body).append(panel);panel.hidden=false;anchor.setAttribute('aria-expanded','true');
  doc.addEventListener('pointerdown',outside,true);doc.addEventListener('keydown',key,true);doc.addEventListener('scroll',moved,true);win.addEventListener('resize',position);position();return opened;}
 function close(restore=true){if(!opened)return;opened=false;panel.hidden=true;panel.remove();anchor.setAttribute('aria-expanded','false');
  doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',key,true);doc.removeEventListener('scroll',moved,true);win.removeEventListener('resize',position);if(activePopup===controller)activePopup=null;if(restore&&anchor.isConnected)focus(anchor);onClose?.();}
 const controller={panel,show,close,position,focus,get isOpen(){return opened;},destroy(){close(false);disposed=true;}};
 return controller;
}
// Optional history-row action: never activates the sibling selection control.
function historyDeleteButton(doc,label,action){const b=doc.createElement('button');b.type='button';b.className='frb-history-delete';b.textContent='×';b.title=label;b.setAttribute('aria-label',label);b.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();action();});return b;}
// File/folder navigation owns the UI and lifecycle; providers only supply data.
const selectorStyle=g.document?.currentScript?.src?new URL('keyboarder_ex_web.css',g.document.currentScript.src).href:'/components/keyboarder_ex_web/keyboarder_ex_web.css';
function filesystemProvider(request){
 const call=(action,data)=>request({action,...data});
 return {drives:true,start:o=>call('start',o),browse:(item,o)=>call('browse',{...o,id:item.id}),choose:(item,o)=>call('choose',{...o,id:item.id})};
}
// Preserve the existing, root-constrained JSON datasource capabilities.
function jsonProvider(adapter){
 const view=async(item)=>({label:item?.label||'JSONデータソースを選択',items:(await adapter.browse(item?.id)).map(e=>({...e,kind:e.kind==='directory'?'folder':'file'}))});
 return {start:()=>view(),browse:item=>view(item),choose:async item=>({kind:'file',path:await adapter.selectedPath(item.id)})};
}
function select({anchor,provider,mode='file_and_folder',initial={type:'Drives'},filter='',selectFolders=true,contextMenu=false,signal,label='Keyboarder Ex'}={}){
 if(!anchor||!provider||!['folder','file_and_folder'].includes(mode)||!['Drives','Path','Files_Exp_Root'].includes(initial?.type)||typeof selectFolders!=='boolean'||typeof contextMenu!=='boolean')return Promise.reject(Error('Keyboarder Exの選択指定が不正です。'));
 if(contextMenu&&!g.FRBContextMenu)return Promise.reject(Error('Context Menu共通部品が読み込まれていません。'));
 if(signal?.aborted)return Promise.resolve(null);
 const doc=anchor.ownerDocument,opts={mode,initial,filter,selectFolders};
 return new Promise(resolve=>{
  let generation=0,settled=false,selected=null,menu=null,view=null,stack=[];
  const popup=createPopup(anchor,{width:520,mount:anchor.closest('dialog[open]'),onClose:finish,companion:()=>menu?.layer});
  popup.panel.classList.add('frb-kex-select-popup');
  const shadow=popup.panel.attachShadow({mode:'open'}),style=doc.createElement('link');style.rel='stylesheet';style.href=selectorStyle;style.onload=()=>popup.position();shadow.append(style);
  const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const host=make('div','frb-kex-selector'),hint=make('div','kex-location',label),notice=make('div','kex-notice'),tools=make('div','kex-tools'),search=make('input','kex-search'),list=make('div','kex-list');
  hint.title=label;notice.hidden=true;notice.setAttribute('role','status');search.type='search';search.placeholder='この階層を検索…';search.setAttribute('aria-label','ファイル・フォルダー候補を検索');list.setAttribute('aria-label','探索候補');
  host.append(hint,notice,tools,search,list);shadow.append(host);
  const navigable=item=>item.kind==='folder';
  const selectable=item=>item.kind==='folder'?selectFolders:mode==='file_and_folder';
  const button=(text,fn,cls)=>{const b=make('button',cls,text);b.type='button';b.onclick=fn;return b;};
  function finish(){if(settled)return;settled=true;generation++;signal?.removeEventListener('abort',abort);menu?.close();popup.destroy();resolve(selected);}
  function abort(){popup.close(false);finish();}
  function message(text){notice.textContent=text||'';notice.hidden=!text;popup.position();}
  function closeMenu(){menu?.close();menu=null;}
  async function choose(item){
   if(!selectable(item))return;const id=++generation;closeMenu();
   try{const result=await provider.choose(item,opts);if(id!==generation||!popup.isOpen)return;selected=result;popup.close();}
   catch(e){if(id===generation&&popup.isOpen)message(e.message);}
  }
  function openMenu(event,item,owner){
   event.preventDefault();event.stopPropagation();
   if(!contextMenu||!g.FRBContextMenu)return;
   closeMenu();
   const items=[];
   if(navigable(item))items.push({id:'navigate',label:'開く',icon:'right',run:()=>enter(item)});
   if(selectable(item))items.push({id:'select',label:item.kind==='folder'?'このフォルダーを選択':'選択',icon:'select',run:()=>choose(item)});
   if(item.path&&g.FRBPopupUI)items.push({id:'copy_path',label:'パスをコピー',icon:'copy',run:()=>g.FRBPopupUI.copyText(item.path)});
   if(!items.length)return;
   const current=new g.FRBContextMenu({owner:popup.panel,onClose:()=>{if(menu===current){menu=null;delete popup.panel.dataset.contextOpen;}if(popup.isOpen&&owner.isConnected)owner.focus({preventScroll:true});}});menu=current;popup.panel.dataset.contextOpen='true';
   current.open({items,anchor:{x:event.clientX,y:event.clientY}});current.main?.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  function row(item){
   const b=button('',()=>navigable(item)?enter(item):choose(item),'kex-item');b.dataset.kexItem='1';b.dataset.entryId=item.id;
   b.title=item.path||item.label;b.append(make('span','kex-icon',navigable(item)?'📁':'📄'),make('span','kex-label',item.label));
   if(navigable(item))b.append(make('span','kex-arrow','›'));
   b.oncontextmenu=e=>openMenu(e,item,b);return b;
  }
  function draw(focusId){
   list.replaceChildren();tools.replaceChildren();if(!view)return;
   const query=search.value.toLocaleLowerCase(),items=view.items.filter(item=>(mode!=='folder'||item.kind==='folder')&&item.label.toLocaleLowerCase().includes(query));
   const hasBack=stack.length>0||view.parent||(!view.rootType&&provider.drives);
   if(hasBack){const b=button('‹ 戻る',back,'kex-nav');b.dataset.kexItem='1';list.append(b);}
   if(view.folder&&selectFolders){const b=button('（このフォルダーを選択）',()=>choose(view.folder),'kex-nav kex-pick-current');b.dataset.kexItem='1';b.oncontextmenu=e=>openMenu(e,view.folder,b);list.append(b);}
   if(provider.drives&&view.rootType!=='Drives')tools.append(button('ドライブ',()=>start({type:'Drives'}),'kex-tool'));
   for(const item of items)list.append(row(item));
   if(!items.length)list.append(make('div','kex-empty','候補なし'));
   popup.position();
   if(focusId){const b=[...list.querySelectorAll('[data-entry-id]')].find(n=>n.dataset.entryId===focusId);if(b)popup.focus(b);else popup.focus(search);}
  }
  async function load(work,after){
   const id=++generation;closeMenu();search.disabled=true;list.replaceChildren(make('div','kex-empty','読み込み中…'));tools.replaceChildren();message('');
   try{const next=await work();if(id!==generation||!popup.isOpen)return;after?.();view=next;hint.textContent=view.label||label;hint.title=hint.textContent;search.value='';search.disabled=false;message(view.notice);draw(view.selectedId);if(!view.selectedId)popup.focus(search);}
   catch(e){if(id===generation&&popup.isOpen){search.disabled=false;list.replaceChildren();message(e.message);if(view)draw();popup.focus(search);}}
  }
  function start(value){load(()=>provider.start({...opts,initial:value}),()=>{stack=[];});}
  function enter(item){const previous=view;load(()=>provider.browse(item,opts),()=>{stack.push(previous);});}
  function back(){
   if(stack.length){generation++;closeMenu();view=stack.pop();hint.textContent=view.label||label;hint.title=hint.textContent;search.value='';search.disabled=false;message(view.notice);draw();popup.focus(search);}
   else if(view?.parent)load(()=>provider.browse(view.parent,opts));
   else if(view&&!view.rootType&&provider.drives)start({type:'Drives'});
   else popup.close();
  }
  search.oninput=()=>draw();search.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return;
   if(e.key==='ArrowDown'){e.preventDefault();popup.focus(list.querySelector('[data-kex-item]:not(:disabled)'));}
   else if(e.key==='Enter'){e.preventDefault();(list.querySelector('[data-entry-id]')||list.querySelector('[data-kex-item]'))?.click();}
  };
  bindList(list,{next:b=>b.click(),back,search});
  signal?.addEventListener('abort',abort,{once:true});
  if(popup.show())start(initial);else finish();
 });
}
g.FRBKeyboarderExWeb={bindTrigger,bindList,bindGrid,createPopup,historyDeleteButton,select,filesystemProvider,jsonProvider};
})(window);
