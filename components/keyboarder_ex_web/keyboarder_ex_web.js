(function(g){'use strict';
// Browser navigation adapter: same arrow-key intent as Launch's Qt Keyboarder Ex.
function bindList(el,{next,back,toggle}={}){el.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;const items=[...el.querySelectorAll('[data-kex-item]:not(:disabled)')],i=items.indexOf(el.ownerDocument.activeElement);if(i<0)return;if(e.key==='0'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!e.target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();e.stopPropagation();items[i].click();return;}if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const target=items[Math.max(0,Math.min(items.length-1,i+(e.key==='ArrowDown'?1:-1)))];if(el.closest('.frb-kex-popup,.frb-airgrid-window')){target?.focus({preventScroll:true});if(target){const a=target.getBoundingClientRect(),b=el.getBoundingClientRect();if(a.top<b.top)el.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)el.scrollTop+=a.bottom-b.bottom;}}else target?.focus();}else if(e.key==='ArrowRight'&&next){e.preventDefault();next(items[i]);}else if(e.key==='ArrowLeft'&&back){e.preventDefault();back();}else if(e.key===' '&&toggle){e.preventDefault();toggle(items[i]);}});}
// Row navigation is distinct from cell drill-down; cells are reachable with Tab.
function bindGrid(el,{next,back,toggle}={}){el.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229||e.defaultPrevented)return;const target=el.ownerDocument.activeElement,row=target?.closest('.frb-data-row');if(!row||!el.contains(row))return;const rows=[...el.querySelectorAll('.frb-data-row')],i=rows.indexOf(row);if(e.key==='0'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();e.stopPropagation();target.click();return;}if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const dest=rows[Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowDown'?1:-1)))];const cell=target.dataset.field===undefined?null:[...dest.querySelectorAll('[data-field]:not(:disabled)')].find(x=>x.dataset.field===target.dataset.field);(cell||dest).focus();}else if(e.key==='ArrowRight'&&next){e.preventDefault();next(target.dataset.field===undefined?row:target);}else if(e.key==='ArrowLeft'&&back){e.preventDefault();back();}else if(e.key===' '&&toggle){e.preventDefault();toggle(target.dataset.field===undefined?row:target);}});}
// One floating surface per document. No layout participation and no scroll-to-focus.
let activePopup;
function createPopup(anchor,{width=520,mount=null,bounds=null,align="start"}={}) {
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
 function outside(e){if(!panel.contains(e.target)&&!anchor.contains(e.target))close(false);}
 function key(e){if(e.key==='Escape'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();close();}}
 function moved(e){if(!panel.contains(e.target))position();}
 function show(){if(disposed)return false;if(opened)return true;activePopup?.close(false);activePopup=controller;opened=true;(mount||doc.body).append(panel);panel.hidden=false;anchor.setAttribute('aria-expanded','true');
  doc.addEventListener('pointerdown',outside,true);doc.addEventListener('keydown',key,true);doc.addEventListener('scroll',moved,true);win.addEventListener('resize',position);position();return opened;}
 function close(restore=true){if(!opened)return;opened=false;panel.hidden=true;panel.remove();anchor.setAttribute('aria-expanded','false');
  doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',key,true);doc.removeEventListener('scroll',moved,true);win.removeEventListener('resize',position);if(activePopup===controller)activePopup=null;if(restore&&anchor.isConnected)focus(anchor);}
 const controller={panel,show,close,position,focus,get isOpen(){return opened;},destroy(){close(false);disposed=true;}};
 return controller;
}
// Optional history-row action: never activates the sibling selection control.
function historyDeleteButton(doc,label,action){const b=doc.createElement('button');b.type='button';b.className='frb-history-delete';b.textContent='×';b.title=label;b.setAttribute('aria-label',label);b.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();action();});return b;}
g.FRBKeyboarderExWeb={bindList,bindGrid,createPopup,historyDeleteButton};
})(window);
