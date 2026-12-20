(function(g){'use strict';
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function button(text,label,fn){const b=make('button','',text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onmousedown=e=>{e.preventDefault();e.stopPropagation();};b.onclick=e=>{e.stopPropagation();fn(e);};return b;}
// Monochrome, type-specific glyphs; no external font or icon dependency.
const glyphs={text:'<path d="M4 5h12M4 10h9M4 15h12"/>',number:'<path d="M7 3 5 17M14 3l-2 14M3 8h14M2 13h14"/>',list:'<path d="M8 4H4v4l8 8 5-5-8-8z"/><circle cx="7" cy="7" r="1"/>',date:'<rect x="3" y="5" width="14" height="12" rx="2"/><path d="M3 9h14M7 3v4M13 3v4"/>',boolean:'<rect x="3" y="3" width="14" height="14" rx="2"/><path d="m6 10 3 3 5-6"/>',raw:'<path d="m7 5-5 5 5 5m6-10 5 5-5 5"/>',file:'<path d="M2 6h6l2 2h8v9H2z"/>'};
function glyph(type){const node=document.createElementNS('http://www.w3.org/2000/svg','svg');node.setAttribute('viewBox','0 0 20 20');node.setAttribute('class','frb-doc-property-icon');node.setAttribute('fill','none');node.setAttribute('stroke','currentColor');node.setAttribute('stroke-width','1.5');node.setAttribute('stroke-linecap','round');node.setAttribute('stroke-linejoin','round');node.setAttribute('aria-hidden','true');node.innerHTML=glyphs[type]||glyphs.raw;return node;}
// Shared Property Grid. The caller owns data, validation policy and persistence.
// Row definitions describe value editors; prepareChange returns a deferred commit
// so a host can keep its own undo/transaction lifecycle.
const initial=d=>d.defaultValue??(d.type==='boolean'?false:d.type==='number'?0:d.type==='list'?[]:'');
function inputFor(d,p,draft=false){
 const select=d.editor==='select'||Array.isArray(d.options);
 const input=make(select?'select':'input','frb-doc-property-input');
 input.setAttribute('aria-label',draft?(d.label||d.key):'プロパティ値');
 if(select){
  const pairs=d.options||[...new Set([...(d.choices||[]),p.value??initial(d)])].map(v=>[v,v]);
  for(const [value,label] of pairs){const o=make('option','',String(label));o.value=String(value);input.append(o);}
 }else if(d.type==='boolean'&&draft){input.type='checkbox';input.checked=!!p.value;return input;}
 else if(d.type==='date'){input.type='date';input.classList.add('frb-doc-date-input');}
 else if(d.inputType){input.type=d.inputType;if(d.inputType==='number'){if(d.min!=null)input.min=String(d.min);if(d.max!=null)input.max=String(d.max);if(d.step!=null)input.step=String(d.step);}}
 else if(d.type==='number')input.inputMode='decimal';
 input.value=d.editor==='tags'&&!draft?'':d.type==='list'?JSON.stringify(p.value??initial(d)):String(p.value??initial(d));
 if(d.placeholder!==undefined)input.placeholder=d.placeholder;
 if(d.editor==='tags'&&!draft)input.placeholder='タグを入力して Enter';
 if(d.required)input.required=true;
 return input;
}
function valueFor(d,p,input,draft=false){
 let value=input.value;
 if(draft&&d.valueType==='string')value=value.trim();
 else if(d.type==='date'&&!input.validity.valid)throw Error('有効な日付を指定してください。');
 else if(d.type==='boolean')value=draft?input.checked:value==='true';
 else if(d.type==='number'){if(!value.trim()||!Number.isFinite(Number(value)))throw Error('有効な数値を入力してください。');value=Number(value);}
 else if(d.editor==='tags'&&!draft){const tags=p.value??[],tag=value.trim();value=tag&&!tags.includes(tag)?[...tags,tag]:tags;}
 else if(d.type==='list'){value=JSON.parse(value);if(!Array.isArray(value)||!value.every(x=>typeof x==='string'))throw Error('文字列のリストを指定してください。');}
 if(d.required&&(value===''||value==null))throw Error('必須項目です。');
 if(d.validate&&value!==''&&!d.validate(value))throw Error('入力値を確認してください。');
 return value;
}
function render(model,opts={}){
 let activeCombo=null,copyMenu=null,addPopup=null;
 const el=make('span','frb-property-grid frb-doc-properties'),body=make('span','frb-doc-properties-body');
 const draft=opts.mode==='draft',draftInputs=new Map();
 const rows=model.rows||[],available=model.available||[],writable=!opts.readOnly&&(draft||!!opts.start);
 if(draft)el.classList.add('frb-property-grid-draft');
 const head=button('', 'プロパティの折り畳み',()=>{if(el.querySelector('.frb-doc-property-edit'))return;body.hidden=!body.hidden;syncFold();opts.onFold?.(body.hidden);opts.onResize?.(el);});
 head.className='frb-doc-properties-head';body.hidden=!!opts.collapsed;
 function syncFold(){head.textContent=(body.hidden?'▸':'▾')+' '+(opts.caption||'プロパティ');head.setAttribute('aria-expanded',String(!body.hidden));}
 syncFold();if(opts.showHeader!==false)el.append(head);el.append(body);
 el.disposePropertyCombo=()=>{activeCombo?.destroy();activeCombo=null;copyMenu?.close();copyMenu=null;addPopup?.destroy();addPopup=null;};
 el.destroy=el.disposePropertyCombo;
 el.propertyComboOpen=()=>!!(activeCombo?.isOpen()||addPopup?.isOpen||copyMenu);
 function selectionIn(v){const sel=g.getSelection?.();return sel&&!sel.isCollapsed&&v.contains(sel.anchorNode)&&v.contains(sel.focusNode)?sel.toString():'';}
 function copyValue(v,p,e){const chip=e.target.closest('.frb-doc-tag');return selectionIn(v)||(chip?chip.dataset.copyValue:Array.isArray(p.value)?JSON.stringify(p.value):p.editable?String(p.value??''):p.raw||'');}
 const prepare=(p,d,value,operation='set')=>opts.prepareChange?.({operation,key:d.key,row:p,definition:d,value});
 const change=(p,d,value,operation)=>prepare(p,d,value,operation)?.();
 function begin(row,p,d,openCalendar=false){if(!writable||!d||!p.canEdit)return;
  if(d.editor==='combo'){
   activeCombo?.destroy();const anchor=row.querySelector('.frb-doc-property-value');
   const values=d.type==='list'?p.value??[]:null;
   const choices=d.choices||[];
   const done=()=>{activeCombo?.destroy();activeCombo=null;};
   activeCombo=g.FRBChoiceCombo.setupChoices({input:anchor,section:row,getChoices:()=> choices.filter(x=>!values||!values.includes(x)),allowCustom:!!d.allowCustom,onCancel:done,onChoose:value=>{done();change(p,d,values?[...values,value]:value);}});
   activeCombo.showChoices();return;
  }
  const v=row.querySelector('.frb-doc-property-value'),old=[...v.childNodes],height=v.getBoundingClientRect().height;
  const input=inputFor(d,p);
  if(d.editor==='tags'){
   const plus=v.querySelector('.frb-doc-tag-add'),vr=v.getBoundingClientRect(),pr=plus?.getBoundingClientRect();
   const left=pr?pr.left-vr.left:0,top=pr?pr.top-vr.top:0;
   if(plus)plus.style.visibility='hidden';
   input.classList.add('frb-doc-tag-input');
   if(vr.width-left>=120){input.style.left=left+'px';input.style.top=top+'px';input.style.width=(vr.width-left)+'px';}
   else{input.style.left='0px';input.style.top=height+'px';input.style.width='100%';}
   v.append(input);
  }else v.replaceChildren(input);row.classList.add('frb-doc-property-edit');v.style.height=height+'px';
  let session;const browse=row.querySelector('.frb-doc-property-browse');const previous=browse?.onclick;
  if(browse)browse.onclick=e=>{e.stopPropagation();opts.pick(browse,path=>{if(!row.isConnected)return;input.value=path;try{session.finish(true);}catch{input.focus({preventScroll:true});}});};
  const restore=()=>{v.style.height='';for(const n of old)if(n.classList?.contains('frb-doc-tag-add'))n.style.visibility='';v.replaceChildren(...old);row.classList.remove('frb-doc-property-edit');if(browse)browse.onclick=previous;};
  session=opts.start(row,()=>{try{return prepare(p,d,valueFor(d,p,input));}catch(e){input.setAttribute('aria-invalid','true');input.title=e.message;throw e;}},restore,()=>input.focus({preventScroll:true}));
  if(openCalendar&&d.type==='date'){try{input.showPicker?.();}catch{/* Native indicator remains available. */}}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();try{session.finish(true);}catch{}}};
 }
 for(const p of rows){const d=p.definition,row=make('span','frb-doc-property');row.dataset.propertyKey=p.key;
  const k=make('span','frb-doc-property-key'),v=make('span','frb-doc-property-value');
  k.append(glyph(d?.editor==='file-select'?'file':p.type==='raw'?'raw':d?.type||p.type),make('span','frb-doc-property-key-label',d?.label||p.key));
  const canEdit=writable&&d&&p.canEdit;
  v.textContent=p.editable?(Array.isArray(p.value)?JSON.stringify(p.value):String(p.value??'')):p.raw||'（原文で編集）';
  if(draft&&d&&p.canEdit){
   const input=inputFor(d,p,true);input.disabled=!canEdit;input.addEventListener('input',()=>input.setCustomValidity(''));v.replaceChildren(input);
   if(canEdit)draftInputs.set(p.key,{input,d,p});row.append(k,v);
   const actions=make('span','frb-doc-property-row-actions');row.append(actions);
   if(canEdit&&p.removable)actions.append(button('×',p.key+' を削除',()=>change(p,d,p.value,'remove')));
   body.append(row);continue;
  }
  if(p.editable&&p.type==='boolean'){
   const check=make('input','frb-doc-boolean');check.type='checkbox';check.checked=p.value;check.disabled=!canEdit;check.setAttribute('aria-label',p.key);check.title=p.key;v.replaceChildren(check);
   check.addEventListener('mousedown',e=>e.stopPropagation());check.addEventListener('click',e=>e.stopPropagation());check.addEventListener('keydown',e=>e.stopPropagation());check.addEventListener('change',e=>{e.stopPropagation();if(canEdit)change(p,d,check.checked);});
  }else if(p.editable&&(p.type==='date'||d?.type==='date'&&p.canEdit)){
   const calendar=button('',p.key+' のカレンダー',()=>begin(row,p,d,true));calendar.className='frb-doc-date-button';calendar.append(glyph('date'));calendar.disabled=!canEdit;v.classList.add('frb-doc-date-value');v.replaceChildren(calendar,make('span','frb-doc-date-text',String(p.value??'')));
  }
  if((d?.editor==='tags'||d?.editor==='combo')&&p.editable&&Array.isArray(p.value)){v.classList.add('frb-doc-tags');v.replaceChildren();p.value.forEach((tag,i)=>{const chip=make('span','frb-doc-tag',tag);chip.dataset.copyValue=tag;if(canEdit){const remove=button('×',tag+' を削除',()=>change(p,d,p.value.filter((_,j)=>i!==j)));chip.append(remove);}v.append(chip);});if(canEdit)v.append(make('span','frb-doc-tag-add','＋'));}row.append(k,v);
  const actions=make('span','frb-doc-property-row-actions');row.append(actions);
  // Native DOM selection for displayed values; click still enters the same editor.
  // Menu copies the underlying value, not the expanded variable or chip delete glyph.
  v.addEventListener('contextmenu',e=>{if(e.target.closest('input,textarea,select')||!g.FRBContextMenu||!g.FRBPopupUI?.copyText)return;
   e.preventDefault();e.stopPropagation();const value=copyValue(v,p,e);copyMenu?.close();
   const menu=new g.FRBContextMenu({owner:el,onClose:()=>{if(copyMenu===menu)copyMenu=null;}});copyMenu=menu;
   menu.open({anchor:{x:e.clientX,y:e.clientY},items:[{id:'copy',label:'コピー',icon:'copy',run:()=>g.FRBPopupUI.copyText(value)}]});
  });
  v.addEventListener('mousedown',e=>{if(!row.classList.contains('frb-doc-property-edit'))e.stopPropagation();});
  v.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&!row.classList.contains('frb-doc-property-edit')&&selectionIn(v)){e.preventDefault();e.stopPropagation();g.FRBPopupUI.copyText(selectionIn(v));}});

  if(canEdit){if(d.type!=='boolean'){v.tabIndex=0;v.title='クリックで編集';v.onclick=e=>{e.stopPropagation();if(!row.classList.contains('frb-doc-property-edit')&&!selectionIn(v))begin(row,p,d);};v.onkeydown=e=>{if(e.target===v&&e.key==='Enter'){e.preventDefault();e.stopPropagation();begin(row,p,d);}};}
   if(d.editor==='file-select'&&opts.pick){const browse=button('📂',d.browseLabel||'ファイルを選択',()=>{if(!row.classList.contains('frb-doc-property-edit'))begin(row,p,d);if(row.classList.contains('frb-doc-property-edit'))browse.onclick?.(new Event('click'));});browse.className='frb-doc-property-browse';actions.append(browse);}
   if(p.removable)actions.append(button('×',p.key+' を削除',()=>change(p,d,p.value,'remove')));
  }else row.title=p.readOnlyReason||'読取専用';body.append(row);
 }
 if(writable&&model.canAdd){
  const row=make('span','frb-doc-property frb-doc-property-add');
  const add=button('＋ プロパティを追加','プロパティを追加',()=>{
   addPopup?.destroy();
   const popup=g.FRBKeyboarderExWeb.createPopup(add,{width:230,mount:add.closest('dialog[open]'),onClose:()=>{if(addPopup===popup)addPopup=null;}});
   addPopup=popup;const list=make('div','frb-kex-list');popup.panel.append(list);
   for(const d of available){const b=button(d.label||d.key,d.label||d.key,()=>{popup.close(false);change(null,d,initial(d),'add');});b.dataset.kexItem='1';list.append(b);}
   g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:()=>popup.close()});if(popup.show())popup.focus(list.firstElementChild);
  });
  if(!available.length){add.disabled=true;add.title='追加可能なプロパティはありません';}row.append(add);body.append(row);
 }
 el.readDraft=()=>{
  const values=rows.map(p=>[p.key,p.value]);const result=new Map(values);
  for(const [key,{input,d,p}] of draftInputs){
   try{input.setCustomValidity('');const value=valueFor(d,p,input,true);if(!input.checkValidity())throw Error(input.validationMessage||'入力値を確認してください。');result.set(key,value);}
   catch(e){input.setCustomValidity(e.message);input.reportValidity();return null;}
  }
  return Object.fromEntries(result);
 };
 return el;
}
// Dialog shell and the embedded grid share the same row/editor/CSS implementation.
// A draft is isolated; only Apply publishes it. Add/remove are explicit capabilities.
function dialog(title,fields,apply,{canAdd=false,available=[],className='',readOnly=false}={}){
 const d=make('dialog','frb-property-grid-dialog'+(className?' '+className:''));d.setAttribute('aria-label',title);
 const form=make('form','');form.method='dialog';const heading=make('strong','',title),mount=make('div','frb-property-grid-mount');
 const actions=make('div','frb-property-grid-actions'),cancel=make('button','','キャンセル'),ok=make('button','','適用');
 cancel.type='button';ok.type='submit';actions.append(cancel,ok);form.append(heading,mount,actions);d.append(form);
 let definitions=fields.slice(),grid;
 const candidates=[...available];
 let values=Object.fromEntries(definitions.map(f=>[f.key,f.value??initial(f)]));
 function draw(){
  grid?.destroy();
  const rows=definitions.map(f=>({key:f.key,type:f.type||'text',value:values[f.key],editable:true,canEdit:f.readOnly!==true,removable:f.removable===true,definition:f}));
  grid=render({rows,canAdd,available:candidates.filter(f=>!definitions.some(p=>p.key===f.key))},{mode:'draft',showHeader:false,readOnly,prepareChange:request=>{
   const draft=grid.readDraft();if(!draft)return;
   return ()=>{values=draft;if(request.operation==='add'){definitions.push(request.definition);values={...values,[request.key]:request.value};}else if(request.operation==='remove'){definitions=definitions.filter(f=>f.key!==request.key);delete values[request.key];}draw();};
  }});
  mount.replaceChildren(grid);
 }
 draw();document.body.append(d);
 cancel.onclick=()=>d.close();d.addEventListener('close',()=>{grid?.destroy();d.remove();},{once:true});
 form.onsubmit=e=>{e.preventDefault();const result=grid.readDraft();if(result===null)return;d.close();apply(result);};
 d.showModal();return d;
}
g.FRBPropertyGrid={render,dialog,defaultValue:initial};
})(globalThis);
