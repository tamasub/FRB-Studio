/* FRB Table Editor v0.6 — multiline string matrix and scoped styles; no Markdown, CodeMirror or persistence dependency. */
(function(global){
'use strict';
const styleKeys=['align','verticalAlign','bold','italic','strike','color','background'];
const styleObject=s=>{const out={};if(!s||typeof s!=='object'||Array.isArray(s))return out;for(const k of styleKeys){const v=s[k];if(k==='align'&&['left','center','right'].includes(v))out[k]=v;else if(k==='verticalAlign'&&['top','middle','bottom'].includes(v))out[k]=v;else if(['bold','italic','strike'].includes(k)&&typeof v==='boolean')out[k]=v;else if(['color','background'].includes(k)&&typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))out[k]=v;}return out;};
const hasStyle=s=>Object.keys(s).length>0;
const styleMatrix=m=>({table:styleObject(m.styles?.table),rows:m.rows.map((_,r)=>styleObject(m.styles?.rows?.[r])),cells:m.rows.map((row,r)=>row.map((_,c)=>styleObject(m.styles?.cells?.[r]?.[c])))});
const clone=m=>{const out={rows:m.rows.map(r=>r.slice()),align:m.align.slice()},s=styleMatrix(m);if(hasStyle(s.table)||s.rows.some(hasStyle)||s.cells.some(r=>r.some(hasStyle)))out.styles=s;if(m.sizes)out.sizes={rows:m.rows.map((_,i)=>m.sizes.rows[i]??null),cols:m.align.map((_,i)=>m.sizes.cols[i]??null)};if(m.layout){const l={};if(global.FRBDocumentLayout?.width(m.layout.width))l.width=m.layout.width;if(['left','center','right'].includes(m.layout.align))l.align=m.layout.align;if(Object.keys(l).length)out.layout=l;}return out;};
const clamp=(v,n)=>Math.max(0,Math.min(n-1,v));
// Quoted TSV preserves embedded line breaks, tabs and quotes.
function hasClosingQuote(s,start){for(let j=start+1;j<s.length;j++){if(s[j]!=='"')continue;if(s[j+1]==='"'){j++;continue;}return j===s.length-1||/[\t\r\n]/.test(s[j+1]);}return false;}
function parseTSV(text){
  const rows=[];let row=[],field='',quoted=false,atStart=true,ended=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];ended=false;
    if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=ch;continue;}
    if(atStart&&ch==='"'&&hasClosingQuote(text,i)){quoted=true;atStart=false;continue;}
    if(ch==='\t'){row.push(field);field='';atStart=true;continue;}
    if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';atStart=true;ended=true;continue;}
    field+=ch;atStart=false;
  }
  if(!ended||!rows.length){row.push(field);rows.push(row);}return rows;
}
// Geometry is expressed in CSS pixels; drag previews never mutate the model.
const MIN_COL=32, MIN_ROW=24, MAX_TABLE=10000;
const sum=a=>a.reduce((n,x)=>n+x,0);
const limit=(v,min,max)=>Math.min(Math.max(Math.round(v),min),max);
function proportional(values,total,min){
  // Proportional allocation with a minimum; assign rounding remainder once.
  total=Math.max(values.length*min,Math.round(total));
  const result=Array(values.length).fill(0),open=new Set(values.keys());
  let rest=total,weight=sum(values);
  let again=true;while(again){again=false;for(const i of open){if(values[i]*rest/weight<min){result[i]=min;rest-=min;weight-=values[i];open.delete(i);again=true;}}}
  let acc=0,assigned=0,n=0;
  for(const i of open){acc+=values[i]/weight;n++;const end=n===open.size?rest:Math.round(rest*acc);result[i]=end-assigned;assigned=end;}
  return result;
}
function resizeModel(model,geometry,axis,index,dx,dy){
  const next=clone(model),sizes=next.sizes||{rows:next.rows.map(()=>null),cols:next.align.map(()=>null)};
  const align=next.layout?.align, horizontal=dx*(align==='right'?-1:align==='center'?2:1);
  let changed=false;
  if((axis==='col'||axis==='table')&&Math.abs(dx)>=2){
    const cols=geometry.cols.map(x=>Math.max(1,Math.round(x))),total=sum(cols);
    if(cols.length*MIN_COL+1<=MAX_TABLE){
      if(axis==='col'){
        const old=cols[index],max=MAX_TABLE-1-(total-old);
        if(max>=MIN_COL)cols[index]=limit(old+horizontal,MIN_COL,max);
      }else {
        const width=limit(total+horizontal,cols.length*MIN_COL,MAX_TABLE-1);
        if(width!==total)cols.splice(0,cols.length,...proportional(cols,width,MIN_COL));
      }
      if(cols.some((x,i)=>x!==Math.round(geometry.cols[i]))){
        sizes.cols=cols;next.layout={...next.layout,width:(sum(cols)+1)+'px'};changed=true;
      }
    }
  }
  if((axis==='row'||axis==='table')&&Math.abs(dy)>=2){
    const rows=geometry.rows.map(x=>Math.max(MIN_ROW,Math.round(x)));
    if(axis==='row'){
      const h=limit(rows[index]+dy,MIN_ROW,MAX_TABLE);
      if(h!==Math.round(geometry.rows[index])){sizes.rows[index]=h;changed=true;}
    }else{
      // Height is a minimum, never a clipping constraint.
      const heights=proportional(rows,Math.max(rows.length*MIN_ROW,sum(rows)+dy),MIN_ROW).map(x=>Math.min(MAX_TABLE,x));
      if(heights.some((x,i)=>x!==Math.round(geometry.rows[i]))){sizes.rows=heights;changed=true;}
    }
  }
  if(changed)next.sizes=sizes;
  return next;
}
// Scroll the table's own viewport, not the surrounding Markdown document.
function revealInViewport(scroll,target){
  if(!scroll||!target||!scroll.clientWidth||!scroll.clientHeight)return;
  const b=scroll.getBoundingClientRect(),r=target.getBoundingClientRect();
  const left=b.left+scroll.clientLeft,top=b.top+scroll.clientTop,right=left+scroll.clientWidth,bottom=top+scroll.clientHeight;
  if(r.left<left)scroll.scrollLeft+=r.left-left;
  else if(r.right>right&&r.width<=scroll.clientWidth)scroll.scrollLeft+=r.right-right;
  if(scroll.classList.contains('frb-grid-height-capped')){
    if(r.top<top)scroll.scrollTop+=r.top-top;
    else if(r.bottom>bottom&&r.height<=scroll.clientHeight)scroll.scrollTop+=r.bottom-bottom;
  }
}
class TableEditor {
  constructor({model,onChange=()=>{},onSource=()=>{},onUndo=()=>{},onExit=()=>{},onFocus=()=>{},displayValue=v=>v,renderValue=null,createCellEditor=null,cellInsertions=[],documentCommands=null,readOnly=false,disabled=false,selection=null,previewOnly=false,layoutControls=false,scrollViewportHeight=null}={}){
    this.scrollViewportHeight=Number.isFinite(scrollViewportHeight)&&scrollViewportHeight>0?scrollViewportHeight:null;this.layoutControls=layoutControls;this.cellInsertions=cellInsertions;this.documentCommands=documentCommands;this.previewOnly=previewOnly;this.model=clone(model);this.onChange=onChange;this.onSource=onSource;this.onUndo=onUndo;this.onExit=onExit;this.onFocus=onFocus;this.displayValue=displayValue;this.renderValue=renderValue;this.createCellEditor=createCellEditor;this.readOnly=readOnly;this.disabled=disabled;this.anchor=selection?.anchor||[0,0];this.active=selection?.active||[0,0];this.styleScope=['table','row','cell'].includes(selection?.styleScope)?selection.styleScope:'cell';this.normalize();
  }
  static revealInViewport(scroll,target){revealInViewport(scroll,target);}
  static resizeModel(model,geometry,axis,index,dx,dy){return resizeModel(model,geometry,axis,index,dx,dy);}
  normalize(){for(const p of [this.anchor,this.active]){p[0]=clamp(p[0],this.model.rows.length);p[1]=clamp(p[1],this.model.align.length);}}
  getValue(){return clone(this.model);}
  getSelection(){return {anchor:this.anchor.slice(),active:this.active.slice(),styleScope:this.styleScope};}
  range(){return [Math.min(this.anchor[0],this.active[0]),Math.min(this.anchor[1],this.active[1]),Math.max(this.anchor[0],this.active[0]),Math.max(this.anchor[1],this.active[1])];}
  mount(host){
    const root=this.root=document.createElement('span');root.className='frb-grid frb-table-grid'+(this.previewOnly?' frb-grid-preview':'');root.tabIndex=this.disabled?-1:0;root.setAttribute('role','group');root.setAttribute('aria-label','表エディター');host.append(root);
    if(this.previewOnly){root.removeAttribute('tabindex');this.status=document.createElement('span');this.table=document.createElement('table');this.table.className='frb-table frb-grid-table';root.append(this.table);this.render();return this;}
    this.status=document.createElement('span');this.status.className='frb-grid-status';this.status.setAttribute('role','status');root.append(this.status);
    const scroll=this.scrollSurface=document.createElement('span');scroll.className='frb-grid-scroll';root.append(scroll);
    if(this.scrollViewportHeight)scroll.style.setProperty('--frb-table-scroll-max-height',this.scrollViewportHeight+'px');
    const layout=this.scrollLayout=document.createElement('span');layout.className='frb-grid-layout';scroll.append(layout);
    const table=this.table=document.createElement('table');table.className='frb-table frb-grid-table';table.setAttribute('role','grid');layout.append(table);
    if(!this.readOnly&&!this.disabled)this.mountInsertGuide(layout);
    if(!this.disabled)this.mountTableControls(layout);
    this.render();
    // The layout box is the natural in-flow content; absolute controls and
    // focus sinks must not decide whether the height cap is needed.
    if(typeof ResizeObserver==='function'){this.geometryObserver=new ResizeObserver(()=>{
      const changed=this.updateScrollViewport();this.positionTableControls();this.positionFocusSink();
      if(changed)this.root.dispatchEvent(new Event('frb-diagram-resize',{bubbles:true}));
    });this.geometryObserver.observe(this.table);this.geometryObserver.observe(layout);}
    scroll.addEventListener('scroll',()=>{this.hideInsertGuide?.();this.positionFocusSink();});
    // Let native scrolling work inside this surface, rather than the outer
    // CodeMirror mousewheel handler intercepting horizontal scroll.
    scroll.addEventListener('mousewheel',e=>{
      const dx=-(e.wheelDeltaX||0),dy=-(e.wheelDeltaY??e.wheelDelta??0);
      const canX=dx<0?scroll.scrollLeft>0:dx>0&&scroll.scrollLeft+scroll.clientWidth<scroll.scrollWidth-1;
      const canY=scroll.classList.contains('frb-grid-height-capped')&&(dy<0?scroll.scrollTop>0:dy>0&&scroll.scrollTop+scroll.clientHeight<scroll.scrollHeight-1);
      if(canX||canY)e.stopPropagation();
    },{passive:true});
    // A selected cell must have a native text-input target for IME/OS text insertion.
    if(!this.readOnly&&!this.disabled){const sink=this.inputSink=document.createElement('textarea');sink.className='frb-grid-ime-sink';sink.tabIndex=-1;sink.setAttribute('aria-label','選択セルへの入力');sink.rows=1;root.append(sink);
      let composing=false;const transfer=()=>{if(composing||this.editing||!sink.value||!root.isConnected)return;const value=sink.value;sink.value='';this.edit(value);};
      sink.addEventListener('compositionstart',()=>{composing=true;sink.classList.add('frb-ime-composing');});sink.addEventListener('compositionend',e=>{composing=false;sink.classList.remove('frb-ime-composing');if(!e.data){sink.value='';return;}sink.value=e.data;queueMicrotask(transfer);});sink.addEventListener('input',e=>{if(!e.isComposing)transfer();});
      root.addEventListener('focus',()=>{if(!this.editing&&!this._menuFocus)this.focusSink();});
    }
    root.addEventListener('mousedown',e=>e.stopPropagation());root.addEventListener('keydown',e=>this.key(e));
    root.addEventListener('copy',e=>this.clip(e,false));root.addEventListener('cut',e=>this.clip(e,true));root.addEventListener('paste',e=>{if(this.editing||this.readOnly||this.disabled)return;e.preventDefault();e.stopPropagation();this.paste(e.clipboardData.getData('text/plain'));});
    root.addEventListener('focusout',()=>{queueMicrotask(()=>{if(!root.contains(document.activeElement)&&!this.menu?.contains(document.activeElement))this.closeMenu();});});return this;
  }
  mountInsertGuide(layout){
    const guide=this.insertGuide=document.createElement('span');guide.className='frb-grid-insert-guide';guide.hidden=true;
    const button=document.createElement('button');button.type='button';button.textContent='+';guide.append(button);layout.append(guide);
    const hide=()=>{guide.hidden=true;this.insertTarget=null;};this.hideInsertGuide=hide;
    layout.addEventListener('pointermove',e=>{
      if(this.editing||this.resizing||e.buttons||e.target.closest('.frb-grid-insert-guide,.frb-grid-resize-handle,.frb-grid-select-all')){if(e.target.closest('.frb-grid-resize-handle,.frb-grid-select-all'))hide();return;}
      if(e.target.closest('.frb-grid')!==this.root){hide();return;}
      const t=this.table.getBoundingClientRect(),l=layout.getBoundingClientRect(),x=e.clientX,y=e.clientY;
      const rows=Array.from(this.table.rows),cols=Array.from(rows[0]?.cells||[]);let target=null,best=9;
      // Only activate near the outer left/top rails, not while navigating ordinary cells.
      if(x>=t.left-12&&x<=t.left+12){rows.forEach((row,i)=>{const edge=row.getBoundingClientRect().bottom,d=Math.abs(y-edge);if(d<best){best=d;target={axis:'row',index:i,edge};}});}
      if(y>=t.top-12&&y<=t.top+12){cols.forEach((cell,i)=>{const rect=cell.getBoundingClientRect();for(const [edge,index] of [[rect.left,i],[rect.right,i+1]]){const d=Math.abs(x-edge);if(d<best){best=d;target={axis:'col',index,edge};}}});}
      if(!target){hide();return;}this.insertTarget=target;guide.hidden=false;guide.dataset.axis=target.axis;
      button.title=target.axis==='row'?'この位置に行を追加':'この位置に列を追加';button.setAttribute('aria-label',button.title);
      Object.assign(guide.style,target.axis==='row'?{left:`${t.left-l.left}px`,top:`${target.edge-l.top}px`,width:`${t.width}px`,height:'0px'}:{left:`${target.edge-l.left}px`,top:`${t.top-l.top}px`,width:'0px',height:`${t.height}px`});
    });
    layout.addEventListener('pointerleave',hide);this.root.addEventListener('focusout',hide);
    button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const t=this.insertTarget;if(!t)return;hide();if(t.axis==='row'){this.select([t.index,0]);this.action('row-after');}else{this.select([0,Math.min(t.index,this.model.align.length-1)]);this.action(t.index===this.model.align.length?'col-end':'col-before');}});
  }
  mountTableControls(layout){
    this.controlsLayout=layout;
    const controls=this.tableControls=document.createElement('span');controls.className='frb-grid-table-controls';layout.append(controls);
    const button=this.selectAllButton=document.createElement('button');button.type='button';button.className='frb-grid-select-all';button.title='表全体を選択';button.setAttribute('aria-label',button.title);button.textContent='▦';controls.append(button);
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(this.editing||this.resizing||this.disabled)return;this.closeMenu();this.selectScope('table');});
    this.resizeHandles=[];
  }
  updateScrollViewport(){
    if(!this.scrollSurface||!this.scrollViewportHeight||!this.root.isConnected||!this.scrollLayout.offsetHeight)return false;
    const capped=this.scrollLayout.offsetHeight>this.scrollViewportHeight;
    const changed=this.scrollSurface.classList.contains('frb-grid-height-capped')!==capped;
    if(changed){this.scrollSurface.classList.toggle('frb-grid-height-capped',capped);if(!capped)this.scrollSurface.scrollTop=0;}
    return changed;
  }
  rebuildResizeHandles(){
    if(!this.tableControls)return;
    for(const h of this.resizeHandles)h.remove();this.resizeHandles=[];
    if(this.layoutControls&&!this.readOnly&&!this.disabled){
      const make=(axis,index,title)=>{const h=document.createElement('span');h.className='frb-grid-resize-handle';h.dataset.axis=axis;h.dataset.index=index;h.title=title;h.setAttribute('aria-label',title);this.tableControls.append(h);this.resizeHandles.push(h);
        h.addEventListener('pointerdown',e=>this.startResize(e,axis,index,h));
        for(const type of ['mousedown','mouseup','click','dblclick','contextmenu'])h.addEventListener(type,e=>{e.preventDefault();e.stopPropagation();});};
      this.model.align.forEach((_,i)=>make('col',i,`列 ${i+1} の幅を変更`));
      this.model.rows.forEach((_,i)=>make('row',i,`行 ${i+1} の高さを変更`));
      make('table',0,'表全体のサイズを変更');
    }
    this.positionTableControls();
  }
  positionTableControls(){
    if(!this.controlsLayout||!this.root.isConnected)return;
    const t=this.table.getBoundingClientRect(),l=this.controlsLayout.getBoundingClientRect(),left=t.left-l.left,top=t.top-l.top,rightAligned=(this.resizeDraft||this.model).layout?.align==='right';
    const place=(node,x,y,w,h)=>Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    place(this.selectAllButton,left-13,top+1,12,14);
    for(const h of this.resizeHandles){const i=Number(h.dataset.index),axis=h.dataset.axis;
      if(axis==='col'){const r=this.cells[0][i].getBoundingClientRect();place(h,(rightAligned?r.left:r.right)-l.left-4,top+12,8,Math.max(4,t.height-24));}
      else if(axis==='row'){const r=this.table.rows[i].getBoundingClientRect();place(h,left+12,r.bottom-l.top-4,Math.max(4,t.width-24),8);}
      else {h.dataset.side=rightAligned?'left':'right';place(h,left+(rightAligned?-3:t.width-11),top+t.height-11,14,14);}
    }
  }
  applyGeometry(model){
    const sizes=model.sizes,layout=model.layout||{},cols=sizes?.cols;
    const fixed=this.layoutControls&&!!cols?.length&&cols.every(x=>Number.isFinite(x)&&x>0)&&!!layout.width?.endsWith('px');
    this.table.style.width=layout.width||'';
    this.table.style.marginLeft=layout.align==='center'||layout.align==='right'?'auto':'';
    this.table.style.marginRight=layout.align==='center'?'auto':layout.align==='right'?'0':'';
    this.table.classList.toggle('frb-grid-explicit-width',!!layout.width);
    this.table.classList.toggle('frb-grid-fixed-columns',fixed);
    let group=this.table.querySelector(':scope > colgroup');
    if(fixed){if(!group){group=document.createElement('colgroup');this.table.prepend(group);}if(group.children.length!==cols.length)group.replaceChildren(...cols.map(()=>document.createElement('col')));const total=sum(cols);cols.forEach((x,i)=>group.children[i].style.width=(100*x/total)+'%');}
    else group?.remove();
    Array.from(this.table.rows).forEach((row,r)=>{row.style.height=sizes?.rows[r]?sizes.rows[r]+'px':'';this.cells[r].forEach((cell,c)=>{
      const width=sizes?.cols[c];cell.style.minWidth=fixed?'0px':width?width+'px':'';cell.style.width=!fixed&&this.layoutControls&&width?width+'px':'';cell.style.boxSizing=fixed||width?'border-box':'';
    });});
  }
  startResize(e,axis,index,handle){
    if(!this.layoutControls||this.readOnly||this.disabled||this.editing||this.resizing||e.button!==0)return;
    const stop=ev=>{ev.preventDefault();ev.stopPropagation();};stop(e);this.hideInsertGuide?.();this.closeMenu();this.drag=false;
    const model=this.getValue(),geometry={cols:this.cells[0].map(c=>c.getBoundingClientRect().width),rows:Array.from(this.table.rows,r=>r.getBoundingClientRect().height)},selection=this.getSelection(),x=e.clientX,y=e.clientY,id=e.pointerId;
    this.resizing=true;this.root.classList.add('frb-grid-resizing');this.focus(false);
    let draft=model;
    const tip=document.createElement('span');tip.className='frb-grid-resize-tip';tip.hidden=true;this.tableControls.append(tip);
    const notify=()=>{this.updateScrollViewport();this.positionTableControls();this.positionFocusSink();this.root.dispatchEvent(new Event('frb-diagram-resize',{bubbles:true}));};
    const move=ev=>{if(ev.pointerId!==id)return;stop(ev);draft=resizeModel(model,geometry,axis,index,ev.clientX-x,ev.clientY-y);this.resizeDraft=draft;this.applyGeometry(draft);notify();
      const t=this.table.getBoundingClientRect(),l=this.controlsLayout.getBoundingClientRect(),r=handle.getBoundingClientRect();tip.hidden=false;
      tip.textContent=axis==='col'?Math.round(this.cells[0][index].getBoundingClientRect().width)+' px':axis==='row'?Math.round(this.table.rows[index].getBoundingClientRect().height)+' px':Math.round(t.width)+' × '+Math.round(t.height)+' px';
      tip.style.left=Math.max(0,Math.min(r.left-l.left+10,this.controlsLayout.clientWidth-100))+'px';tip.style.top=Math.max(0,r.top-l.top-25)+'px';
    };
    const finish=(save,ev=null,quiet=false)=>{if(ev&&ev.pointerId!==id)return;if(ev)stop(ev);
      handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',cancel);handle.removeEventListener('lostpointercapture',cancel);global.removeEventListener('blur',blur);document.removeEventListener('keydown',key,true);
      this.cancelResize=null;this.resizeDraft=null;this.resizing=false;this.root.classList.remove('frb-grid-resizing');tip.remove();try{if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);}catch{}
      if(save&&!this.readOnly&&!this.disabled&&this.root.isConnected&&JSON.stringify(draft)!==JSON.stringify(model)){this.commit(draft,selection);if(this.root.isConnected)notify();}
      else if(!quiet){this.applyGeometry(model);if(this.root.isConnected)notify();}
    };
    const up=ev=>finish(true,ev),cancel=ev=>finish(false,ev),blur=()=>finish(false),key=ev=>{if(ev.key==='Escape'){stop(ev);finish(false);}};
    this.cancelResize=()=>finish(false,null,true);handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',cancel);handle.addEventListener('lostpointercapture',cancel);global.addEventListener('blur',blur);document.addEventListener('keydown',key,true);
    try{handle.setPointerCapture(id);}catch{finish(false);}
  }
  render(){this.hideInsertGuide?.();this.table.replaceChildren();const head=document.createElement('thead'),body=document.createElement('tbody');this.table.append(head,body);this.cells=[];const styles=styleMatrix(this.model);
    this.model.rows.forEach((row,r)=>{const tr=document.createElement('tr');(r?body:head).append(tr);this.cells[r]=[];row.forEach((v,c)=>{const td=document.createElement(r?'td':'th');td.setAttribute('role',r?'gridcell':'columnheader');td.dataset.row=r;td.dataset.col=c;if(!v.trim())td.classList.add('frb-grid-empty');const fmt={align:this.model.align[c],...styles.table,...styles.rows[r],...styles.cells[r][c]};td.style.textAlign=fmt.align;if(fmt.verticalAlign)td.style.verticalAlign=fmt.verticalAlign;if(fmt.bold!==undefined)td.style.fontWeight=fmt.bold?'700':'400';if(fmt.italic!==undefined)td.style.fontStyle=fmt.italic?'italic':'normal';if(fmt.strike!==undefined)td.style.textDecoration=fmt.strike?'line-through':'none';if(fmt.color)td.style.color=fmt.color;if(fmt.background)td.style.backgroundColor=fmt.background;if(this.renderValue){td.append(this.renderValue(v,{readOnly:this.previewOnly||this.readOnly||this.disabled,onChange:value=>{if(this.editing||this.readOnly||this.disabled)return;const next=this.getValue();next.rows[r][c]=value;this.commit(next,{anchor:[r,c],active:[r,c],styleScope:'cell'});}}));}else td.textContent=this.displayValue(v);td.title=v;tr.append(td);this.cells[r][c]=td;
      if(this.previewOnly)return;
      td.addEventListener('mousedown',e=>{if(e.button===2&&e.target.closest('.frb-grid')===this.root){e.preventDefault();e.stopPropagation();return;}if(this.disabled||e.button!==0||(e.target.closest('input,textarea')||this.root.contains(e.target.closest('.frb-grid-edit-host'))))return;e.preventDefault();e.stopPropagation();if(this.editing){this.finish(true,[r,c]);return;}this.closeMenu();this.select([r,c],e.shiftKey);this.focus();this.drag=true;});
      td.addEventListener('mouseover',e=>{if(this.drag&&(e.buttons&1)&&!this.editing)this.select([r,c],true);else if(!(e.buttons&1))this.drag=false;});
      td.addEventListener('mouseup',()=>{this.drag=false;});
      td.addEventListener('dblclick',e=>{if((e.target.closest('input,textarea')||this.root.contains(e.target.closest('.frb-grid-edit-host'))))return;e.preventDefault();e.stopPropagation();this.select([r,c],false);this.edit(undefined,{x:e.clientX,y:e.clientY});});
      td.addEventListener('contextmenu',e=>{if(this.root.contains(e.target.closest('.frb-grid-edit-host')))return;e.preventDefault();e.stopPropagation();if(this.disabled||this.editing)return;const [a,b,d,f]=this.range();if(r<a||r>d||c<b||c>f)this.select([r,c],false);this.focus();this.openMenu([r,c],{x:e.clientX,y:e.clientY});});
    });});this.applyGeometry(this.model);if(this.updateScrollViewport())this.root.dispatchEvent(new Event('frb-diagram-resize',{bubbles:true}));this.rebuildResizeHandles();this.paint();}
  paint(){if(this.previewOnly)return;const [r0,c0,r1,c1]=this.range();this.cells.forEach((row,r)=>row.forEach((td,c)=>{const s=r>=r0&&r<=r1&&c>=c0&&c<=c1;td.classList.toggle('frb-grid-selected',s);td.classList.toggle('frb-grid-active',r===this.active[0]&&c===this.active[1]);td.setAttribute('aria-selected',String(s));}));this.status.textContent=`${r1-r0+1} × ${c1-c0+1}`;}
  select(p,extend=false){this.active=p.slice();if(!extend)this.anchor=p.slice();this.styleScope='cell';this.normalize();this.paint();if(document.activeElement===this.inputSink)this.focusSink();else if(document.activeElement===this.root)revealInViewport(this.scrollSurface,this.cells?.[this.active[0]]?.[this.active[1]]);}
  selectScope(scope){const [r,c,R,C]=this.range();if(scope==='table'){this.anchor=[0,0];this.active=[this.model.rows.length-1,this.model.align.length-1];}else if(scope==='row'){this.anchor=[r,0];this.active=[R,this.model.align.length-1];}else if(scope==='col'){this.anchor=[0,c];this.active=[this.model.rows.length-1,C];}this.styleScope=scope==='col'?'cell':scope;this.paint();this.focus(false);}
  positionFocusSink(){
    const sink=this.inputSink,cell=this.cells?.[this.active[0]]?.[this.active[1]],scroll=this.scrollSurface;
    if(!sink||!cell||!scroll||!scroll.clientHeight||!scroll.clientWidth)return;
    const r=cell.getBoundingClientRect(),g=this.root.getBoundingClientRect(),v=scroll.getBoundingClientRect();
    const left=v.left+scroll.clientLeft,top=v.top+scroll.clientTop,right=left+scroll.clientWidth,bottom=top+scroll.clientHeight;
    const x=Math.max(left,Math.min(r.left+8,right-2)),y=Math.max(top,Math.min(r.top+5,bottom-sink.offsetHeight));
    sink.style.left=(x-g.left)+'px';sink.style.top=(y-g.top)+'px';
    sink.style.setProperty('--frb-ime-width',Math.max(2,Math.min(Math.max(24,r.width-16),right-x))+'px');
  }
  focusSink(reveal=true){const sink=this.inputSink,cell=this.cells?.[this.active[0]]?.[this.active[1]];if(!sink||!cell)return;if(reveal)revealInViewport(this.scrollSurface,cell);this.positionFocusSink();sink.focus({preventScroll:true});}
  focus(reveal=true){if(!this.disabled){this.onFocus();if(this.inputSink&&!this.editing)this.focusSink(reveal);else this.root.focus({preventScroll:true});}}
  commit(next,selection=this.getSelection(),restore=true){if(this.readOnly||this.disabled)return false;const old=JSON.stringify(this.model);this.model=clone(next);this.anchor=selection.anchor.slice();this.active=selection.active.slice();this.styleScope=selection.styleScope||'cell';this.normalize();if(old===JSON.stringify(this.model)){this.paint();if(restore)this.focus();return false;}this.render();this.onChange(this.getValue(),this.getSelection(),restore);if(restore&&this.root.isConnected)this.focus();return true;}
  edit(initial,point=null){if(this.readOnly||this.disabled||this.editing)return;revealInViewport(this.scrollSurface,this.cells?.[this.active[0]]?.[this.active[1]]);this.closeMenu();if(this.createCellEditor){this.editComponent(initial,point);return;}const [r,c]=this.active,td=this.cells[r][c];const input=document.createElement('textarea');input.rows=1;input.wrap='soft';input.spellcheck=false;input.className='frb-grid-input';input.value=initial===undefined?this.model.rows[r][c]:initial;input.setAttribute('aria-label',`行 ${r+1} 列 ${c+1} 編集`);const width=td.getBoundingClientRect().width;input.classList.add('frb-grid-input-overlay');input.style.width=Math.max(1,td.clientWidth-22)+'px';input.style.height=Math.max(1,td.clientHeight-10)+'px';const preview=document.createElement('span');preview.className='frb-grid-edit-placeholder';preview.append(...td.childNodes);td.append(preview,input);this.editing={input,r,c,original:this.model.rows[r][c],initialText:input.value,replaced:initial!==undefined};input.addEventListener('mousedown',e=>e.stopPropagation());input.addEventListener('blur',()=>{if(this.editing?.input===input)this.finish(true,null,false);});input.addEventListener('keydown',e=>{e.stopPropagation();if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();this.finish(false);}else if(e.key==='Enter'&&e.shiftKey){return;}else if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();const p=e.key==='Enter'?[r+(e.shiftKey?-1:1),c]:this.tabTarget(e.shiftKey?-1:1);this.finish(true,p);}});this.onFocus();input.focus({preventScroll:true});if(initial===undefined)input.select();else input.setSelectionRange(input.value.length,input.value.length);}
  // Host-supplied editor: one active instance, independent of its implementation.
  editComponent(initial,point){
    const [r,c]=this.active,td=this.cells[r][c],original=this.model.rows[r][c];
    const host=document.createElement('div');host.className='frb-grid-edit-host';
    host.classList.add('frb-grid-edit-overlay');const rect=td.getBoundingClientRect();host.style.width=Math.max(1,td.clientWidth)+'px';host.style.height=Math.max(1,td.clientHeight)+'px';
    const value=initial===undefined?original:initial;
    const preview=document.createElement('span');preview.className='frb-grid-edit-placeholder';preview.append(...td.childNodes);td.append(preview,host);
    const ed={r,c,original,initialText:value,replaced:initial!==undefined,host,component:null};this.editing=ed;
    const done=(save,p=null,restore=true)=>{if(this.editing===ed)this.finish(save,p,restore);};
    host.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229||ed.composing)return;
      if(e.target.closest('.frb-grid-edit-host')!==host||host.contains(e.target.closest('.frb-grid')))return;
      if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey||e.key==='Tab'){
        e.preventDefault();e.stopPropagation();done(e.key!=='Escape',e.key==='Tab'?this.tabTarget(e.shiftKey?-1:1):e.key==='Enter'?[r+1,c]:null);
      }
    },true);
    host.addEventListener('compositionstart',e=>{if(e.target.closest('.frb-grid-edit-host')===host)ed.composing=true;},true);
    host.addEventListener('compositionend',e=>{if(e.target.closest('.frb-grid-edit-host')===host)ed.composing=false;},true);
    for(const name of ['keydown','keyup','keypress','mousedown','mouseup','dblclick','click','contextmenu','copy','cut','paste'])host.addEventListener(name,e=>e.stopPropagation());
    const checkFocus=()=>queueMicrotask(()=>queueMicrotask(()=>{if(this.editing===ed&&!host.contains(document.activeElement)&&!ed.component?.ownsFocus?.(document.activeElement))done(true,null,false);}));
    host.addEventListener('focusout',checkFocus);ed.focusListener=checkFocus;document.addEventListener('focusin',checkFocus);
    try{
      ed.component=this.createCellEditor(host,{value,initial,point,label:`行 ${r+1} 列 ${c+1} 編集`});
      this.onFocus();ed.component.focus();
    }catch(error){this.editing=null;document.removeEventListener('focusin',ed.focusListener);ed.component?.destroy();this.render();throw error;}
  }
  cancelEdit(){if(this.editing)this.finish(false,null,false);}
  showSource(p){if(this.editing){this.finish(true);if(!this.root.isConnected)return;}this.onSource(p);}
  dispose(){this.cancelResize?.();this.geometryObserver?.disconnect();const ed=this.editing;this.editing=null;if(ed?.focusListener)document.removeEventListener('focusin',ed.focusListener);ed?.component?.destroy();this.closeMenu();}
  finish(save,p=null,restore=true){const ed=this.editing;if(!ed)return;this.editing=null;
    if(ed.focusListener)document.removeEventListener('focusin',ed.focusListener);
    if(save)ed.component?.commitPendingEdits?.();
    const val=ed.component?ed.component.getValue():!ed.replaced&&ed.input.value===ed.initialText?ed.original:ed.input.value;
    ed.component?.destroy();const next=this.getValue();if(save)next.rows[ed.r][ed.c]=val;this.active=(p||[ed.r,ed.c]).slice();this.anchor=this.active.slice();this.normalize();this.render();if(!this.commit(next,this.getSelection(),restore)&&restore)this.focus();}
  tabTarget(step){const n=this.model.align.length,i=clamp(this.active[0]*n+this.active[1]+step,this.model.rows.length*n);return [Math.floor(i/n),i%n];}
  key(e){if(this.disabled||this.editing||this.resizing||e.isComposing||e.keyCode===229||e.target!==this.root&&e.target!==this.inputSink)return;const k=e.key,mod=e.ctrlKey||e.metaKey;let done=true;const [r,c]=this.active;
    if(mod&&['c','v','x'].includes(k.toLowerCase()))return;
    if(mod&&['z','y'].includes(k.toLowerCase())){if(!this.readOnly)this.onUndo(k.toLowerCase()==='y'||e.shiftKey,this.getSelection());}
    else if(mod&&k.toLowerCase()==='a')this.selectScope('table');else if(k===' '&&e.shiftKey)this.selectScope('row');else if(k===' '&&mod)this.selectScope('col');else if(k==='ContextMenu'||(k==='F10'&&e.shiftKey))this.openMenu(this.active);
    else if(k==='ArrowUp')this.select([r-1,c],e.shiftKey);else if(k==='ArrowDown')this.select([r+1,c],e.shiftKey);else if(k==='ArrowLeft')this.select([r,c-1],e.shiftKey);else if(k==='ArrowRight')this.select([r,c+1],e.shiftKey);
    else if(k==='Tab')this.select(this.tabTarget(e.shiftKey?-1:1));else if(k==='F2'||k==='Enter')this.edit();else if(k==='Delete'||k==='Backspace')this.action('clear');else if(k==='Escape'){if(this.menu)this.closeMenu();else this.onExit();}else if(!mod&&!e.altKey&&k.length===1){if(e.target===this.inputSink)return;this.edit(k);}else done=false;
    if(done){e.preventDefault();e.stopPropagation();}}
  copyText(){const [r,c,R,C]=this.range();return this.model.rows.slice(r,R+1).map(row=>row.slice(c,C+1).map(v=>/[\t\r\n"]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v).join('\t')).join('\r\n');}
  clip(e,cut){if(this.editing||this.disabled||!e.clipboardData)return;e.preventDefault();e.stopPropagation();e.clipboardData.setData('text/plain',this.copyText());if(cut&&!this.readOnly)this.action('clear');}
  paste(text){if(this.readOnly||this.disabled)return;const rows=parseTSV(String(text));const [r,c]=this.range();const next=this.getValue(),width=Math.max(...rows.map(x=>x.length));if(rows.length===1&&width===1){const [a,b,R,C]=this.range();for(let i=a;i<=R;i++)for(let j=b;j<=C;j++)next.rows[i][j]=rows[0][0];}else{while(next.align.length<c+width){next.align.push('left');next.rows.forEach(x=>x.push(''));}while(next.rows.length<r+rows.length)next.rows.push(Array(next.align.length).fill(''));rows.forEach((row,i)=>row.forEach((v,j)=>next.rows[r+i][c+j]=v));this.anchor=[r,c];this.active=[r+rows.length-1,c+width-1];}this.commit(next);}
  action(action){if(this.readOnly||this.disabled)return;if(this.editing){this.finish(true);if(!this.root.isConnected)return;}this.closeMenu();const next=this.getValue(),[r,c,R,C]=this.range(),w=next.align.length;const st=styleMatrix(next);next.styles=st;let p=this.active.slice();const size=next.sizes;const measured=()=>({rows:Array.from(this.table.rows,r=>Math.ceil(r.getBoundingClientRect().height)),cols:this.cells[0].map(c=>Math.ceil(c.getBoundingClientRect().width))});
    switch(action){case 'clear':for(let i=r;i<=R;i++)for(let j=c;j<=C;j++)next.rows[i][j]='';break;
      case 'row-before':case 'row-after':case 'row-end':{const i=action==='row-end'?next.rows.length:action==='row-before'?Math.max(1,r):R+1;const z=next.sizes??(this.layoutControls?null:(next.sizes=measured()));if(z)z.rows.splice(i,0,this.layoutControls?null:Math.ceil(this.table.rows[Math.max(0,i-1)].getBoundingClientRect().height));next.rows.splice(i,0,Array(w).fill(''));st.rows.splice(i,0,{});st.cells.splice(i,0,Array.from({length:w},()=>({})));p=[i,c];break;}
      case 'row-duplicate':{const i=Math.max(1,r);if(i>R)return;const rows=next.rows.slice(i,R+1).map(row=>row.slice());const rs=st.rows.slice(i,R+1).map(styleObject);const cs=st.cells.slice(i,R+1).map(row=>row.map(styleObject));next.rows.splice(R+1,0,...rows);if(size)size.rows.splice(R+1,0,...size.rows.slice(i,R+1));st.rows.splice(R+1,0,...rs);st.cells.splice(R+1,0,...cs);p=[R+1,c];break;}
      case 'row-delete':{const i=Math.max(1,r);if(i<=R){next.rows.splice(i,R-i+1);if(size)size.rows.splice(i,R-i+1);st.rows.splice(i,R-i+1);st.cells.splice(i,R-i+1);}p=[i,c];break;}
      case 'col-before':case 'col-after':case 'col-end':{const i=action==='col-end'?w:action==='col-before'?c:C+1;const z=next.sizes??(this.layoutControls?null:(next.sizes=measured()));if(z)z.cols.splice(i,0,this.layoutControls?null:Math.ceil(this.cells[0][Math.max(0,i-1)].getBoundingClientRect().width));next.align.splice(i,0,'left');next.rows.forEach(row=>row.splice(i,0,''));st.cells.forEach(row=>row.splice(i,0,{}));p=[r,i];break;}
      case 'col-duplicate':{const n=C-c+1;next.align.splice(C+1,0,...next.align.slice(c,C+1));if(size)size.cols.splice(C+1,0,...size.cols.slice(c,C+1));next.rows.forEach(row=>row.splice(C+1,0,...row.slice(c,C+1)));st.cells.forEach(row=>row.splice(C+1,0,...row.slice(c,C+1).map(styleObject)));p=[r,C+1];break;}
      case 'col-delete':{if(C-c+1>=w){this.status.textContent='最低1列必要';this.root.title=this.status.textContent;return;}next.align.splice(c,C-c+1);if(size)size.cols.splice(c,C-c+1);next.rows.forEach(row=>row.splice(c,C-c+1));st.cells.forEach(row=>row.splice(c,C-c+1));p=[r,c];break;}
      case 'row-up':case 'row-down':{const i=this.active[0],j=i+(action==='row-up'?-1:1);if(i<1||j<1||j>=next.rows.length)return;[next.rows[i],next.rows[j]]=[next.rows[j],next.rows[i]];if(size)[size.rows[i],size.rows[j]]=[size.rows[j],size.rows[i]];[st.rows[i],st.rows[j]]=[st.rows[j],st.rows[i]];[st.cells[i],st.cells[j]]=[st.cells[j],st.cells[i]];p=[j,c];break;}
      case 'col-left':case 'col-right':{const i=this.active[1],j=i+(action==='col-left'?-1:1);if(j<0||j>=w)return;[next.align[i],next.align[j]]=[next.align[j],next.align[i]];if(size)[size.cols[i],size.cols[j]]=[size.cols[j],size.cols[i]];next.rows.forEach(row=>{[row[i],row[j]]=[row[j],row[i]];});st.cells.forEach(row=>{[row[i],row[j]]=[row[j],row[i]];});p=[r,j];break;}
      case 'sort-asc':case 'sort-desc':{const col=this.active[1],collator=new Intl.Collator('ja',{numeric:true,sensitivity:'base'});const order=next.rows.slice(1).map((row,i)=>({i:i+1,key:this.displayValue(row[col])}));order.sort((a,b)=>{if(!a.key.trim()||!b.key.trim())return Number(!a.key.trim())-Number(!b.key.trim());return (action==='sort-asc'?1:-1)*collator.compare(a.key,b.key)||a.i-b.i;});next.rows=[next.rows[0],...order.map(x=>next.rows[x.i])];if(size)size.rows=[size.rows[0],...order.map(x=>size.rows[x.i])];st.rows=[st.rows[0],...order.map(x=>st.rows[x.i])];st.cells=[st.cells[0],...order.map(x=>st.cells[x.i])];p=[Math.max(1,Math.min(r,next.rows.length-1)),col];break;}
      case 'left':case 'center':case 'right':this.applyStyle('cell','align',action);return;default:return;}
    this.commit(next, ['clear','left','center','right'].includes(action)?this.getSelection():{anchor:p,active:p,styleScope:'cell'});}
  applyStyle(scope,key,value){if(this.readOnly||this.disabled)return;const next=this.getValue(),st=styleMatrix(next),[r,c,R,C]=this.range();next.styles=st;
    const targets=scope==='table'?[st.table]:scope==='row'?st.rows.slice(r,R+1):st.cells.slice(r,R+1).flatMap(row=>row.slice(c,C+1));
    for(const t of targets){if(key==='reset'){for(const k of styleKeys)delete t[k];}else if(value===null)delete t[key];else Object.assign(t,styleObject({[key]:value}));}
    this.styleScope=scope;this.closeMenu();this.commit(next,this.getSelection());}
  effectiveStyle(){const [r,c]=this.active,st=styleMatrix(this.model);return {align:this.model.align[c],bold:r===0,...st.table,...st.rows[r],...st.cells[r][c]};}
  toolbarCommands(){const fmt=this.effectiveStyle(),scope=this.styleScope,apply=(k,v)=>this.applyStyle(scope,k,v),toggle=(k)=>()=>apply(k,!fmt[k]);const color=(k,label,icon,text,fallback)=>({id:k,label,icon,text,color:fmt[k]||fallback,extra:popup=>global.FRBColorPalette.create({label,value:fmt[k],onPick:v=>popup.invoke(()=>apply(k,v))})});return [
    {id:'bold',label:'太字',text:'B',pressed:!!fmt.bold,run:toggle('bold')},{id:'italic',label:'斜体',text:'I',className:'italic',pressed:!!fmt.italic,run:toggle('italic')},{id:'strike',label:'取り消し線',text:'S',className:'strike',pressed:!!fmt.strike,run:toggle('strike')},{separator:true},
    color('color','文字色',null,'A','#d64545'),color('background','背景色','fill',null,'#ffe39a'),{separator:true},...['left','center','right'].map((v,i)=>({id:'align-'+v,label:['左揃え','中央揃え','右揃え'][i],icon:'align'+v,pressed:fmt.align===v,run:()=>apply('align',v)})),{separator:true},{id:'style-reset',label:'書式をクリア',icon:'clear',run:()=>apply('reset',null)}];}
  openLayoutSettings(){
    if(!this.layoutControls||this.readOnly||this.disabled||this.editing)return;
    this.closeMenu();const L=global.FRBDocumentLayout,[r,c,R,C]=this.range(),[ar,ac]=this.active,model=this.getValue(),selection=this.getSelection(),layout=model.layout||{};
    const fmt=this.effectiveStyle(),size=model.sizes;
    const dialog=L.dialog('表のサイズ・配置',[
      {key:'width',label:'表の幅（px または %）',value:layout.width,validate:L.width,placeholder:'自動（例: 600px / 80%）'},
      {key:'align',label:'表全体の配置',value:layout.align,options:L.alignmentOptions},
      {key:'column',label:'選択列の幅（px）',type:'number',value:size?.cols[ac]},
      {key:'row',label:'選択行の最小高さ（px）',type:'number',value:size?.rows[ar]},
      {key:'vertical',label:'選択セルの上下位置',value:fmt.verticalAlign,options:L.verticalOptions}
    ],values=>{
      if(!this.root?.isConnected||this.readOnly||this.disabled||this.editing||JSON.stringify(this.getValue())!==JSON.stringify(model))return;
      const next=this.getValue();next.layout={};if(values.width)next.layout.width=values.width;if(values.align)next.layout.align=values.align;
      const z=next.sizes||{rows:next.rows.map(()=>null),cols:next.align.map(()=>null)};
      const columnChanged=values.column!==String(size?.cols[ac]??'');
      if(columnChanged)for(let i=c;i<=C;i++)z.cols[i]=values.column?Number(values.column):null;
      if(z.cols.every(x=>Number.isFinite(x)&&x>0)&&next.layout.width?.endsWith('px')){
        if(columnChanged&&values.width===(layout.width||'')&&sum(z.cols)<MAX_TABLE)next.layout.width=(sum(z.cols)+1)+'px';
        else if(values.width!==(layout.width||'')&&parseInt(values.width)>z.cols.length*MIN_COL){z.cols=proportional(z.cols,parseInt(values.width)-1,MIN_COL);}
      }
      if(values.row!==String(size?.rows[ar]??''))for(let i=r;i<=R;i++)z.rows[i]=values.row?Number(values.row):null;
      if([...z.rows,...z.cols].some(x=>x!==null))next.sizes=z;else delete next.sizes;
      if(values.vertical!==(fmt.verticalAlign||'')){const st=styleMatrix(next);next.styles=st;for(let i=r;i<=R;i++)for(let j=c;j<=C;j++){if(values.vertical)st.cells[i][j].verticalAlign=values.vertical;else delete st.cells[i][j].verticalAlign;}}
      this.commit(next,selection);
    });return dialog;
  }
  menuItems(p){const ro=this.readOnly,[r,c,R,C]=this.range(),[ar,ac]=this.active,rows=this.model.rows.length,w=this.model.align.length;const item=(id,label,icon,run,opts={})=>({id,label,icon,run,...opts});const op=(id,label,icon,opts={})=>item(id,label,icon,()=>this.action(id),{...opts,disabled:ro||!!opts.disabled});const group=(id,label,icon,children)=>({id,label,icon,children,disabled:children.filter(x=>!x.separator).every(x=>x.disabled)});const sep={separator:true};return [
    item('cut','切り取り','cut',()=>{this.focus();document.execCommand('cut');},{shortcut:'Ctrl+X',disabled:ro}),item('copy','コピー','copy',()=>{this.focus();document.execCommand('copy');},{shortcut:'Ctrl+C'}),item('paste','貼り付け','paste',()=>{this.focus();if(navigator.clipboard?.readText){navigator.clipboard.readText().then(text=>{if(this.root.isConnected)this.paste(text);}).catch(()=>{this.status.textContent='Ctrl+V で貼り付け';});}else this.status.textContent='Ctrl+V で貼り付け';},{shortcut:'Ctrl+V',disabled:ro}),sep,
    ...(this.cellInsertions.length?[group('cell','セル','select',[...this.cellInsertions.filter(x=>x.id==='table').map(x=>item('cell-table',x.label,'row',()=>this.insertCell(x.value),{disabled:ro})),... (this.cellInsertions.some(x=>x.id!=='table')?[group('cell-component','コンポーネントの追加','select',this.cellInsertions.filter(x=>x.id!=='table').map(x=>item('cell-'+x.id,x.label,'select',()=>this.insertCell(x.value),{disabled:ro})))]:[])])]:[]),
    ...(this.layoutControls&&!ro?[item('table-layout','表のサイズ・配置','format',()=>this.openLayoutSettings()),sep]:[]),
    ...(this.documentCommands&&!ro?[...this.documentCommands(),sep]:[]),
    group('row','行','row',[op('row-before','上に行を追加','up'),op('row-after','下に行を追加','down'),op('row-duplicate','行を複製','copy',{disabled:R===0}),sep,op('row-up','行を上へ','up',{disabled:ar<=1}),op('row-down','行を下へ','down',{disabled:ar===0||ar>=rows-1}),sep,op('row-delete','行を削除','trash',{danger:true,disabled:R===0})]),
    group('col','列','col',[op('col-before','左に列を追加','left'),op('col-after','右に列を追加','right'),op('col-duplicate','列を複製','copy'),sep,op('col-left','列を左へ','left',{disabled:ac===0}),op('col-right','列を右へ','right',{disabled:ac===w-1}),sep,op('col-delete','列を削除','trash',{danger:true,disabled:C-c+1>=w})]),
    group('sort','並べ替え','sort',[op('sort-asc','昇順','down',{disabled:rows<=2}),op('sort-desc','降順','up',{disabled:rows<=2})]),
    group('selection','選択','select',[item('select-row','行を選択','row',()=>this.selectScope('row'),{shortcut:'Shift+Space'}),item('select-col','列を選択','col',()=>this.selectScope('col'),{shortcut:'Ctrl+Space'}),item('select-table','表を選択','select',()=>this.selectScope('table'),{shortcut:'Ctrl+A'})]),sep,
    op('clear','内容をクリア','clear',{shortcut:'Del'}),item('source','Markdown原文','code',()=>this.showSource(p))];}
  insertCell(value){if(this.readOnly||this.disabled)return;this.closeMenu();const next=this.getValue(),[r,c]=this.active;next.rows[r][c]+=(next.rows[r][c]?'\n\n':'')+value+'\n';this.commit(next);}
  openStyles(p){if(!this.readOnly)this.openMenu(p,null,true);}
  openMenu(p,point=null,styleOnly=false){if(this.disabled)return;if(this.editing){this.finish(true);if(!this.root.isConnected)return;}this.closeMenu();this.onFocus();this._menuFocus=true;try{this.root.focus({preventScroll:true});}finally{this._menuFocus=false;}const rect=this.cells[p[0]][p[1]].getBoundingClientRect();const popup=new global.FRBContextMenu({owner:this.root,onClose:()=>{if(this.popup===popup){this.popup=null;this.menu=null;}}});this.popup=popup;this.menu=popup.layer;popup.open({items:styleOnly?[]:this.menuItems(p),toolbar:this.readOnly?null:pop=>global.FRBFormatToolbar.create(this.toolbarCommands(),pop),anchor:point||{x:rect.left,y:rect.bottom}});}
  closeMenu(){this.popup?.close();this.popup=null;this.menu=null;}

}
global.FRBTableEditor=TableEditor;
})(window);
