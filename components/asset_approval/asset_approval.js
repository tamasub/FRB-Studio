(function(g){'use strict';
// AssetApproval: a common component that shows an asset definition table
// for human approval inside an operable Forger document. It is not an
// approval program of its own: the document declares actions:["asset.approve"]
// and the common Forger action mechanism performs the write. This component
// only renders what the host hands over (formatDefinitions, 憲法20条) and
// never reads files itself. Approval is a Boolean item shown with the
// boolean_box toggle (control:toggle): OFF=未承認, ON=承認済み. The document
// records only true/false; the toggle flip is the trigger that asks the
// host (runAction port) to run the common Forger action asset.approve,
// which writes the approval record into the asset. Turning OFF revokes.
// AI never sets approval (憲法承認ポリシー).
//
// The table is generated from the asset every time, never hand-written:
// 形式ID / 名前 / パラメータ要約 / 実例プレビュー (converted by
// FRBValueFormatter, the same code that renders real values).
//
// Approval covers the whole asset (承認単位は厳格にしない). The approval
// record carries a content hash of the asset meaning; if the content
// changes afterwards the state reads 未承認 again, even before anyone
// rewrites the record.
const SAMPLES={
 raw:'tamasub',number:130000000,date:'2026-12-20',
 datetime:'2026-12-20T14:54:00+09:00',time:'14:54:00',duration_hms:3725};
const sampleFor=def=>{
 if(def.kind==='number'&&(def.divisor===3600||def.divisor===60))return 5400;
 if(def.kind==='number'&&def.suffix===' s')return 3725.5;
 if(def.kind==='number'&&def.scale===100)return 0.1234;
 if(def.kind==='number'&&def.divisor===1000)return 267800;
 return SAMPLES[def.kind]??130000000;
};
const PARAM_KEYS=['kind','digits','grouping','divisor','scale','suffix','fixed','data_bar','time_zone'];
const paramSummary=def=>PARAM_KEYS.filter(k=>def[k]!==undefined)
 .map(k=>k+'='+(typeof def[k]==='boolean'?(def[k]?'true':'false'):String(def[k]))).join(' ');
function rows(asset,formatter=g.FRBValueFormatter){
 // Table conversion is partly per asset shape: format definitions show
 // real previews, rule assets (憲法) show the articles. The approval
 // mechanism around the table is common.
 if(Array.isArray(asset?.rules))
  return asset.rules.map(rule=>({
   id:'第'+(rule.no??'')+'条',caption:rule.title||'',
   params:rule.category||'',sample:'',
   preview:rule.summary||''}));
 const formats=asset?.formats&&typeof asset.formats==='object'?asset.formats:{};
 return Object.values(formats).map(def=>({
  id:def.id||'',caption:def.caption||'',params:paramSummary(def),
  sample:sampleFor(def),
  preview:formatter?formatter.format(sampleFor(def),def):String(sampleFor(def))}));
}
const tableHeaders=asset=>Array.isArray(asset?.rules)
 ?['条文','名前','カテゴリ','要約']:['形式ID','名前','パラメータ','実例プレビュー'];
// Automatic update history (Date/User/Field/Before/After/Note), recorded
// by the common JSON update routine. Note is an optional remark.
function historyRows(asset,extra=[]){
 const history=Array.isArray(asset?.update_history)?asset.update_history:[];
 return [...history,...extra].map(e=>[e.date||'',e.user||'',e.field||'',
  e.before??'',e.after??'',e.note||'']);
}
// The row the common JSON update routine records for a toggle flip.
// Shown immediately on action success, before any reload; the asset's
// own update_history is the authority after reload (same row, once).
function historyEntryFor(approved,prev,user='',date=new Date().toISOString()){
 return {date,user,field:'approval',
  before:prev?'承認済み':'未承認',after:approved?'承認済み':'未承認',
  note:approved?'承認':'承認取り消し'};
}
// Canonical form of the asset meaning: everything except approval records.
// Key order is normalised so the hash is stable across rewrites. The
// approve action (FRB_Launch/src/assets/approve.py) computes the same
// canonical JSON and SHA-256.
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object'){
  const out={};
  for(const key of Object.keys(value).sort()){
   if(key==='approval'||key==='update_policy'||key==='update_history')continue;
   out[key]=canonical(value[key]);
  }
  return out;
 }
 return value;
}
const canonicalJson=asset=>JSON.stringify(canonical(asset));
async function contentHash(asset){
 const bytes=new TextEncoder().encode(canonicalJson(asset));
 const digest=await g.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
// hash is the current content hash, or null when it could not be computed.
function approvalState(asset,hash){
 const approval=asset?.approval||{};
 if(approval.status!=='承認済み'||!approval.approved_by)
  return {approved:false,label:'未承認'};
 if(approval.content_hash&&hash&&approval.content_hash!==hash)
  return {approved:false,label:'未承認（承認後に内容が変わっています）',changed:true};
 return {approved:true,by:approval.approved_by,at:approval.approved_at||'',
  label:'承認済み：'+approval.approved_by+(approval.approved_at?'（'+approval.approved_at+'）':'')};
}
function mount(host,{spec,value,readOnly=false,onChange,onError,onSettings,sourceButtons=[],formatDefinitions,assetDefinitions,runAction}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-asset-approval','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');
 const label=make('label');label.className='frb-asset-approval-label';
 label.textContent=spec.caption||'資産承認';
 const toggleHost=make('div');toggleHost.className='frb-asset-approval-toggle';
 const state=make('div');state.className='frb-asset-approval-state';
 const table=make('table');table.className='frb-asset-approval-table';
 const historyLabel=make('div');historyLabel.className='frb-asset-approval-history-label';historyLabel.textContent='更新履歴';
 const historyTable=make('table');historyTable.className='frb-asset-approval-table frb-asset-approval-history';
 host.append(label,toggleHost,state,table,historyLabel,historyTable);
 let current=spec,dead=false,dialog=null,toggle=null;
 // The asset is the authority, not the document value: if the content
 // changed after approval the toggle reads OFF even when the document
 // still records true. getValue follows the asset, so the next save
 // writes the corrected false.
 let approved=false;const localHistory=[];
 const setToggle=v=>{approved=v===true;toggle?.setValue?.(approved);};
 const paintState=v=>{
  state.textContent=v?'承認済み':'未承認';
  state.dataset.approved=String(v===true);
 };
 const flip=next=>{
  const prev=approved;
  approved=next===true;
  paintState(approved);
  onChange?.(approved);
  if(typeof runAction!=='function'){
   approved=prev;paintState(prev);toggle?.setValue?.(prev);onChange?.(prev);
   onError?.('承認アクションを実行できません（Launchから開いてください）');
   return;
  }
  // The asset is the authority: if the action fails, the toggle and the
  // state label return to the asset-side state instead of staying flipped.
  runAction('asset.approve',result=>{
   if(result?.success){paintState(approved);
    localHistory.push(historyEntryFor(approved,prev,current.approver||''));
    render();return;}
   approved=prev;paintState(prev);toggle?.setValue?.(prev);onChange?.(prev);
  });
 };
 const mountToggle=()=>{
  toggle?.destroy?.();toggleHost.replaceChildren();toggle=null;
  const spec2={caption:'承認',field:'approved',control:'toggle',
   true_label:'承認済み',false_label:'未承認'};
  if(g.FRBBooleanBox?.mount){
   toggle=g.FRBBooleanBox.mount(toggleHost,{spec:spec2,value:approved,
    readOnly,onChange:flip,onError});
  }else{
   const button=make('button');button.type='button';
   button.className='frb-boolean-toggle';button.setAttribute('role','switch');
   const knob=make('span');knob.className='frb-boolean-knob';button.append(knob);
   const text=make('span');text.className='frb-boolean-state';
   const paint=()=>{button.setAttribute('aria-checked',String(approved));
    text.textContent=approved?'承認済み':'未承認';button.disabled=readOnly;};
   button.onclick=e=>{e.stopPropagation();if(!readOnly){flip(!approved);paint();}};
   toggleHost.append(button,text);paint();
   toggle={setValue:v=>{approved=v===true;paint();},destroy:()=>{}};
  }
 };
 const render=()=>{
  label.textContent=current.caption||'資産承認';
  const asset=assetDefinitions??formatDefinitions?.common??formatDefinitions;
  table.replaceChildren();
  if(!asset?.formats&&!Array.isArray(asset?.rules)){
   state.textContent='資産定義を受け取れていません（未承認として扱います）';
   state.dataset.approved='false';setToggle(false);return;
  }
  const head=make('tr');
  for(const text of tableHeaders(asset)){
   const th=make('th');th.textContent=text;head.append(th);
  }
  table.append(head);
  for(const row of rows(asset)){
   const tr=make('tr');
   for(const text of [row.id,row.caption,row.params,row.sample===''?row.preview:row.sample+' → '+row.preview]){
    const td=make('td');td.textContent=text;tr.append(td);
   }
   table.append(tr);
  }
  historyTable.replaceChildren();
  const hHead=make('tr');
  for(const text of ['Date','User','Field','Before','After','Note']){
   const th=make('th');th.textContent=text;hHead.append(th);
  }
  historyTable.append(hHead);
  if(!historyRows(asset,localHistory).length){
   const tr=make('tr'),td=make('td');td.colSpan=6;
   td.textContent='まだ履歴はありません（トグル操作で自動記録されます）';
   tr.append(td);historyTable.append(tr);
  }
  for(const cells of historyRows(asset,localHistory)){
   const tr=make('tr');
   for(const text of cells){const td=make('td');td.textContent=text;tr.append(td);}
   historyTable.append(tr);
  }
  const show=hash=>{
   if(dead)return;
   // After a successful flip the host-supplied asset is stale until
   // reload; the toggle state just written is the authority meanwhile.
   if(localHistory.length){paintState(approved);setToggle(approved);return;}
   const s=approvalState(asset,hash);
   state.textContent=s.label;state.dataset.approved=String(s.approved);
   setToggle(s.approved);
  };
  show(null);
  if(g.crypto?.subtle)contentHash(asset).then(show).catch(()=>{});
 };
 mountToggle();render();
 const controls=g.FRBMarkdownCore?.componentControls?.(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='AssetApproval — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,next=>{current=next;render();})||null);};
 if(controls){onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);}
 return {updateSpec:next=>{current=next;render();},
  setReadOnly:()=>{},getValue:()=>approved,
  setValue:v=>setToggle(v),
  checkValidity:()=>true,focus:()=>toggle?.focus?.(),commit:()=>{},
  destroy:()=>{dead=true;toggle?.destroy?.();dialog?.open&&dialog.close();}};
}
g.FRBAssetApproval={mount,rows,tableHeaders,historyRows,historyEntryFor,canonical,canonicalJson,contentHash,approvalState,sampleFor,paramSummary};
g.FRBFieldRegistry.register({
 type:'asset-approval',fence:'asset-approval',label:'資産承認',
 defaultField:'approved',defaults:{caption:'資産承認'},
 layout:{lineMode:'multi_line',defaultSize:'M',resizable:{width:true,height:false}},
 defaultValidationType:'studio.boolean.standard',
 defaultConstraintOverrides:{nullable:false},
 emptyValue:false,valueKind:'boolean',propertyDefinitions:[],mount});
})(globalThis);
