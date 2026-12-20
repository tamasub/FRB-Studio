(function(g){'use strict';
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function compareValue(a,b,type,desc){if(a==null||a==='')return b==null||b===''?0:1;if(b==null||b==='')return -1;let c=type==='number'?Number(a)-Number(b):type==='datetime'?Date.parse(a)-Date.parse(b):String(a).localeCompare(String(b),'ja',{numeric:true});return (Number.isFinite(c)?c:0)*(desc?-1:1);}
function formatCell(v,f){if(v==null)return '';if(f.type==='datetime'){const d=new Date(v);if(!Number.isNaN(d.valueOf()))return new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d).replace(',','');}return toCell(v);}
function renderTemplate(template,rows){return rows.map(row=>template.replace(/%([A-Za-z0-9_.-]+)%/g,(m,k)=>{const v=k.split('.').reduce((o,p)=>o!=null&&Object.hasOwn(o,p)?o[p]:undefined,row);return v===undefined?m:toCell(v);})).join('\n');}
function toCell(v){return v==null?'':typeof v==='string'?v:typeof v==='object'?JSON.stringify(v):String(v);}
function copyResult(result){
 const cell=v=>v===null?'null':v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);
 if(result.kind==='literal'||result.kind==='template')return result.text;
 if(result.kind==='value')return cell(result.rows[0][result.fields[0].field]);
 if(result.kind!=='table')throw Error('未対応のコピー形式です');
 const escape=v=>cell(v).replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/\r?\n|\r/g,'<br>');
 const line=values=>'| '+values.map(escape).join(' | ')+' |';
 return [line(result.fields.map(f=>f.caption)),line(result.fields.map(()=> '---')),...result.rows.map(r=>line(result.fields.map(f=>r[f.field])))].join('\n');
}
async function copyPreview(result,doc,close,onError){try{if(!await g.FRBMarkdownCore.copyText(copyResult(result),doc||g.document))throw Error('クリップボードにコピーできませんでした。');close?.();}catch(e){onError?.(e);}}
// A row preview reads only its declared own fields, never the selected row set.
function rowPreviewData(row,action){const get=key=>typeof key==='string'&&Object.hasOwn(row,key)?row[key]:undefined;const raw=get(action.params?.field),title=get(action.params?.title_field);return {raw,label:typeof title==='string'&&title.trim()?title:action.caption,enabled:typeof raw==='string'&&!!raw.trim()};}
// Shared definition selector. Storage is supplied by the host, not the DOM.
class NamedDefinitions{
 constructor(grid,kind,label,capture,apply){
  Object.assign(this,{grid,kind,label,capture,apply,items:[],selectedName:null});
  this.plus=make('button','frb-wls-icon','＋');this.plus.type='button';this.plus.title=label+'を保存';this.plus.setAttribute('aria-label',this.plus.title);this.plus.onclick=()=>this.saveDialog(label);
  this.select=make('button','frb-wls-icon frb-wls-history-trigger','▼');this.select.type='button';this.select.title=label+'を選択';this.select.setAttribute('aria-label',this.select.title);this.select.setAttribute('aria-expanded','false');this.select.setAttribute('aria-haspopup','dialog');
  this.select.onclick=()=>this.popup?.isOpen?this.close():this.open();
  this.select.onkeydown=e=>{if(e.key==='ArrowDown'&&!e.isComposing){e.preventDefault();e.stopPropagation();this.open();}};
 }
 close(restore=false){this.popup?.close(restore);}
 reset(){this.close();this.selectedName=null;this.load([]);}
 // Names are references to the actual stored semantic state, not merely the
 // last button pressed. Saving a set must never silently capture stale names.
 matchingName(){const item=this.items.find(d=>d.name===this.selectedName);if(!item)throw Error(this.label+'を名前付きで保存または選択してください。');const current=this.capture();if(!current||!sameDefinition(this.kind,current,item))throw Error(this.label+'「'+item.name+'」が変更されています。同じ名前で保存するか、定義を選び直してください。');return item.name;}
 async selectItem(item){const scope=this.grid.definitionScope,result=await this.apply(item);if(result!==false&&scope===this.grid.definitionScope)this.selectedName=item.name;}
 
