(function(g){'use strict';
// Deliberately small YAML subset. Never rewrite the rest of the header.
const keyPattern=/^[\w-]+$/;
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function scalar(s){
 if(validDate(s))return {type:'date',value:s};
 if(/^"/.test(s)){try{const v=JSON.parse(s);return typeof v==='string'?{type:'text',value:v}:null;}catch{return null;}}
 if(/^'/.test(s))return /^'(?:[^']|'')*'$/.test(s)?{type:'text',value:s.slice(1,-1).replace(/''/g,"'")}:null;
 if(/^(true|false)$/i.test(s))return {type:'boolean',value:s.toLowerCase()==='true'};
 if(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)&&Number.isFinite(Number(s))&&(!Number.isInteger(Number(s))||Number.isSafeInteger(Number(s))))return {type:'number',value:Number(s)};
 if(/^\[/.test(s)){try{const v=JSON.parse(s);if(Array.isArray(v)&&v.every(x=>typeof x==='string'))return {type:'list',value:v};}catch{} // simple unquoted flow list
  if(/^\[\s*(?:[\w\p{L}.-]+\s*(?:,\s*[\w\p{L}.-]+\s*)*)?\]$/u.test(s)){const v=s.slice(1,-1).split(',').map(x=>x.trim()).filter(Boolean);if(v.every(x=>!/^(?:true|false|null|~|[-+]?\d|\.inf|\.nan)/i.test(x)))return {type:'list',value:v};}return null;}
 if(!s||/^(?:[!&*|>{}\[\]@`%?#,]|[-?:](?:\s|$))/.test(s)||/\s#|:\s|:$/.test(s)||/^(?:null|~|yes|no|on|off|[+-]?\.inf|\.nan)$/i.test(s)||/^[+-]?(?:0[xob][0-9a-f_]+|[0-9][0-9_]*(?:\.[0-9_]*)?(?:e[+-]?[0-9]+)?|\.[0-9]+)$/i.test(s)||/^\d{4}-\d{2}-\d{2}(?:$|[Tt ])/i.test(s))return null;
 return {type:'text',value:s};
}
function parse(value){const lines=String(value).replace(/\r\n?|\n/g,'\n').split('\n');if(lines[0]!=='---')return null;const end=lines.findIndex((l,i)=>i>0&&l==='---');if(end<1)return null;const properties=[];
 for(let i=1;i<end;i++){const m=/^([\w-]+):[ \t]*(.*)$/.exec(lines[i]);if(!m)continue;const raw=m[2].trim();let parsed=scalar(raw);let continuation=false;for(let j=i+1;j<end;j++){if(!lines[j].trim()||/^\s*#/.test(lines[j]))continue;continuation=/^\s|^-\s/.test(lines[j]);break;}
 let lastLine=i;
 // A simple YAML tags block list is safe only when every continuation is a plain
 // string entry; comments, anchors, nested values and mixed syntax stay raw.
 if(['tags','topics','actions'].includes(m[1])&&!raw&&continuation){const values=[];let j=i+1;for(;j<end;j++){const match=/^[ \t]*-[ \t]+(.+)$/.exec(lines[j]);if(!match)break;const item=scalar(match[1].trim());if(item?.type!=='text')break;values.push(item.value);}if(values.length&& (j===end||/^[\w-]+:/.test(lines[j])||lines.slice(j,end).every(x=>!x.trim()||/^#/.test(x)))){parsed={type:'list',value:values};lastLine=j-1;continuation=false;}}
 properties.push({key:m[1],line:i,lastLine,raw,value:parsed?.value??null,type:parsed?.type||'raw',editable:!!parsed&&!continuation});}
 for(const p of properties)if(properties.filter(x=>x.key===p.key).length!==1)p.editable=false;
 // Adding a new entry is safe only in an ordinary top-level mapping, not after
 // an unrecognized root expression or explicit YAML document directive.
 const canAdd=lines.slice(1,end).every(l=>!l.trim()||/^\s*#|^\s+|^-\s|^[\w-]+:/.test(l)) && !lines.slice(1,end).some(l=>/^-\s/.test(l)&&!properties.length);
 return {start:0,end,properties,lines:lines.slice(0,end+1),canAdd};}
function source(raw){const p=parse(raw), vals=p?.properties.filter(x=>x.key==='datasource')||[];if(vals.length!==1||!vals[0].editable||typeof vals[0].value!=='string'||!vals[0].value.trim())throw Error('文書先頭のプロパティ datasource にDBまたはJSONパスを1つ指定してください。');const path=vals[0].value;return {type:/\.json$/i.test(path)?'json':/\.(db|sqlite|sqlite3)$/i.test(path)?'sqlite':'unknown',path};}
function serialize(type,value){if(type==='date'){if(value==='')return '""';if(!validDate(value))throw Error('有効な日付を指定してください。');return value;}if(type==='text')return JSON.stringify(String(value));if(type==='list'){if(!Array.isArray(value)||!value.every(x=>typeof x==='string'))throw Error('文字列のリストを指定してください。');return JSON.stringify(value);}if(type==='boolean')return value?'true':'false';if(type==='number'){if(String(value).trim()===''||!Number.isFinite(Number(value))||(Number.isInteger(Number(value))&&!Number.isSafeInteger(Number(value))))throw Error('有効な数値を入力してください。');return String(Number(value));}throw Error('原文で編集してください。');}
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function button(text,label,fn){const b=make('button','',text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onmousedown=e=>{e.preventDefault();e.stopPropagation();};b.onclick=e=>{e.stopPropagation();fn(e);};return b;}
// Monochrome, type-specific glyphs; no external font or icon dependency.
const glyphs={text:'<path d="M4 5h12M4 10h9M4 15h12"/>',number:'<path d="M7 3 5 17M14 3l-2 14M3 8h14M2 13h14"/>',list:'<path d="M8 4H4v4l8 8 5-5-8-8z"/><circle cx="7" cy="7" r="1"/>',date:'<rect x="3" y="5" width="14" height="12" rx="2"/><path d="M3 9h14M7 3v4M13 3v4"/>',boolean:'<rect x="3" y="3" width="14" height="14" rx="2"/><path d="m6 10 3 3 5-6"/>',raw:'<path d="m7 5-5 5 5 5m6-10 5 5-5 5"/>',file:'<path d="M2 6h6l2 2h8v9H2z"/>'};
function glyph(type){const node=document.createElementNS('http://www.w3.org/2000/svg','svg');node.setAttribute('viewBox','0 0 20 20');node.setAttribute('class','frb-doc-property-icon');node.setAttribute('fill','none');node.setAttribute('stroke','currentColor');node.setAttribute('stroke-width','1.5');node.setAttribute('stroke-linecap','round');node.setAttribute('stroke-linejoin','round');node.setAttribute('aria-hidden','true');node.innerHTML=glyphs[type]||glyphs.raw;return node;}
// The host owns the supported property catalog. Unknown YAML remains untouched.
function render(block,onEdit,opts={}){
 let activeCombo=null,copyMenu=null;const el=make('span','frb-doc-properties'),body=make('span','frb-doc-properties-body');
 const head=button('', 'プロパティの折り畳み',()=>{if(el.querySelector('.frb-doc-property-edit'))return;body.hidden=!body.hidden;syncFold();opts.onFold?.(body.hidden);el.dispatchEvent(new Event('frb-diagram-resize'));});head.className='frb-doc-properties-head';body.hidden=!!opts.collapsed;function syncFold(){head.textContent=(body.hidden?'▸':'▾')+' プロパティ';head.setAttribute('aria-expanded',String(!body.hidden));}syncFold();el.append(head,body);
 const defs=Array.isArray(opts.definitions)?opts.definitions:[],writable=!!opts.start&&!opts.readOnly;
 el.disposePropertyCombo=()=>{activeCombo?.destroy();activeCombo=null;copyMenu?.close();copyMenu=null;};
 function selectionIn(v){const sel=g.getSelection();return sel&&!sel.isCollapsed&&v.contains(sel.anchorNode)&&v.contains(sel.focusNode)?sel.toString():'';}
 function copyValue(v,p,e){const chip=e.target.closest('.frb-doc-tag');return selectionIn(v)||(chip?chip.dataset.copyValue:Array.isArray(p.value)?JSON.stringify(p.value):p.editable?String(p.value??''):p.raw||'');}
 const definition=k=>defs.find(d=>d.key===k);
 const compatible=(p,d)=>p.type===d.type||d.type==='date'&&p.type==='text'&&(p.value===''||validDate(p.value));
 const change=(p,d,value,remove=false)=>{const lines=block.lines.slice();if(remove){lines.splice(p.line,(p.lastLine??p.line)-p.line+1);}else{const raw=p&&compatible(p,d)&&JSON.stringify(value)===JSON.stringify(p.value)?p.raw:serialize(d.type,value);const line=d.key+': '+raw;if(p&&p.line!=null){if(raw!==p.raw)lines.splice(p.line,(p.lastLine??p.line)-p.line+1,line);}else lines.splice(block.end,0,line);}return lines.join('\n');};
 const initial=d=>d.defaultValue??(d.type==='boolean'?false:d.type==='number'?0:d.type==='list'?[]:'');
 function begin(row,p,d,openCalendar=false){if(!writable||!d||p.line!=null&&(!p.editable||!compatible(p,d)))return;
  if(d.editor==='combo'){
   activeCombo?.destroy();const anchor=row.querySelector('.frb-doc-property-value');
   const values=d.type==='list'?p.value??[]:null;
   const choices=d.key==='image_storage_id'?[...new Set([...(d.choices||[]),...block.properties.filter(x=>x.editable&&x.key!==p.key&&['text','number','boolean','date'].includes(x.type)).map(x=>'%'+x.key+'%')])]:d.choices||[];
   const done=()=>{activeCombo?.destroy();activeCombo=null;};el.propertyComboOpen=()=>activeCombo?.isOpen();
   activeCombo=g.StudioSmartSearchEditor.setup({input:anchor,section:row,getChoices:()=> choices.filter(x=>!values||!values.includes(x)),allowCustom:!!d.allowCustom,onCancel:done,onChoose:value=>{done();opts.apply(change(p,d,values?[...values,value]:value));}});
   activeCombo.showChoices();return;
  }
  const v=row.querySelector('.frb-doc-property-value'),old=[...v.childNodes],height=v.getBoundingClientRect().height;
  const input=make(d.editor==='select'?'select':'input','frb-doc-property-input');input.setAttribute('aria-label','プロパティ値');
  if(d.editor==='select'){for(const x of [...new Set([...(d.choices||[]),p.value??initial(d)])]){const o=make('option','',x);o.value=x;input.append(o);}}else if(d.type==='date'){input.type='date';input.classList.add('frb-doc-date-input');}else if(d.type==='number')input.inputMode='decimal';
  input.value=d.editor==='tags'?'':d.type==='list'?JSON.stringify(p.value??initial(d)):String(p.value??initial(d));if(d.editor==='tags')input.placeholder='タグを入力して Enter';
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
  session=opts.start(row,()=>{let value=input.value;if(d.type==='date'&&!input.validity.valid)throw Error('有効な日付を指定してください。');if(d.type==='boolean')value=value==='true';else if(d.type==='number'){if(!value.trim())throw Error('有効な数値を入力してください。');value=Number(value);}else if(d.editor==='tags'){const tags=p.value??[];const tag=value.trim();value=tag&&!tags.includes(tag)?[...tags,tag]:tags;}else if(d.type==='list')value=JSON.parse(value);let next;try{next=change(p,d,value);}catch(e){input.setAttribute('aria-invalid','true');input.title=e.message;throw e;}return ()=>opts.apply(next);},restore,()=>input.focus({preventScroll:true}));
  if(openCalendar&&d.type==='date'){try{input.showPicker?.();}catch{/* Native indicator remains available. */}}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();try{session.finish(true);}catch{}}};
 }
 const rows=[...block.properties];for(const d of defs)if(d.standard&&!rows.some(p=>p.key===d.key))rows.unshift({key:d.key,line:null,type:d.type,value:initial(d),editable:true});
 for(const p of rows){const d=definition(p.key),row=make('span','frb-doc-property');const k=make('span','frb-doc-property-key'),v=make('span','frb-doc-property-value');k.append(glyph(d?.editor==='file-select'?'file':p.type==='raw'?'raw':d?.type||p.type),make('span','frb-doc-property-key-label',p.key));
  const canEdit=writable&&d&&p.editable&&compatible(p,d);
  v.textContent=p.editable?(Array.isArray(p.value)?JSON.stringify(p.value):String(p.value??'')):p.raw||'（原文で編集）';
  if(p.editable&&p.type==='boolean'){
   const check=make('input','frb-doc-boolean');check.type='checkbox';check.checked=p.value;check.disabled=!canEdit;check.setAttribute('aria-label',p.key);check.title=p.key;v.replaceChildren(check);
   check.addEventListener('mousedown',e=>e.stopPropagation());check.addEventListener('click',e=>e.stopPropagation());check.addEventListener('keydown',e=>e.stopPropagation());check.addEventListener('change',e=>{e.stopPropagation();if(canEdit)opts.apply(change(p,d,check.checked));});
  }else if(p.editable&&(p.type==='date'||d?.type==='date'&&compatible(p,d))){
   const calendar=button('',p.key+' のカレンダー',()=>begin(row,p,d,true));calendar.className='frb-doc-date-button';calendar.append(glyph('date'));calendar.disabled=!canEdit;v.classList.add('frb-doc-date-value');v.replaceChildren(calendar,make('span','frb-doc-date-text',String(p.value??'')));
  }
  if((d?.editor==='tags'||d?.editor==='combo')&&p.editable&&Array.isArray(p.value)){v.classList.add('frb-doc-tags');v.replaceChildren();p.value.forEach((tag,i)=>{const chip=make('span','frb-doc-tag',tag);chip.dataset.copyValue=tag;if(writable){const remove=button('×',tag+' を削除',()=>opts.apply(change(p,d,p.value.filter((_,j)=>i!==j))));chip.append(remove);}v.append(chip);});if(writable)v.append(make('span','frb-doc-tag-add','＋'));}row.append(k,v);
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
   if(d.editor==='file-select'&&opts.pick){const browse=button('📂','JSONデータソースを選択',()=>{if(!row.classList.contains('frb-doc-property-edit'))begin(row,p,d);if(row.classList.contains('frb-doc-property-edit'))browse.onclick?.(new Event('click'));});browse.className='frb-doc-property-browse';actions.append(browse);}
   if(!d.standard&&p.line!=null)actions.append(button('×',p.key+' を削除',()=>opts.apply(change(p,d,p.value,true))));
  }else row.title='Forger未定義または複雑な値：原文を保持';body.append(row);
 }
 const available=defs.filter(d=>!d.standard&&!rows.some(p=>p.key===d.key));
 if(writable&&block.canAdd){const row=make('span','frb-doc-property frb-doc-property-add');const add=button('＋ プロパティを追加','プロパティを追加',()=>{const popup=g.FRBKeyboarderExWeb.createPopup(add,{width:230});const list=make('div','frb-kex-list');popup.panel.append(list);for(const d of available){const b=button(d.key,d.key,()=>{popup.close(false);opts.apply(change(null,d,initial(d)));});b.dataset.kexItem='1';list.append(b);}g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:()=>popup.close()});if(popup.show())popup.focus(list.firstElementChild);});if(!available.length){add.disabled=true;add.title="追加可能なプロパティはありません";}row.append(add);body.append(row);}
 return el;
}
function update(raw,values){
 const header=parse(raw);if(!header)throw Error('文書プロパティがありません');
 const lines=header.lines.slice(),patches=[];
 for(const [key,value] of Object.entries(values)){
  if(!keyPattern.test(key)||typeof value!=='string'||['__proto__','constructor','prototype'].includes(key))throw Error('プロパティ更新定義が不正です');
  const found=header.properties.filter(p=>p.key===key);const p=found[0];
  if(found.length>1||(p&&!p.editable)||(!p&&!header.canAdd))throw Error(key+': 原文を安全に変更できません');
  if(p&&p.value===value)continue;
  patches.push({line:p?.line??header.end,count:p?(p.lastLine-p.line+1):0,text:key+': '+serialize('text',value)});
 }
 for(const p of patches.sort((a,b)=>b.line-a.line))lines.splice(p.line,p.count,p.text);
 return lines.join('\n');
}
g.FRBDocumentProperties={parse,source,render,update};
})(globalThis);
