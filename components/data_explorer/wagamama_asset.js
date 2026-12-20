/* Logos capability for named Wagamama assets. No general command dispatch
 * is reachable from a document preview; definition save/select goes only
 * through the same explorer/definitions port the treasure box uses, and
 * only while the component is in edit mode. */
(function(g){'use strict';
const command='超わがままセット';
function nameToken(name){return /[()（）"\r\n]/u.test(name)||name!==name.trim()?JSON.stringify(name):name;}
function format(name){return command+'('+nameToken(name)+')';}
function parse(raw){
 const match=/^\s*超わがままセット\s*[(（]([\s\S]*)[)）]\s*$/u.exec(raw);if(!match||/[\r\n]/.test(raw))throw Error('対応するLogos記述は 超わがままセット(名前) です。');
 const token=match[1].trim();let name=token;
 if(token.startsWith('"')){try{name=JSON.parse(token);}catch{throw Error('セット名の引用符を確認してください。');}}
 else if(/[()（）"]/u.test(token))throw Error('セット名に括弧を含む場合は二重引用符で囲んでください。');
 if(typeof name!=='string'||!name.trim()||name.length>120)throw Error('超わがままセット名を指定してください。');return name.trim();
}
function mount(host,{expression,registry,request,onResize=()=>{}}){
 const d=host.ownerDocument,make=(tag,text,cls)=>{const n=d.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 host.classList.add('frb-logos-set-content');host.setAttribute('role','group');
 const status=make('div',undefined,'frb-logos-set-status');status.setAttribute('role','status');const surface=make('div',undefined,'frb-data-explorer frb-logos-set-surface');host.append(status,surface);
 let grid=null,serial=0,disposed=false,started=false;
 const clear=()=>{grid?.close(false);grid=null;surface.replaceChildren();};
 const update=()=>{onResize();};
 async function load(){
  if(disposed)return;started=true;const version=++serial;clear();status.textContent='定義とデータを取得中…';status.setAttribute('role','status');update();
  try{
   const name=parse(expression);host.setAttribute('aria-label',name);
   const resolved=await request('explorer/sets',{name});if(disposed||serial!==version)return;
   const adapter=registry.get('treasure'),snap=await adapter.snapshot(resolved.source);if(disposed||serial!==version)return;
   const source=resolved.source,identity=snap.profile?.viewDef?.source||{type:source.type||'treasure',source:source.url||source.name,table:source.table||null};
   if(JSON.stringify(identity)!==resolved.scope)throw Error('セット定義と現在のデータソースが一致しません。');
   // The host supplies the same ports as the treasure box (definition and
   // output request, treasure adapter for ViewDef persistence); the
   // component's operation mode decides capability. View mode (the
   // default here) shows only the saved posture; edit mode can register,
   // select and save search/aggregate/graph/set definitions, choose
   // output columns and copy output, exactly as in the treasure box.
   const current=new g.FRBWagamamaListSet.ListSet(registry,{surface,selectionMode:'multiple',copyMode:true,compactListControls:true,initialMode:'view',definitionRequest:request,outputRequest:request,onRefresh:update,onReload:load});
   grid=current;current.mountArray(snap,null,{type:source.type==='sqlite_table'?'sqlite':'json',defaultColumns:snap.visibleFields?.map(f=>f.field),profileAdapter:adapter,definitionScope:identity,registrationRef:resolved.source_ref||source.registration_ref||null,source});if(!current.profile&&resolved.formats&&resolved.defaults)current.profile={formats:resolved.formats,defaults:resolved.defaults,fields:[]};current.applyNamedSet(resolved);
   status.textContent='';update();
  }catch(e){if(!disposed&&serial===version){clear();status.textContent=(e.message||String(e))+'（クリックで再試行）';status.setAttribute('role','alert');status.title='最新の定義とデータで更新';update();}}
 }
 // Reload lives in the component's round button (left of the set title);
 // the status line only offers retry when loading itself failed and the
 // component (with its round button) is not on screen.
 status.addEventListener('mousedown',e=>e.stopPropagation());status.onclick=e=>{e.stopPropagation();if(status.getAttribute('role')==='alert')load();};
 // Observe individual widgets, so long documents do not launch every query.
 const Observer=d.defaultView.IntersectionObserver;
 const observer=Observer?new Observer(entries=>{if(!started&&entries.some(e=>e.isIntersecting)){observer.disconnect();load();}},{rootMargin:'120px'}):null;
 if(observer)observer.observe(host);else queueMicrotask(()=>{if(!started)load();});
 const Resize=d.defaultView.ResizeObserver,resize=Resize?new Resize(update):null;resize?.observe(host);
 return {refresh:load,destroy(){disposed=true;serial++;observer?.disconnect();resize?.disconnect();clear();status.onclick=null;host.replaceChildren();}};
}
g.FRBLogosWagamama=Object.freeze({command,parse,format,nameToken,mount});
})(window);