 load(items){const wasOpen=this.popup?.isOpen;this.close();this.items=Array.isArray(items)?items:[];if(wasOpen&&this.items.length&&this.select.isConnected)this.open();}
 open(){
  if(this.popup?.isOpen)return;
  this.popup?.destroy();this.grid.completion.close();
  // Avoid native menus outside the Qt AirGrid window; reuse the existing popup.
  const anchor=this.select,doc=anchor.ownerDocument;
  const host=anchor.closest('.frb-airgrid-window,dialog.frb-data-explorer')||this.grid.dialog;
  const popup=g.FRBKeyboarderExWeb.createPopup(anchor,{width:300,mount:host,bounds:host,align:'end'});this.popup=popup;
  popup.panel.classList.add('frb-wls-history-popup');
  const list=doc.createElement('div');list.className='frb-kex-list';popup.panel.append(list);
  const heading=doc.createElement('div');heading.className='frb-kex-hint';heading.textContent=this.label;popup.panel.prepend(heading);
  this.renderHistory(list,popup,anchor);
  g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:()=>popup.close()});
  if(popup.show())popup.focus(list.querySelector('[data-kex-item]')||anchor);
 }
 renderHistory(list,popup,anchor){const doc=list.ownerDocument;list.replaceChildren();
  for(const item of this.items){const row=doc.createElement('div');row.className='frb-history-row';const b=doc.createElement('button');b.type='button';b.dataset.kexItem='1';b.textContent=item.name;b.title=item.name;b.onclick=()=>{popup.close(false);this.selectItem(item).catch(e=>this.grid.showError(e));if(anchor.isConnected)anchor.focus({preventScroll:true});};row.append(b,g.FRBKeyboarderExWeb.historyDeleteButton(doc,item.name+' を削除',()=>this.deleteItem(item,list,popup,anchor)));list.append(row);}
  if(!this.items.length){const empty=doc.createElement('small');empty.className='frb-wls-history-empty';empty.textContent=this.grid.definitionLoadError?'履歴を取得できませんでした。':'保存済みの定義はありません。';list.append(empty);}
 }
 async deleteItem(item,list,popup,anchor){const grid=this.grid,scope=grid.definitionScope,request=grid.definitionRequest;if(this.deleting||!request||!scope)return;this.deleting=true;const index=this.items.indexOf(item),scroll=list.scrollTop;list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=true);
  try{const result=await request('explorer/definitions',{scope},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',kind:this.kind,name:item.name})});if(!Array.isArray(result?.[this.kind])||result[this.kind].some(v=>v.name===item.name))throw Error('削除結果を確認できません。');if(grid.definitionScope!==scope||grid.definitionRequest!==request)return;this.items=result[this.kind];if(this.selectedName===item.name)this.selectedName=null;if(this.kind==='aggregate')grid.definitionItems=this.items;grid.setMessage('');if(this.popup===popup&&popup.isOpen){this.renderHistory(list,popup,anchor);popup.position();list.scrollTop=scroll;const rows=list.querySelectorAll('[data-kex-item]');popup.focus(rows[Math.min(index,rows.length-1)]||anchor);}else if(this.popup?.isOpen){this.load(this.items);}}
  catch(e){if(grid.definitionScope===scope&&grid.definitionRequest===request)grid.showError(e);}finally{this.deleting=false;list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=false);}
 }
 saveDialog(label){let value;try{value=this.capture();if(!value)return;}catch(e){this.grid.showError(e);return;}const grid=this.grid,scope=grid.definitionScope,request=grid.definitionRequest;if(!request||!scope){grid.showError(Error('この利用元には定義の保存先が接続されていません。'));return;}grid.completion.close();const d=grid.panel.ownerDocument,dialog=d.createElement('dialog');dialog.className='frb-wls-save-dialog';dialog.setAttribute('aria-label',label+'の保存');const title=d.createElement('strong');title.textContent=label+'の保存';const input=d.createElement('input');input.type='text';input.maxLength=120;input.setAttribute('aria-label','定義名称');input.value=value.name||'';const note=d.createElement('small'),sourceRef=this.kind==='set'?grid.definitionRegistrationRef:null;note.textContent='同じ名前で保存すると上書きします。'+(sourceRef?' 宝箱：'+sourceRef.name:'');const buttons=d.createElement('div');buttons.className='frb-wls-save-buttons';const cancel=d.createElement('button'),save=d.createElement('button');cancel.textContent='キャンセル';save.textContent='保存';cancel.type=save.type='button';buttons.append(cancel,save);dialog.append(title,input,note,buttons);grid.panel.append(dialog);const close=()=>{if(dialog.open)dialog.close();dialog.remove();};cancel.onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close();});dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();}if(e.key==='Enter'&&e.target===input&&!e.isComposing){e.preventDefault();save.click();}});save.onclick=async()=>{if(grid.definitionScope!==scope||grid.definitionRequest!==request){close();return;}const name=input.value.trim();if(!name){input.focus();return;}save.disabled=cancel.disabled=true;try{const result=await request('explorer/definitions',{scope},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:this.kind,definition:{...value,name},...(sourceRef?{source_ref:sourceRef}:{})})});if(!Array.isArray(result?.[this.kind])||!result[this.kind].some(item=>item.name===name))throw Error('保存結果を確認できません。');if(grid.definitionScope===scope&&grid.definitionRequest===request){this.load(result[this.kind]);this.selectedName=name;if(this.kind==='graph'){grid.graphPanel.name=name;grid.graphPanel.sync();}if(this.kind==='set')grid.paintSetName(name);if(this.kind==='aggregate'){grid.definitionItems=this.items;const session=grid.aggregation?.session;if(session){session.name=name;grid.aggregation.paint();}}grid.setMessage('');}close();}catch(e){note.textContent='保存失敗: '+e.message;save.disabled=cancel.disabled=false;}};dialog.showModal();input.focus();input.select();}
}
function sameDefinition(kind,a,b){
 const normalize=item=>{const {name,...value}=item;
  if(kind==='aggregate'){value.show_total=value.show_total===true;value.view={definition_expanded:true,result_expanded:true,...value.view};}
  if(kind==='graph')value.view={expanded:true,definition_expanded:false,...value.view};
  const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
  return JSON.stringify(sorted(value));
 };return normalize(a)===normalize(b);
}
// Resolve explicit predicates and actual full-text evidence without another search parser.
function evidenceFields(ast,fields,hits){const required=new Set(),text=[];const visit=n=>{if(!n)return;if(n.field!==undefined)required.add(n.field);if(n.kind==='text')text.push(n);visit(n.left);visit(n.right);};visit(ast);if(text.length)for(const f of fields){if(required.has(f.field))continue;if(hits.some(({r})=>text.some(n=>g.StudioSmartSearch.evaluate({value:r[f.field]},n))))required.add(f.field);}return required;}
// The set owns the Output UI, default, selection snapshot, validation and dispatch.
// A transport returns registered CV results; it never makes UI decisions.
class OutputControl{
 constructor(grid,controls){this.grid=grid;this.group=make('div','frb-wls-output-split');this.main=make('button','frb-data-primary');this.arrow=make('button','frb-data-primary frb-wls-output-arrow');this.main.type=this.arrow.type='button';this.arrow.setAttribute('aria-label','出力方法');this.arrow.title='出力方法';const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width','12');svg.setAttribute('height','12');svg.setAttribute('viewBox','0 0 12 12');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M3 4.5 6 7.5 9 4.5');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.5');svg.append(path);this.arrow.append(svg);this.group.append(this.main,this.arrow);controls.append(this.group);this.main.onclick=()=>this.runDefault();this.arrow.onclick=()=>this.popup?.isOpen?this.close():this.open();this.arrow.onkeydown=e=>{if(e.key==='ArrowDown'&&!e.isComposing){e.preventDefault();this.open();}};this.version=0;}
 close(restore=false){this.version++;this.popup?.destroy();this.popup=null;if(restore&&this.arrow.isConnected)this.arrow.focus({preventScroll:true});}
 update(){this.close();const v=this.grid,p=v.outputPolicy;if(!p)return;this.group.hidden=v.mode==='view'||!v.features.output||v.effectiveSelectionMode?.()==='none';const label=v.outputLabel||(p.template?(v.copyMode?'選択結果をコピー':'選択結果を挿入'):(v.copyMode?'表としてコピー':'表として挿入'));this.main.textContent=label;const n=v.selected.size,c=p.template?(v.visibleFields||v.fields).length:v.columns.size,ok=v.valid&&n>0&&n<=500;this.main.disabled=!(ok&&(p.template||c&&n*c<=5000));this.arrow.disabled=!ok;this.main.title=n>500||!p.template&&n*c>5000?'500行・5,000セルまで絞り込んでください。':label;}
 snapshot(){const v=this.grid;if(v.input.value!==v.lastQuery||!v.valid)v.search();const selection=v.outputSelection();return {selection,context:v.outputContext(selection)};}
 async resolve(context){const request=this.grid.outputRequest;if(!request)throw Error('Output CV の接続がありません。');const result=await request('explorer/outputs',{}, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(context)});if(!Array.isArray(result)||result.some(a=>!a||typeof a.id!=='string'||typeof a.caption!=='string'||typeof a.kind!=='string')||new Set(result.map(a=>a.id)).size!==result.length)throw Error('Output CV の応答が不正です。');return result;}
 async runDefault(){if(this.main.disabled)return;return this.run(this.grid.outputPolicy.template?'legacy_template':'markdown_table');}
 async run(id){const v=this.grid,snap=this.snapshot();try{const version=++this.version;const items=await this.resolve(snap.context);if(version!==this.version)return;const item=items.find(a=>a.id===id);if(!item)throw Error('指定されたOutputが利用できません。');return this.execute(item,snap);}catch(e){v.showError(e);}}
 async open(){if(this.arrow.disabled||this.popup?.isOpen)return;const v=this.grid,snap=this.snapshot();this.close();v.completion.close();v.searchDefinitions.close();v.aggregation?.definitions.close();v.graphPanel?.definitions.close();v.setDefinitions?.close();const version=this.version,anchor=this.arrow,host=anchor.closest('.frb-airgrid-window,dialog.frb-data-explorer');const popup=g.FRBKeyboarderExWeb.createPopup(anchor,{width:280,mount:host||anchor.ownerDocument.body,bounds:host,align:'end'});this.popup=popup;popup.panel.classList.add('frb-wls-output-popup');const list=make('div','frb-kex-list');list.append(make('small','','出力方法を取得中…'));popup.panel.append(list);if(!popup.show())return;try{const items=await this.resolve(snap.context);if(version!==this.version||!popup.isOpen)return;list.replaceChildren();for(const item of items){const b=make('button','',item.caption);b.type='button';b.dataset.kexItem='1';b.onclick=()=>{this.close();this.execute(item,snap);};list.append(b);}if(!items.length)list.append(make('small','','利用可能な出力方法がありません。'));g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:()=>popup.close()});popup.position();popup.focus(list.querySelector('button')||anchor);}catch(e){if(version===this.version&&popup.isOpen){list.textContent=e.message;popup.position();}}}
 async execute(action,snap=this.snapshot()){const v=this.grid,{selection:{fields,rows},context}=snap;if(v.mode==='view'||!v.features.output||!v.valid||!rows.length||v.input.value!==v.lastQuery)return;try{let result;const sourceType=v.descriptor?.type;switch(action.kind){case 'legacy_template':if(!context.legacyTemplate)throw Error('テンプレート出力が利用できません。');result={kind:'template',text:renderTemplate(v.source.output_template,rows),sourceType:'treasure'};break;case 'template':if(!context.rawOutputAllowed||typeof action.template!=='string')throw Error('テンプレート出力が利用できません。');result={kind:'template',text:renderTemplate(action.template,rows),sourceType};break;case 'table':if(!context.tableAllowed)throw Error('表出力が利用できません。');result={kind:'table',fields,rows,sourceType};break;case 'value':if(!context.valueAllowed)throw Error('値出力が利用できません。');result={kind:'value',fields,rows,sourceType};break;case 'tsv':if(!context.tableAllowed)throw Error('TSV出力が利用できません。');result={kind:'template',text:g.FRBGrid.formats.tsv(rows.map(r=>fields.map(f=>r[f.field]))),sourceType};break;default:throw Error('未登録のOutput実行能力: '+action.kind);}const callback=v.onInsert;if(callback){v.close(false);callback(result);}else if(!await g.FRBMarkdownCore.copyText(copyResult(result),this.main.ownerDocument))throw Error('クリップボードにコピーできませんでした。');}catch(e){v.showError(e);}}
}
class DataExplorer{
 constructor(registry,{surface=null,drill=null,back=null,onRefresh=null,copyMode=false,rowActionContext={},openRowPreview=null,selectionMode='multiple',compactListControls=false,initialMode='edit',onReload=null,definitionRequest=null,outputRequest=null,outputLabel=null,features={}}={}){if(!['multiple','single','none'].includes(selectionMode))throw Error('selectionMode が不正です');this.selectionMode=selectionMode;this.compactListControls=compactListControls===true;if(!['edit','view'].includes(initialMode))throw Error('initialMode が不正です');this.initialMode=initialMode;this.mode=initialMode;this.sectionVisible={search:true,aggregate:true,graph:true};this.setApplied=false;this.listControlsExpanded=false;this.features={aggregation:true,output:true,columns:true,definitionPersistence:true,...features};for(const key of Object.keys(this.features))if(!['aggregation','output','columns','definitionPersistence'].includes(key)||typeof this.features[key]!=='boolean')throw Error('ListSet feature が不正です: '+key);if(outputLabel!==null&&(typeof outputLabel!=='string'||!outputLabel.trim()))throw Error('outputLabel が不正です');this.outputLabel=outputLabel;this.hostOutputRequest=outputRequest;this.onReload=typeof onReload==='function'?onReload:null;this.reloading=false;this.fieldNameMode=null;this.hostDefinitionRequest=definitionRequest;this.rowActionContext=rowActionContext;this.openRowPreview=openRowPreview||((spec)=>this.showRowPreview(spec));this.rowActions=[];this.baseDrill=drill;this.copyMode=copyMode;this.surface=surface;this.drill=drill;this.onRefresh=onRefresh;this.back=back;this.registry=registry;this.generation=0;this.fields=[];this.rows=[];this.hits=[];this.selected=new Set();this.columns=new Set();this.dialog=surface||make('dialog','frb-data-explorer');(this.dialog.closest('.frb-data-explorer')||this.dialog).classList.add('frb-wls-standard');this.dialog.setAttribute('aria-label','データ探索');if(!surface)document.body.append(this.dialog);
  this.title=make('header','frb-data-title');this.title.append(make('strong','','データ探索'),make('small','','Keyboarder Ex × 超わがままサーチ'));const close=make('button','','×');close.type='button';close.setAttribute('aria-label','閉じる');close.onclick=()=>this.close();this.title.append(close);if(!surface)this.dialog.append(this.title);
  this.crumb=make('div','frb-data-crumb');if(!surface)this.dialog.append(this.crumb);this.nav=make('div','frb-data-nav');if(!surface)this.dialog.append(this.nav);
  this.message=make('div','frb-data-message');this.message.setAttribute('role','status');this.dialog.append(this.message);
  this.panel=make('section','frb-data-results frb-wagamama-list-set');this.panel.dataset.selectionMode=selectionMode;this.panel.hidden=true;this.dialog.append(this.panel);
  this.searchSection=make('div','frb-data-search frb-search-section');if(!surface)this.searchSection.id='searchSection';this.searchBox=make('div','frb-wls-search-box');this.input=make('textarea','frb-wls-search-input');this.input.rows=1;this.input.placeholder='全文検索・空白AND・OR・項目名=値　/ で項目候補';this.input.setAttribute('aria-label','超わがまま検索');this.input.autocomplete='off';this.searchToolbar=make('div','frb-wls-search-tools');this.searchBox.append(this.input,this.searchToolbar);this.searchSection.append(this.searchBox);this.panel.append(this.searchSection);
  this.completion=g.StudioSmartSearchEditor.setup({input:this.input,section:this.searchSection,popupId:surface?'airgrid-suggestions-'+(++g.FRBDataExplorer.serial):undefined,getFields:()=>this.searchSource().fields.map(f=>this.displayField(f)),getRows:()=>this.searchSource().rows});
  this.searchDefinitions=new NamedDefinitions(this,'search','検索履歴',()=>{if(!this.search()||!this.input.value.trim())return null;return {query:this.input.value,name:this.searchDefinitions.selectedName||this.input.value.trim().slice(0,120)};},item=>{const {fields}=this.searchSource();g.StudioSmartSearch.parse(item.query,fields);this.completion.close();this.input.value=item.query;if(!this.search())throw Error('抽出条件を適用できません。');});this.searchToolbar.append(this.searchDefinitions.plus,this.searchDefinitions.select);
  this.searchHelp=g.StudioSmartSearchHelp?.mountExplorer(this.searchToolbar);this.searchToolbar.append(this.eyeButton('search','検索条件'));
  const updateInset=()=>{this.searchBox.style.setProperty('--wls-scrollbar',Math.max(0,this.input.offsetWidth-this.input.clientWidth)+'px');};this.updateSearchInset=updateInset;const Observer=this.input.ownerDocument.defaultView.ResizeObserver;if(Observer){this.searchObserver=new Observer(updateInset);this.searchObserver.observe(this.input);}
  this.input.addEventListener('input',()=>{this.outputControl.close();updateInset();clearTimeout(this.timer);this.timer=setTimeout(()=>this.search({draft:true}),100);});this.input.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();this.search();}if(e.key==='ArrowDown'&&!e.shiftKey&&!this.completion.isOpen()&&!this.input.value.slice(this.input.selectionEnd).includes('\n')){e.preventDefault();this.list.querySelector('[data-kex-item]')?.focus();}});
  const controls=make('div','frb-data-controls');this.count=make('span');this.count.setAttribute('aria-live','polite');controls.append(this.count);const all=make('button','','全件選択'),clear=make('button','','解除');this.selectAllButton=all;this.clearSelectionButton=clear;all.onclick=()=>this.resultGrid.selectAll({keepExisting:this.templateMode});clear.onclick=()=>this.resultGrid.clearSelection();all.hidden=clear.hidden=selectionMode!=='multiple';controls.append(all,clear);this.panel.append(controls);this.outputControl=new OutputControl(this,controls);
  this.list=make('div','frb-data-list');this.list.setAttribute('aria-label','検索結果');this.panel.append(this.list);
  if(this.compactListControls){
   this.gridFrame=make('div','frb-wls-grid-frame');this.list.before(this.gridFrame);this.gridFrame.append(this.list);
   this.listControlToggle=make('button','frb-wls-list-controls-toggle frb-wls-icon','⋯');this.listControlToggle.type='button';
   const id='frb-wls-list-controls-'+(++g.FRBDataExplorer.serial);this.searchSection.id=id+'-search';controls.id=id+'-count';
   this.listControlToggle.setAttribute('aria-controls',this.searchSection.id+' '+controls.id);
   this.listControlToggle.addEventListener('mousedown',e=>e.stopPropagation());this.listControlToggle.onclick=e=>{e.stopPropagation();this.listControlsExpanded=!this.listControlsExpanded;this.syncListControls();this.onRefresh?.();};
   this.gridFrame.append(this.listControlToggle);this.syncListControls();
  }
  this.resultGrid=new g.FRBGrid.Grid(this.list,{navigation:surface?'grid':'list',onBack:()=>this.aggregation?.stack.length?this.aggregation.back():this.back?this.back():this.focusSearch(),onDrill:(id,field,el)=>this.drill?.(id,field,el),onSelection:row=>this.refreshSelection(this.selectionMode==='single'?undefined:row),onError:e=>this.showError(e)});
  this.list.addEventListener('contextmenu',e=>{const row=e.target.closest('.frb-data-row');if(row&&this.list.contains(row)&&!e.defaultPrevented)this.showRowActions(e,row);});
  this.pager=make('div','frb-data-pager');this.panel.append(this.pager);this.cols=make('div','frb-data-cols');this.panel.append(this.cols);
  if(this.features.aggregation){if(!g.FRBAggregationExplorer)throw Error('ListSet: aggregation component is unavailable');this.aggregation=new g.FRBAggregationExplorer(this);}
  if(g.FRBWagamamaListSetGraph)this.graphPanel=new g.FRBWagamamaListSetGraph(this);
  if(this.aggregation&&this.graphPanel){
   this.setDefinitions=new NamedDefinitions(this,'set','超わがままセット定義',()=>this.captureSet(),item=>this.selectSet(item));
   this.setBar=make('div','frb-wls-aggregate-def frb-wls-set-bar');this.setBar.hidden=true;this.setLabel=make('strong','','');this.modeButtons={};for(const [mode,label,icon] of [['edit','編集モード','<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L8 20l-5 1 1-5Z"/></svg>'],['view','表示モード','<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>']]){const b=make('button','frb-wls-mode-button');b.type='button';b.innerHTML=icon;b.title=label;b.setAttribute('aria-label',label);b.onclick=()=>this.setMode(mode);this.modeButtons[mode]=b;}
   this.setBar.append(this.setLabel,this.setDefinitions.plus,this.setDefinitions.select,this.modeButtons.edit,this.modeButtons.view);
   // The round button lives left of the set title frame, always in the
   // same place in every host and mode: the title shows where you are.
   // With drill history it is a back arrow returning the way you came;
   // without history it reloads the latest definition and data instead
   // of sitting there as decoration or vanishing and shifting the title.
   this.historyBack=make('button','frb-wls-history-back');this.historyBack.type='button';this.historyBackHandler=null;this.historyBackLabel=null;this.historyBack.onclick=()=>this.roundButtonAction();
   this.setBarRow=make('div','frb-wls-set-bar-row');this.setBarRow.append(this.historyBack,this.setBar);this.panel.prepend(this.setBarRow);this.setBar.classList.add('frb-wls-set-bar-empty');this.syncSectionVisibility();this.syncRoundButton();
  }
  this.setOutputPolicy({template:false,value:true,columns:true});
  this.dialog.addEventListener('cancel',e=>{e.preventDefault();if(this.searchHelp?.isOpen()){this.searchHelp.close();return;}if(this.outputControl.popup?.isOpen){this.outputControl.close();return;}if(this.completion.isOpen()){this.completion.close();this.input.focus();}else this.close();});
 }
 // Compact presentation is local to the embedded component. It does not
 // change the named set, filter, result rows, or document layout metadata.
 syncListControls(){
  if(!this.listControlToggle)return;
  const listMode=!this.aggregation?.session,expanded=this.mode==='edit'||this.listControlsExpanded||!listMode;
  this.panel.classList.toggle('frb-wls-list-controls-hidden',!expanded);
  this.listControlToggle.hidden=true; // ⋯ toggle removed: search visibility is governed by mode + eye state
  this.listControlToggle.textContent=expanded?'⌃':'⋯';
  const label=expanded?'抽出条件・検索件数を隠す':'抽出条件・検索件数を表示';
  this.listControlToggle.title=label;this.listControlToggle.setAttribute('aria-label',label);this.listControlToggle.setAttribute('aria-expanded',String(expanded));
 }
 focusSearch(){if(this.listControlToggle&&!this.aggregation?.session&&!this.listControlsExpanded){this.listControlsExpanded=true;this.syncListControls();this.onRefresh?.();}this.input.focus();}
 setMessage(text,bad=false){this.message.textContent=text;this.message.classList.toggle('error',bad);this.message.setAttribute('role',bad?'alert':'status');}
 showError(error){this.setMessage(error?.message||String(error),true);}
 async open(descriptor,onInsert,onClose,origin,markdownContext={}){
  if(this.dialog.open||this.airgrid)this.close();this.onInsert=onInsert;this.onClose=onClose;this.resetMode();this.descriptor=descriptor;
  this.adapter=this.registry.get(descriptor.type);
  const presentation=descriptor.type==='sqlite'?g.FRBMarkdownOutline?.presentation(markdownContext):null;
  this.airgrid=new g.FRBAirGrid({registry:this.registry,adapter:this.adapter,descriptor,origin,presentation,copyMode:this.copyMode,onInsert:r=>{this.close(false);onInsert?.(r);},onClose:()=>this.close(),onDismiss:()=>this.close(false)});this.airgrid.open();
 }
 resetMode(){this.mode=this.initialMode||'edit';this.sectionVisible={search:true,aggregate:true,graph:true};this.setApplied=false;this.syncSectionVisibility?.();this.listControlsExpanded=false;this.resetNamedDefinitions();this.graphPanel?.reset();this.outputControl.close(false);this.fieldNameMode=null;this.definitionScope=null;this.definitionRequest=null;this.definitionRegistrationRef=null;this.searchDefinitions.load([]);this.baseVisibleFields=null;this.drillEvidence=[];this.aggregation?.reset();this.profile=null;this.profileAdapter=null;this.closeRowAction();this.rowActions=[];this.templateMode=false;this.visibleFields=null;this.sort=null;this.dialog.classList.remove('frb-treasure-explorer');this.source=null;this.setOutputPolicy({template:false,value:true,columns:true});}
 openMarkdown({raw,label,origin,api,template,hostProperties,onClose,onError}){
  if(this.dialog.open||this.airgrid)this.close(false);
  this.onClose=onClose;
  const presentation=g.FRBMarkdownOutline.presentation({api,template,hostProperties});
  const root=presentation.parse(raw),adapter=Object.create(this.registry.get('json'));
  adapter.readDescriptor=async()=>root;
  const air=new g.FRBAirGrid({registry:this.registry,adapter,descriptor:{type:'markdown',direct:true,path:label,title:label},origin,presentation,copyMode:true,onInsert:(result,doc)=>copyPreview(result,doc,()=>{if(this.airgrid===air)this.close();},e=>{if(this.airgrid===air)onError?.(e.message);}),onClose:()=>this.close(),onDismiss:()=>this.close(false)});
  this.airgrid=air;air.open();
 }
 async openTreasure(onInsert,onClose){if(this.dialog.open||this.airgrid)this.close();this.resetMode();this.navStates=new Map();this.templateMode=true;this.dialog.classList.add('frb-treasure-explorer');this.setOutputPolicy({template:true,value:false,columns:false});this.onInsert=onInsert;this.onClose=onClose;this.descriptor={type:'treasure'};this.title.querySelector('strong').textContent='FRB Treasure Box';this.paintCrumb([{label:'宝箱'}]);this.nav.replaceChildren();this.panel.hidden=true;this.setMessage('宝箱を確認中…');this.dialog.showModal();const gen=++this.generation;try{this.adapter=this.registry.get('treasure');this.available=await this.adapter.sources();if(gen!==this.generation)return;this.setMessage('');this.showTreasureSources();}catch(e){if(gen===this.generation)this.showError(e);}}
 showTreasureSources(){this.resetNamedDefinitions();this.graphPanel?.reset();this.outputControl.close(false);this.definitionScope=null;this.definitionRequest=null;this.definitionRegistrationRef=null;this.searchDefinitions.load([]);this.aggregation?.reset();this.closeRowAction();this.rowActions=[];this.generation++;this.panel.hidden=true;this.paintCrumb([{label:'宝箱'}]);this.setMessage('');this.drawNav(this.available,'データ探索先',s=>this.openTreasureSource(s));if(!this.available.length)this.setMessage('宝箱に探索先が登録されていません。');}
 async openTreasureSource(source,rootSource=source){this.resetNamedDefinitions();this.graphPanel?.reset();this.definitionScope=null;this.definitionRequest=null;this.definitionRegistrationRef=null;this.searchDefinitions.load([]);this.baseVisibleFields=null;this.drillEvidence=[];this.aggregation?.reset();this.templateMode=true;this.setOutputPolicy({template:true,value:false,columns:false});this.closeRowAction();this.rowActions=[];const gen=++this.generation;this.source=source;this.treasureRoot=rootSource;this.paintCrumb([{label:'宝箱',onclick:()=>this.showTreasureSources()},...(rootSource!==source?[{label:rootSource.name}]:[]),{label:rootSource!==source?source.name.slice(rootSource.name.length).replace(/^ › /,''):source.name}]);this.syncRoundButton?.();this.nav.replaceChildren();this.panel.hidden=true;this.setMessage('読み取り中…');try{this.profile=null;this.profileAdapter=null;if(source.type==='sqlite_table'&&!source.table){const tables=await this.adapter.collections(source);if(gen!==this.generation)return;this.setMessage('');this.drawNav(tables,'テーブル一覧',t=>this.openTreasureSource({...source,table:t.id,name:source.name+' › '+t.label},source),()=>this.showTreasureSources(),source);return;}const snap=await this.adapter.snapshot(source);if(gen!==this.generation)return;const hasTemplate=typeof source.output_template==='string'&&!!source.output_template;this.setOutputPolicy({template:hasTemplate,value:false,columns:!hasTemplate});this.rows=snap.rows;this.fields=snap.fields;this.visibleFields=snap.visibleFields;this.panel.hidden=false;this.applyProfile(snap,this.adapter);this.baseVisibleFields=this.visibleFields||this.fields;this.connectDefinitions(this.adapter,snap.profile?.viewDef?.source||{type:source.type||'treasure',source:source.url||source.name,table:source.table||null},rootSource.registration_ref||source.registration_ref||null);this.rowActions=Array.isArray(source.row_actions)?source.row_actions:[];this.selected.clear();this.columns=new Set(hasTemplate?[]:this.visibleFields.map(f=>f.field));if(!hasTemplate)this.drawColumns();this.sort=this.fields.some(f=>f.field===source.sort?.field)&&['asc','desc'].includes(source.sort.direction)?{field:source.sort.field,desc:source.sort.direction==='desc'}:null;this.input.value='';this.panel.hidden=false;this.search();this.aggregation?.ready();this.input.focus();}catch(e){if(gen===this.generation)this.showError(e);}}
 closeRowAction(){this.rowMenu?.close();this.rowMenu=null;this.rowPreview?.destroy();this.rowPreview=null;}
 showRowActions(e,anchor){
  const row=this.rows[Number(anchor.dataset.rowId)];if(!row||!g.FRBContextMenu)return;
  const defs=this.rowActions.filter(a=>a&&typeof a.caption==='string'&&a.caption.trim()&&typeof a.action_id==='string');const aggregate=this.aggregation;const multi=!!aggregate?.session&&this.selected.size>1;if(!defs.length&&!multi)return;
  e.preventDefault();e.stopPropagation();this.rowMenu?.close();this.completion.close();
  const menu=new g.FRBContextMenu({owner:anchor,onClose:()=>{if(this.rowMenu===menu)this.rowMenu=null;}});this.rowMenu=menu;
  const items=defs.map(def=>{const action=g.FRBDataExplorer.resolveRowAction?.(def,row)??def;const handler=g.FRBDataExplorer.rowActionHandlers.get(action.action_id),context={grid:this,row,action,anchor};const enabled=!!handler&&handler.enabled(context);return {id:action.action_id,label:action.caption,icon:action.icon||'search',disabled:!enabled,run:()=>{if(enabled&&anchor.isConnected){try{handler.run(context);}catch(err){this.showError(err);}}}};});
  if(multi)items.push({id:'aggregate.drill_selected',label:'選択行の素データを掘る',icon:'search',disabled:!this.valid,run:()=>{if(anchor.isConnected&&aggregate.session&&this.selected.size>1)aggregate.drill([...this.selected]);}});
  menu.open({items,anchor:{x:e.clientX,y:e.clientY}});menu.main?.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
 }
 showRowPreview({presentation,root,label,anchor,type='markdown'}){
  this.rowPreview?.destroy();const rect=anchor.getBoundingClientRect(),origin={left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,selectedPath:true};
  const close=()=>{if(this.rowPreview===air){this.rowPreview=null;air.destroy();anchor.focus({preventScroll:true});}};
  const air=new g.FRBAirGrid({registry:this.registry,adapter:new g.FRBDataSource.JSONAdapter(),descriptor:{type,direct:true,path:label,title:label},origin,mount:this.dialog.open?this.dialog:null,initialNode:root,presentation,copyMode:true,onInsert:(result,doc)=>copyPreview(result,doc,close,e=>this.showError(e)),onClose:close,onDismiss:close});
  this.rowPreview=air;air.open();
 }
 sortHits(){if(!this.sort)return;const f=this.fields.find(f=>f.field===this.sort.field);if(f)this.hits.sort((a,b)=>compareValue(a.r[f.field],b.r[f.field],f.type,this.sort.desc)||a.i-b.i);}
 mountArray(snap,onInsert,{type='json',defaultColumns,row_actions,profileAdapter,definitionScope,registrationRef=null,source=null,fieldNameMode=null}={}){this.resetMode();this.fieldNameMode=fieldNameMode;this.source=source;this.templateMode=!!source;this.rowActions=Array.isArray(row_actions)?row_actions:Array.isArray(source?.row_actions)?source.row_actions:[];this.descriptor={type,direct:true};this.onInsert=onInsert;this.fields=fieldNameMode?snap.fields.map(f=>({...f,rawCaption:f.field})):snap.fields;this.rows=snap.rows;this.selected.clear();const hasTemplate=typeof source?.output_template==='string'&&!!source.output_template;this.columns=new Set((defaultColumns?.length?defaultColumns:hasTemplate?[]:(type==='sqlite'?this.fields:this.fields.slice(0,3))).map(f=>f.field));this.panel.hidden=false;this.drill=this.baseDrill;if(source)this.setOutputPolicy({template:hasTemplate,value:false,columns:!hasTemplate});
  // Reproduce the snapshot's ViewDef column selection exactly as the
  // Treasure Box path does; without this every field becomes visible.
  this.visibleFields=Array.isArray(snap.visibleFields)&&snap.visibleFields.length?snap.visibleFields.map(v=>this.fields.find(f=>f.field===(v.field??v))).filter(Boolean):null;
  this.applyProfile(snap,profileAdapter);this.baseVisibleFields=this.visibleFields||this.fields;this.connectDefinitions(profileAdapter,snap.profile?.viewDef?.source||definitionScope||{type,fields:this.fields.map(f=>f.field)},registrationRef||source?.registration_ref||null);this.input.value='';this.drawColumns();this.search();this.aggregation?.ready();}
 resetNamedDefinitions(){
  this.searchDefinitions?.reset();this.aggregation?.definitions.reset();this.graphPanel?.definitions.reset();this.setDefinitions?.reset();this.paintSetName(null);this.setApplied=false;this.syncSetBar?.();
 }
 paintSetName(name){if(this.setLabel)this.setLabel.textContent=name||'';this.setBar?.classList.toggle('frb-wls-set-bar-empty',!name);}
 setHistoryBack(handler,label){this.historyBackHandler=handler||null;this.historyBackLabel=label||null;this.syncRoundButton?.();}
 // Reload port: the host may supply onReload (document hosts reload the
 // whole named set); the treasure box reloads its current source itself.
 // Judged by ports and descriptor, never by host name.
 reloadHandler(){if(this.onReload)return this.onReload;if(this.descriptor?.type==='treasure'&&this.source)return ()=>this.reloadTreasure();return null;}
 syncRoundButton(){
  const b=this.historyBack;if(!b)return;
  const back=!!this.historyBackHandler,reload=!back&&!!this.reloadHandler();
  b.hidden=!(back||reload);b.disabled=!!this.reloading;
  b.innerHTML=back?'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>':'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 1 1-3.2-6.6"/><path d="M21 2.5v5.5h-5.5"/></svg>';
  const label=back?(this.historyBackLabel||'戻る'):'最新の定義とデータで更新';
  b.title=label;b.setAttribute('aria-label',label);b.dataset.action=back?'back':'reload';
  if(this.setBarRow&&this.setBar)this.setBarRow.hidden=this.setBar.hidden;
 }
 async roundButtonAction(){
  if(this.historyBackHandler){this.historyBackHandler();return;}
  const reload=this.reloadHandler();if(!reload||this.reloading)return;
  this.reloading=true;this.syncRoundButton();
  try{await reload();}catch(e){this.showError(e);}finally{this.reloading=false;this.syncRoundButton?.();}
 }
 // Treasure reload: re-read the current source, then re-apply the named
 // set if one was applied, so the saved posture is reproduced from the
 // latest definition and data. Unsaved edits are discarded, exactly as
 // the document host's refresh discards them; a bare search query with
 // no set applied is kept and re-run.
 async reloadTreasure(){
  const source=this.source,root=this.treasureRoot||source,name=this.setDefinitions?.selectedName||null,query=name?null:this.input.value;
  await this.openTreasureSource(source,root);
  if(name)await this.selectSet({name});
  else if(query){this.input.value=query;this.search();}
 }
 // Breadcrumb = place. Segments with a handler are links; the rest is text.
 paintCrumb(parts){this.crumbParts=parts;this.crumb.replaceChildren();parts.forEach((part,i)=>{if(i)this.crumb.append(document.createTextNode(' › '));if(part.onclick){const b=make('button','frb-data-crumb-link',part.label);b.type='button';b.onclick=part.onclick;this.crumb.append(b);}else this.crumb.append(document.createTextNode(part.label));});}
 // One component, two operation modes. The eye state (which sections the
 // saved posture shows) is set-definition data; the mode itself is session
 // state and is never saved. Edit mode keeps eye-off sections ghosted and
 // editable and exposes every save/select/output control; view mode
 // removes eye-off sections and all save controls. The set bar (with the
 // mode buttons) stays visible in both modes and both hosts, so there is
 // always a way back. Hosts only supply ports; the mode decides capability.
 eyeButton(section,label){const b=make('button','frb-wls-eye-button');b.type='button';b.dataset.eyeSection=section;b.dataset.eyeLabel=label;b.onclick=()=>{this.sectionVisible={search:true,aggregate:true,graph:true,...this.sectionVisible};this.sectionVisible[section]=!this.sectionVisible[section];this.syncSectionVisibility();this.onRefresh?.();};return b;}
 setMode(mode){if(!['edit','view'].includes(mode)||this.mode===mode)return;this.mode=mode;this.syncSectionVisibility();this.syncListControls?.();if(this.resultGrid&&this.hits)this.drawRows();this.onRefresh?.();}
 effectiveSelectionMode(){return this.mode==='view'?'none':this.selectionMode;}
 // Capability follows the operation mode, not the host. The host only
 // supplies ports (definition/output request, adapter); edit mode exposes
 // every save/select/output control those ports support, view mode hides
 // them all and leaves only the saved posture plus the mode buttons.
 syncEditCapabilities(){
  const edit=this.mode!=='view',port=!!this.definitionRequest;
  for(const defs of [this.searchDefinitions,this.aggregation?.definitions,this.graphPanel?.definitions,this.setDefinitions])if(defs){defs.plus.hidden=defs.select.hidden=!(edit&&port);defs.plus.disabled=defs.select.disabled=!port;}
  if(this.setBar)this.setBar.hidden=!(port||this.setApplied);
  this.syncRoundButton?.();
  if(this.cols)this.cols.hidden=!(edit&&this.features?.columns&&this.outputPolicy?.columns);
  if(this.selectAllButton)this.selectAllButton.hidden=this.clearSelectionButton.hidden=!(edit&&this.selectionMode==='multiple');
  if(this.panel)this.panel.dataset.selectionMode=this.effectiveSelectionMode();
  this.outputControl?.update();this.aggregation?.sync?.();
 }
 syncSetBar(){this.syncEditCapabilities();}
 syncSectionVisibility(){
  if(!this.panel)return;const visible={search:true,aggregate:true,graph:true,...this.sectionVisible},view=this.mode==='view';
  this.panel.classList.toggle('frb-wls-mode-view',view);this.panel.classList.toggle('frb-wls-mode-edit',!view);
  for(const section of ['search','aggregate','graph']){
   this.panel.classList.toggle('frb-wls-hide-'+section,view&&!visible[section]);
   this.panel.classList.toggle('frb-wls-ghost-'+section,!view&&!visible[section]);
  }
  for(const b of this.panel.querySelectorAll?.('[data-eye-section]')||[]){
   const section=b.dataset.eyeSection,on=visible[section]!==false,label=(b.dataset.eyeLabel||section)+(on?'を表示中（クリックで非表示）':'は非表示（表示モードでは隠れます）');
   b.innerHTML=on?'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 22 12a13 13 0 0 1-2.2 2.8M6.6 6.9A12.6 12.6 0 0 0 2 12s3.5 6 10 6c1.5 0 2.9-.3 4.1-.8"/></svg>';b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(on));b.classList.toggle('frb-wls-eye-off',!on);
  }
  if(this.modeButtons)for(const [mode,b] of Object.entries(this.modeButtons)){const on=this.mode===mode;b.classList.toggle('frb-wls-mode-on',on);b.setAttribute('aria-pressed',String(on));}
  this.syncEditCapabilities?.();
 }
 loadDefinitionResponse(data){
  if(!Array.isArray(data?.search)||!Array.isArray(data?.aggregate))throw Error('定義一覧の応答形式が不正です。');
  this.searchDefinitions.load(data.search);this.definitionItems=data.aggregate;this.aggregation?.definitions.load(data.aggregate);
  this.graphPanel?.definitions.load(data.graph||[]);this.setDefinitions?.load(data.set||[]);
 }
 connectDefinitions(adapter,identity,registrationRef=null){
  const scope=JSON.stringify(identity),request=this.features.definitionPersistence?(this.hostDefinitionRequest||(adapter?.request?.bind(adapter))):null;
  this.outputRequest=this.hostOutputRequest||(adapter?.request?.bind(adapter));this.definitionScope=scope;this.definitionRequest=request;this.definitionRegistrationRef=registrationRef;this.definitionItems=[];this.definitionLoadError=null;this.resetNamedDefinitions();
  this.syncEditCapabilities?.();
  if(!request)return;
  return Promise.resolve().then(()=>request('explorer/definitions',{scope})).then(data=>{if(this.definitionScope!==scope||this.definitionRequest!==request)return;this.loadDefinitionResponse(data);if(!this.profile&&data.formats&&data.defaults){this.profile={formats:data.formats,defaults:data.defaults,fields:[]};if(this.valid)this.drawRows();}}).catch(e=>{if(this.definitionScope===scope&&this.definitionRequest===request)this.definitionLoadError=e.message;});
 }
 captureSet(){
  if((!this.valid||this.input.value!==this.lastQuery)&&!this.search())throw Error('抽出条件を確定してください。');
  const mode=this.aggregation?.session?'aggregate':'list';
  // The set owns a snapshot of the presentation state at save time, so
  // reopening it anywhere reproduces the saved situation even if a child
  // definition's own view state has since moved on. Sort belongs to the
  // set for the same reason; null records "explicitly no sort" so a
  // same-name re-save can also clear a previously saved sort.
  const visible=this.sectionVisible||{};const view={list_controls_expanded:!!this.listControlsExpanded,search_visible:visible.search!==false,...(mode==='aggregate'?{aggregate_definition_expanded:!!this.aggregation.session?.expanded,result_expanded:!this.graphPanel?.folded,graph_expanded:!!this.graphPanel?.expanded,graph_definition_expanded:!!this.graphPanel?.editing,aggregate_visible:visible.aggregate!==false,graph_visible:visible.graph!==false}:{})};
  const sort=this.sort&&typeof this.sort.field==='string'?{field:this.sort.field,desc:!!this.sort.desc}:null;
  return {name:this.setDefinitions.selectedName||'',initial_mode:mode,search:this.input.value.trim()?this.searchDefinitions.matchingName():null,aggregate:mode==='aggregate'?this.aggregation.definitions.matchingName():null,graph:mode==='aggregate'&&this.graphPanel.definition?this.graphPanel.definitions.matchingName():null,view,sort};
 }
 async selectSet(item){
  const scope=this.definitionScope,request=this.definitionRequest;if(!scope||!request)throw Error('定義の接続がありません。');
  const data=await request('explorer/definitions',{scope});if(scope!==this.definitionScope||request!==this.definitionRequest)return false;
  this.loadDefinitionResponse(data);const definition=this.setDefinitions.items.find(x=>x.name===item.name);if(!definition)throw Error('超わがままセット「'+item.name+'」が見つかりません。');
  const bound=data.set_sources?.find(x=>x.name===item.name)?.source_ref,current=this.definitionRegistrationRef;
  if(bound&&current&&['name','type','url','table'].some(k=>(bound[k]??null)!==(current[k]??null)))throw Error('このセットは宝箱の「'+bound.name+'」に登録されています。元のデータソースから選択してください。');
  const lookup=(kind,label)=>{if(definition[kind]==null)return null;const value=data[kind]?.find(x=>x.name===definition[kind]);if(!value)throw Error(label+'「'+definition[kind]+'」が見つかりません。');return value;};
  this.applyNamedSet({definition,search:lookup('search','抽出条件'),aggregate:lookup('aggregate','集計定義'),graph:lookup('graph','グラフ定義')});return true;
 }
 // Used by both asset authoring and future read-only hosts. Validate the
 // children and restore the previous explorer state if any application fails.
 applyNamedSet({definition,search,aggregate,graph}){
  const a=this.aggregation,gp=this.graphPanel,mode=definition?.initial_mode??'aggregate';
  if(!a||!gp||!definition||!['list','aggregate'].includes(mode)||mode==='aggregate'&&!aggregate||mode==='list'&&(aggregate||graph)||graph&&!aggregate)throw Error('セット定義の構成が不正です。');
  if(['search','aggregate','graph'].some((k,i)=>(definition[k]??null)!==([search,aggregate,graph][i]?.name??null)))throw Error('セット定義の参照先が一致しません。');
  const previous=a.capture(),stack=[...a.stack],graphState=gp.captureState(),previousVisible=this.sectionVisible?{...this.sectionVisible}:null,previousApplied=this.setApplied,names=[this.searchDefinitions,a.definitions,gp.definitions,this.setDefinitions].map(d=>d?.selectedName),previousControls=this.listControlsExpanded,previousSort=this.sort;
  if(previous.session)previous.session={...previous.session};
  try{
   if(mode==='list'&&a.session){const parent=a.session.parent;a.stack=[];a.restore(parent);}
   if(mode==='list'&&a.stack.length){a.stack=[];a.paint();}
   if(search){this.searchDefinitions.apply(search);this.searchDefinitions.selectedName=search.name;}
   else{this.completion.close();this.input.value='';if(!this.search())throw Error('全件表示に切り替えられません。');this.searchDefinitions.selectedName=null;}
   if(mode==='aggregate'){
    if(!a.session)a.enter();if(!a.session)throw Error('集計を開始できません。');
    a.applyDefinition(aggregate);a.definitions.selectedName=aggregate.name;
    if(graph){gp.applyDefinition(graph);gp.definitions.selectedName=graph.name;}
    else gp.clearDefinition();
   }else{a.definitions.selectedName=null;gp.clearDefinition();this.listControlsExpanded=false;}
   // Re-assert the saved presentation state last: intermediate search/sync
   // passes during child application must not reopen what was saved closed
   // (or close what was saved open). The set's own view snapshot wins;
   // older sets without one fall back to each child definition's view.
   const view=definition.view&&typeof definition.view==='object'?definition.view:{};
   const pick=(key,fallback)=>typeof view[key]==='boolean'?view[key]:fallback;
   this.listControlsExpanded=pick('list_controls_expanded',mode==='list'?false:this.listControlsExpanded);
   this.sectionVisible={search:pick('search_visible',true),aggregate:pick('aggregate_visible',true),graph:pick('graph_visible',true)};
   if(mode==='aggregate'&&a.session){
    a.session.expanded=pick('aggregate_definition_expanded',aggregate.view?.definition_expanded!==false);
    gp.folded=!pick('result_expanded',aggregate.view?.result_expanded!==false);
    if(graph){gp.expanded=pick('graph_expanded',graph.view?.expanded!==false);gp.editing=pick('graph_definition_expanded',graph.view?.definition_expanded===true);}
    a.paint?.();gp.sync?.();
   }
   // Sort is re-applied after everything else, for the same reason. Sets
   // saved before sort was recorded have no sort key and keep whatever
   // order application produced; an explicit null clears the sort. A
   // saved column that no longer exists is dropped silently.
   if(Object.hasOwn(definition,'sort')){
    const saved=definition.sort;
    this.sort=saved&&typeof saved.field==='string'&&typeof saved.desc==='boolean'&&this.fields?.some(f=>f.field===saved.field)?{field:saved.field,desc:saved.desc}:null;
    this.page=0;this.sortHits?.();this.drawRows?.();if(mode==='aggregate')gp.sync?.();
   }
   this.setApplied=true;this.syncSetBar?.();this.syncSectionVisibility?.();this.syncListControls?.();
   if(this.setDefinitions)this.setDefinitions.selectedName=definition.name;this.paintSetName(definition.name);this.setMessage('');
  }catch(e){
   a.stack=stack;a.restore(previous);gp.restoreState(graphState);this.listControlsExpanded=previousControls;this.sort=previousSort;if(previousVisible)this.sectionVisible=previousVisible;this.setApplied=previousApplied;this.syncSetBar?.();this.syncSectionVisibility?.();this.syncListControls?.();
   [this.searchDefinitions,a.definitions,gp.definitions,this.setDefinitions].forEach((d,i)=>{if(d)d.selectedName=names[i];});this.paintSetName(names[3]);throw e;
  }
 }
 // Presentation only: never replace field IDs, canonical captions, or search state.
 fieldCaption(f){return this.fieldNameMode==='field'?(f.rawCaption??f.caption):f.caption;}
 displayField(f){const caption=this.fieldCaption(f);return caption===f.caption?f:{...f,caption,label:f.caption};}
 setFieldNameMode(mode){if(!this.fieldNameMode||!['field','caption'].includes(mode))return;this.fieldNameMode=mode;this.completion.close();this.searchDefinitions.close();const scroll=[this.list.scrollLeft,this.list.scrollTop],columnsScroll=this.cols.querySelector('.frb-data-col-items')?.scrollTop||0;this.drawColumns();this.drawRows();this.aggregation?.paint();[this.list.scrollLeft,this.list.scrollTop]=scroll;const columns=this.cols.querySelector('.frb-data-col-items');if(columns)columns.scrollTop=columnsScroll;}
 applyProfile(snap,adapter){if(!snap.profile||!g.FRBExplorerViewDef)return;this.profile=snap.profile;this.profileAdapter=adapter;const store=g.FRBExplorerViewDef.presentationStore(this.profile,adapter,e=>{if(this.profile===snap.profile)this.showError(e);});const resolved=this.resultGrid.restoreColumns(store,this.fields,this.rows,g.FRBExplorerViewDef.measureFor(this.list));this.fields=resolved.fields;this.visibleFields=(this.visibleFields?this.visibleFields.map(f=>this.fields.find(x=>x.field===f.field)):this.fields).filter(f=>f.visible!==false);}
 displayValue(v,f){return this.profile?g.FRBExplorerViewDef.display(v,f,this.profile.formats):this.templateMode?formatCell(v,f):v===null?'null':toCell(v);}
 changePresentation(field,patch){const session=this.aggregation?.session;Object.assign(field,patch);if(session){session.presentation??=new Map();session.presentation.set(field.field,{...session.presentation.get(field.field),...patch});}else if(Object.hasOwn(patch,'format_ref')&&this.profile.fields.includes(field.field))g.FRBExplorerViewDef.presentationStore(this.profile,this.profileAdapter,e=>this.showError(e)).save('update',[{field:field.field,...patch}]).catch(()=>{});const scroll=[this.list.scrollLeft,this.list.scrollTop];this.drawRows();[this.list.scrollLeft,this.list.scrollTop]=scroll;}
 columnWidth(f){if(this.profile){if(f.width){const w=this.profile.defaults.grid.column_width;return Math.max(w.manual_minimum,Math.min(w.manual_maximum,Number(f.width)));}return g.FRBExplorerViewDef.width(f,this.rows,this.profile.formats,this.profile.defaults,g.FRBExplorerViewDef.measureFor(this.list));}if(this.templateMode)return Math.max(60,Math.min(1600,Number(f.width)||145));if(!this.surface)return f.type==='number'||f.type==='boolean'?100:145;const lengths=this.rows.slice(0,100).map(r=>{const v=r[f.field];return v&&typeof v==='object'?8:String(v??'').length;});return Math.max(55,Math.min(170,Math.max(this.fieldCaption(f).length,...lengths)*8+16));}
 drawNav(items,label,choose,back,stateKey='sources'){
  this.nav.replaceChildren();this.navStates??=new Map();const state=this.navStates.get(stateKey)||{query:'',current:null};this.navStates.set(stateKey,state);
  const section=make('div','frb-data-stage');section.append(make('small','',label));
  const search=make('input','frb-data-nav-search');search.type='text';search.autocomplete='off';search.placeholder=label+'を検索…';search.setAttribute('aria-label',label+'を検索');search.value=state.query;
  const count=make('small','frb-data-nav-count');count.setAttribute('aria-live','polite');const list=make('div','frb-data-choices');section.append(search,count,list);this.nav.append(section);
  const key=item=>String(item.id??item.label??item.name??'');
  const draw=()=>{list.replaceChildren();const q=search.value.toLocaleLowerCase();const matches=items.filter(item=>String(item.label||item.name||'').toLocaleLowerCase().includes(q));count.textContent=`${matches.length} / ${items.length} 件`;
   for(const item of matches){const b=make('button','',item.label||item.name);b.type='button';b.dataset.kexItem='1';b.dataset.navKey=key(item);b.append(make('span','','›'));b.onfocus=()=>{state.current=key(item);};b.onclick=()=>{state.current=key(item);choose(item);};list.append(b);}if(!matches.length)list.append(make('small','','候補なし'));};
  search.oninput=()=>{state.query=search.value;state.current=null;draw();};search.onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;const first=list.querySelector('button');if(e.key==='ArrowDown'){e.preventDefault();first?.focus();}else if(e.key==='Enter'){e.preventDefault();first?.click();}};
  if(back){const b=make('button','','‹ 戻る');b.onclick=back;section.append(b);}g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:back||(()=>search.focus())});draw();const previous=[...list.querySelectorAll('button')].find(b=>b.dataset.navKey===state.current);(previous||search).focus();}
 // Search and completion share the same source. The optional aggregation
 // controller supplies the raw scope, independently of the rendered columns.
 searchSource(){return this.aggregation?.session||{rows:this.rows,fields:this.fields};}
 search({draft=false}={}){clearTimeout(this.timer);this.lastQuery=this.input.value;try{const {rows,fields}=this.searchSource();const ast=g.StudioSmartSearch.parse(this.input.value,fields);const hits=rows.map((r,i)=>({r,i})).filter(x=>g.StudioSmartSearch.evaluate(x.r,ast));if(this.aggregation?.session){this.aggregation.rebuild(hits.map(x=>x.r));}else {this.hits=hits;const needed=evidenceFields(ast,fields,hits);for(const id of this.drillEvidence||[])needed.add(id);const base=this.baseVisibleFields||this.visibleFields||fields;this.visibleFields=[...base,...fields.filter(f=>needed.has(f.field)&&!base.some(b=>b.field===f.field))];}this.updateSearchInset?.();const ids=new Set(this.hits.map(x=>x.i));if(!this.templateMode||this.aggregation?.session)this.selected=new Set([...this.selected].filter(i=>ids.has(i)));this.sortHits();this.valid=true;this.setMessage('');}catch(e){
  // Completion inserts Field= before a value is chosen. Keep the last valid result
  // and selection during live input; explicit Enter/finish still validates strictly.
  if(draft&&e.code==='MISSING_VALUE'){this.valid=false;this.setMessage('');this.updateButtons();this.graphPanel?.sync();return false;}
  this.hits=[];if(!this.templateMode||this.aggregation?.session)this.selected.clear();this.valid=false;this.showError(e);
 }this.page=0;this.drawRows();return this.valid;}
 drawColumns(){this.cols.replaceChildren(make('strong','',this.copyMode?'コピーする項目':'取り込む項目'));const wrap=make('div','frb-data-col-items');for(const f of this.fields){const label=make('label');const c=make('input');c.type='checkbox';c.checked=this.columns.has(f.field);c.onchange=()=>{if(c.checked)this.columns.add(f.field);else this.columns.delete(f.field);this.updateButtons();};label.append(c,make('span','',this.fieldCaption(f)));if(!this.surface||this.fieldCaption(f)!==f.field)label.append(make('small','',f.field));wrap.append(label);}this.cols.append(wrap);}
 // Selection changes do not change the search result, page, or cell contents.
 updateCount(){const summary=this.aggregation?.session?`集計結果：${this.hits.length.toLocaleString()}件`:`${this.hits.length.toLocaleString()} / ${this.rows.length.toLocaleString()}件ヒット`;this.count.textContent=summary+(this.effectiveSelectionMode?.()==='none'?'':`　｜　${this.selected.size.toLocaleString()}件選択`);}
 refreshSelection(row){this.onRefresh?.();this.resultGrid.refreshSelection(row,this.selected);this.updateCount();this.updateButtons();}
 drawRows(){this.closeRowAction();this.onRefresh?.();this.updateCount();const pageSize=100,isJSON=this.descriptor?.type==='json'||!!this.descriptor?.direct||this.templateMode,fields=this.visibleFields||this.fields,profile=this.profile,session=this.aggregation?.session;
  const formats=profile?Object.entries(profile.formats.formats).map(([id,def])=>({id,caption:def.caption||id})):null;
  const limits=profile?.defaults.grid.column_width,store=profile?g.FRBExplorerViewDef.presentationStore(profile,this.profileAdapter,e=>{if(this.profile===profile)this.showError(e);}):null;
  const persist=!!(store?.enabled&&!session);
  const columns=fields.map(f=>({id:f.field,caption:this.fieldCaption(f),width:this.columnWidth(f),numeric:!!((this.templateMode||profile)&&f.type==='number'),align:profile?f.align:undefined,sortable:!!(profile||this.templateMode||session),formats,format:profile?g.FRBValueFormatter.resolve(profile.formats,{explicit:f.format_ref,type:f.format_type||f.type}).id:undefined,resize:limits?{min:limits.manual_minimum,max:limits.manual_maximum}:null,persist:!!profile?.fields.includes(f.field)}));
  const byId=new Map(fields.map(f=>[f.field,f])),barDomains=new Map();if(isJSON&&profile){for(const f of fields){const def=g.FRBValueFormatter.resolve(profile.formats,{explicit:f.format_ref,type:f.format_type||f.type}).definition;if(def.kind==='number'&&def.data_bar===true)barDomains.set(f.field,g.FRBValueFormatter.dataBarDomain(this.hits.map(({r})=>r[f.field])));}}
  const rows=this.hits.map(({r,i})=>({id:i,values:r}));
  this.resultGrid.render({columns,rows,pageRows:rows.slice(this.page*pageSize,(this.page+1)*pageSize),selected:this.selected,selectionMode:this.effectiveSelectionMode?this.effectiveSelectionMode():this.selectionMode,table:!!isJSON,sort:this.sort?{id:this.sort.field,desc:this.sort.desc}:null,columnWidthPersistence:persist,saveWidth:persist?(id,width)=>store.save('update',[{field:id,width}]):undefined,
   onWidth:(id,width)=>this.changePresentation(byId.get(id),{width}),onFormat:(id,format)=>this.changePresentation(byId.get(id),{format_ref:format}),onSort:id=>{this.sort={field:id,desc:this.sort?.field===id?!this.sort.desc:false};this.sortHits();this.page=0;this.drawRows();},onDrill:this.drill?(id,field,el)=>this.drill?.(id,field,el):null,
   cell:({id,values:r},c)=>{const f=byId.get(c.id),raw=r[f.field],nested=!this.templateMode&&raw!==null&&typeof raw==='object',value=nested?(Array.isArray(raw)?raw.length+'件':Object.keys(raw).length+'項目')+' ›':profile?this.displayValue(raw,f):this.templateMode?formatCell(raw,f):Object.hasOwn(r,f.field)&&raw===null?'null':toCell(raw),domain=barDomains.get(f.field);return {text:value,title:nested?'この項目を探索':value,bar:domain&&g.FRBValueFormatter.dataBarRange(raw,domain),action:nested?el=>this.drill?.(id,f.field,el):null,disabled:nested&&Array.isArray(raw)&&!raw.length};},
   listText:({values:r})=>[toCell(r.name??r[this.fields[0]?.field]),toCell(r.directory??r[this.fields[1]?.field]),toCell(r.extension??'')],total:this.aggregation?.totalPresentation(fields)});
  this.pager.replaceChildren();const previous=make('button','','‹ 前へ'),next=make('button','','次へ ›');previous.disabled=this.page===0;next.disabled=(this.page+1)*pageSize>=this.hits.length;previous.onclick=()=>{this.page--;this.drawRows();};next.onclick=()=>{this.page++;this.drawRows();};this.pager.append(previous,make('small','',`${this.hits.length?this.page+1:0} / ${Math.ceil(this.hits.length/pageSize)} ページ`),next);this.pager.hidden=this.hits.length<=pageSize;this.updateButtons();this.graphPanel?.sync();this.syncListControls();}

 setOutputPolicy(policy){this.outputPolicy={...policy};if(this.syncEditCapabilities)this.syncEditCapabilities();else{this.cols.hidden=!this.features.columns||!policy.columns;this.outputControl?.update();}}
 outputSelection(){const policy=this.outputPolicy,fields=(policy.template?(this.visibleFields||this.fields):this.fields.filter(f=>this.columns.has(f.field))).map(f=>this.displayField(f));let selected=this.hits.filter(h=>this.selected.has(h.i));if(policy.template){selected=this.rows.map((r,i)=>({r,i})).filter(h=>this.selected.has(h.i));if(this.sort){const f=this.fields.find(f=>f.field===this.sort.field);if(f)selected.sort((a,b)=>compareValue(a.r[f.field],b.r[f.field],f.type,this.sort.desc)||a.i-b.i);}}const rows=selected.map(h=>h.r);return {fields,rows};}
 outputContext(selection){const {fields,rows}=selection,n=rows.length,c=fields.length,valid=this.valid&&n>0&&n<=500;return {legacyTemplate:!!(valid&&this.outputPolicy.template&&this.source?.output_template),tableAllowed:!!(valid&&c&&n*c<=5000),valueAllowed:!!(valid&&this.outputPolicy.value&&n===1&&c===1),rawOutputAllowed:!!(valid&&!this.aggregation?.session),textFields:valid?this.fields.filter(f=>rows.every(r=>typeof r[f.field]==='string'&&r[f.field].trim())).map(f=>f.field):[]};}
 updateButtons(){this.outputControl.update();this.aggregation?.sync();}
 // Compatibility entry point for existing callers. New output methods use one dispatcher.
 finish(kind){const id={template:'legacy_template',table:'markdown_table',value:'single_value'}[kind];if(id)return this.outputControl.run(id);}
 close(notify=true){this.resetNamedDefinitions();this.outputControl.close(false);this.searchDefinitions.close();this.aggregation?.reset();this.definitionScope=null;this.definitionRequest=null;this.definitionRegistrationRef=null;this.closeRowAction();this.generation++;this.searchHelp?.close();this.completion.close();clearTimeout(this.timer);if(this.airgrid){const a=this.airgrid;this.airgrid=null;a.destroy();}if(!this.surface&&this.dialog.open)this.dialog.close();if(this.surface){this.completion.destroy?.();this.searchObserver?.disconnect();}this.rows=[];this.fields=[];this.hits=[];this.selected.clear();this.resultGrid.reset();this.jsonRoot=undefined;this.jsonTrail=[];this.nav.replaceChildren();if(notify)this.onClose?.();}
}
// Public standard name; keep the existing API as an alias (one implementation).
g.FRBWagamamaListSet=g.FRBDataExplorer={DataExplorer,ListSet:DataExplorer,toCell,compareValue,renderTemplate,copyResult,copyPreview,rowPreviewData,NamedDefinitions,sameDefinition,evidenceFields,rowActionHandlers:new Map(),serial:0};
g.FRBDataExplorer.rowActionHandlers.set('row.copy',{enabled:({grid})=>!!g.FRBPopupUI&&grid.fields.length>0,run:({grid,row})=>g.FRBPopupUI.copyText(copyResult({kind:'table',fields:grid.fields.filter(f=>grid.columns.has(f.field)).map(f=>grid.displayField(f)),rows:[row]}))});
})(window);
