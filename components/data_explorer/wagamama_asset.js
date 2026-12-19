/* Read-only Logos capability for named Wagamama assets. No general command
 * dispatch or mutation is reachable from a document preview. */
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
 const refresh=make('button','↻','frb-logos-set-refresh');refresh.type='button';refresh.title='最新の定義とデータで更新';refresh.setAttribute('aria-label',refresh.title);
 const status=make('div',undefined,'frb-logos-set-status');status.setAttribute('role','status');const surface=make('div',undefined,'frb-data-explorer frb-logos-set-surface');host.append(status,surface,refresh);
 let grid=null,serial=0,disposed=false,started=false;
 const clear=()=>{grid?.close(false);grid=null;surface.replaceChildren();};
 const update=()=>{onResize();};
 async function load(){
  if(disposed)return;started=true;const version=++serial;refresh.disabled=true;clear();status.textContent='定義とデータを取得中…';status.setAttribute('role','status');update();
  try{
   const name=parse(expression);host.setAttribute('aria-label',name);refresh.title='最新の定義とデータで更新：'+name;
   const resolved=await request('explorer/sets',{name});if(disposed||serial!==version)return;
   const adapter=registry.get('treasure'),snap=await adapter.snapshot(resolved.source);if(disposed||serial!==version)return;
   const source=resolved.source,identity=snap.profile?.viewDef?.source||{type:source.type||'treasure',source:source.url||source.name,table:source.table||null};
   if(JSON.stringify(identity)!==resolved.scope)throw Error('セット定義と現在のデータソースが一致しません。');
   // No definition transport or ViewDef persistence adapter is supplied:
   // temporary edits only, never write the source asset or original data.
   const current=new g.FRBWagamamaListSet.ListSet(registry,{surface,selectionMode:'none',compactListControls:true,features:{definitionPersistence:false,output:false,columns:false},onRefresh:update});
   grid=current;current.mountArray(snap,null,{type:source.type==='sqlite_table'?'sqlite':'json',defaultColumns:snap.visibleFields?.map(f=>f.field),definitionScope:identity});if(!current.profile&&resolved.formats&&resolved.defaults)current.profile={formats:resolved.formats,defaults:resolved.defaults,fields:[]};current.applyNamedSet(resolved);
   status.textContent='';update();
  }catch(e){if(!disposed&&serial===version){clear();status.textContent=e.message||String(e);status.setAttribute('role','alert');update();}}
  finally{if(!disposed&&serial===version)refresh.disabled=false;}
 }
 refresh.addEventListener('mousedown',e=>e.stopPropagation());refresh.onclick=e=>{e.stopPropagation();load();};
 // Observe individual widgets, so long documents do not launch every query.
 const Observer=d.defaultView.IntersectionObserver;
 const observer=Observer?new Observer(entries=>{if(!started&&entries.some(e=>e.isIntersecting)){observer.disconnect();load();}},{rootMargin:'120px'}):null;
 if(observer)observer.observe(host);else queueMicrotask(()=>{if(!started)load();});
 const Resize=d.defaultView.ResizeObserver,resize=Resize?new Resize(update):null;resize?.observe(host);
 return {refresh:load,destroy(){disposed=true;serial++;observer?.disconnect();resize?.disconnect();clear();refresh.onclick=null;host.replaceChildren();}};
}
g.FRBLogosWagamama=Object.freeze({command,parse,format,nameToken,mount});
})(window);
