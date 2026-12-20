// Named reusable intent, stored separately from source data and ViewDef.
import path from 'node:path';
import {normalizeTreasureSourceRef,resolveTreasureSetSource} from './treasure_box.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile,rename,unlink,link} from 'node:fs/promises';
const hash=value=>createHash('sha256').update(value).digest('hex');
const read=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
const str=(x,max)=>typeof x==='string'&&x.length<=max&&x.length>0;
const kinds=['search','aggregate','graph','set'];
// The repository location is owned here, never by a UI component.
export const wagamamaRoot=({userRoot})=>path.join(path.dirname(userRoot),'UserData','WagamamaListSet');
function nameOf(name){if(!str(name,120)||!name.trim())throw Error('定義名称が不正です');return name.trim();}
function sortOf(value){if(value===undefined)return undefined;if(value===null)return null;if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['field','desc'].includes(k))||!str(value.field,512)||typeof value.desc!=='boolean')throw Error('ソート指定が不正です');return {field:value.field,desc:value.desc};}
function viewOf(value,keys){if(value===undefined)return undefined;if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)||typeof value[k]!=='boolean'))throw Error('展開状態が不正です');return Object.fromEntries(keys.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));}
function normalize(kind,d){
 if(!d||!str(d.name,120)||!d.name.trim())throw Error('定義名称が不正です');
 const name=d.name.trim();
 if(kind==='graph'){
  if(!['line','bar'].includes(d.type)||!str(d.x,512)||!Array.isArray(d.y)||!d.y.length||d.y.length>65||d.y.some(y=>!str(y,512)||y===d.x)||new Set(d.y).size!==d.y.length||typeof d.title!=='string'||d.title.length>1024)throw Error('グラフ定義が不正です');
  const view=viewOf(d.view,['expanded','definition_expanded']);
  return {name,type:d.type,x:d.x,y:d.y,title:d.title,...(view===undefined?{}:{view})};
 }
 if(kind==='set'){
  const view=viewOf(d.view,['list_controls_expanded','aggregate_definition_expanded','result_expanded','graph_expanded','graph_definition_expanded','search_visible','aggregate_visible','graph_visible']);
  const sort=sortOf(d.sort);
  // Old assets had all three references and no mode. Preserve their shape.
  if(d.initial_mode===undefined)return {name,search:nameOf(d.search),aggregate:nameOf(d.aggregate),graph:nameOf(d.graph),...(view===undefined?{}:{view}),...(sort===undefined?{}:{sort})};
  const mode=d.initial_mode;if(!['list','aggregate'].includes(mode))throw Error('初期表示モードが不正です');
  const optionalName=v=>v==null?null:nameOf(v),search=optionalName(d.search),aggregate=optionalName(d.aggregate),graph=optionalName(d.graph);
  if(graph&&!aggregate)throw Error('グラフ定義には集計定義が必要です');
  if(mode==='list'&&(aggregate||graph))throw Error('一覧モードには集計・グラフ定義を指定できません');
  if(mode==='aggregate'&&!aggregate)throw Error('集計モードには集計定義が必要です');
  return {name,initial_mode:mode,search,aggregate,graph,...(view===undefined?{}:{view}),...(sort===undefined?{}:{sort})};
 }
 if(kind==='search'){if(!str(d.query,8192)||!d.query.trim())throw Error('検索条件が不正です');return {name,query:d.query};}
 if(kind!=='aggregate'||!Array.isArray(d.dimensions)||d.dimensions.length>64||d.dimensions.some(x=>!str(x,512))||new Set(d.dimensions).size!==d.dimensions.length||!Array.isArray(d.metrics)||!d.metrics.length||d.metrics.length>65)throw Error('集計定義が不正です');
 const seen=new Set(),outputs=new Set();const metrics=d.metrics.map(m=>{if(!m||!['count','sum'].includes(m.operator)||!str(m.as,512)||outputs.has(m.as)||m.operator==='sum'&&!str(m.field,512))throw Error('集計対象が不正です');const key=m.operator==='count'?null:m.field;if(seen.has(key))throw Error('集計対象が重複しています');seen.add(key);outputs.add(m.as);return {operator:m.operator,...(key===null?{}:{field:key}),as:m.as};});
 if(!d.formats||typeof d.formats!=='object'||Array.isArray(d.formats)||Object.keys(d.formats).length>129)throw Error('表示形式が不正です');
 const columns=new Set([...d.dimensions,...outputs]);const formats=Object.fromEntries(Object.entries(d.formats).map(([k,v])=>{if(!columns.has(k)||!str(v,120))throw Error('表示形式が不正です');return [k,v];}));
 if(d.show_total!==undefined&&typeof d.show_total!=='boolean')throw Error('合計行の指定が不正です');
 const view=viewOf(d.view,['definition_expanded','result_expanded']);
 return {name,dimensions:d.dimensions,metrics,formats,...(d.show_total?{show_total:true}:{}),...(view===undefined?{}:{view})};
}
// Set names are global across scopes. A scope is registration metadata,
// not a copy of any child definition. New names use an exclusive link so a
// competing creator cannot silently replace a different source's asset.
const setFile=(root,name)=>path.join(root,'_sets',hash(nameOf(name))+'.json');
const optionalRead=async file=>{try{return await read(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
async function atomicWrite(file,value,exclusive=false){
 await mkdir(path.dirname(file),{recursive:true});
 const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
 try{await writeFile(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});if(exclusive)await link(temp,file);else await rename(temp,file);}
 finally{await unlink(temp).catch(()=>{});}
}
async function listSetRecords(root){
 let names;try{names=await readdir(path.join(root,'_sets'));}catch(e){if(e.code==='ENOENT')return [];throw e;}
 return Promise.all(names.filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(async n=>{
  const item=await read(path.join(root,'_sets',n));
  if(!str(item?.scope,16384)||hash(nameOf(item.definition?.name))+'.json'!==n)throw Error('セット定義の登録情報が不正です');
  return {scope:item.scope,definition:normalize('set',item.definition),...(item.source_ref===undefined?{}:{source_ref:normalizeTreasureSourceRef(item.source_ref)})};
 }));
}
async function child(root,scope,kind,name){
 const value=await optionalRead(path.join(root,hash(scope),kind,hash(name)+'.json'));
 if(!value)throw Error(({search:'抽出条件',aggregate:'集計定義',graph:'グラフ定義'})[kind]+'「'+name+'」が見つかりません');
 const normalized=normalize(kind,value);if(normalized.name!==name)throw Error('定義名称が一致しません: '+name);return normalized;
}
export async function listWagamamaSets(args){return (await listSetRecords(wagamamaRoot(args))).map(r=>({name:r.definition.name,scope:r.scope})).sort((a,b)=>a.name.localeCompare(b.name,'ja'));}
export async function resolveWagamamaSet(args,name){
 const root=wagamamaRoot(args),record=await optionalRead(setFile(root,name));
 if(!record)throw Error('超わがままセット「'+name+'」が見つかりません');
 const definition=normalize('set',record.definition);if(definition.name!==nameOf(name)||!str(record.scope,16384))throw Error('セット定義の登録情報が不正です');
 const [search,aggregate,graph]=await Promise.all(['search','aggregate','graph'].map(kind=>definition[kind]==null?null:child(root,record.scope,kind,definition[kind])));
 return {scope:record.scope,definition,search,aggregate,graph,...(record.source_ref===undefined?{}:{source_ref:normalizeTreasureSourceRef(record.source_ref)})};
}
export async function wagamamaDefinitions(args,scope,body){
 if(!str(scope,16384))throw Error('定義の対象が不正です');
 const {systemRoot}=args,base=wagamamaRoot(args),root=path.join(base,hash(scope));
 if(body!==undefined){
  const {kind,definition,action='save',name}=body||{};if(!kinds.includes(kind))throw Error('定義種別が不正です');
  if(kind==='set'){
   const value=action==='save'?normalize(kind,definition):null, file=setFile(base,value?.name??name);
   const existing=await optionalRead(file);
   if(existing&&existing.scope!==scope)throw Error('同名の超わがままセットが別のデータソースにあります');
   if(action==='delete'){if(existing)await unlink(file);}
   else if(action==='save'){
    await Promise.all(['search','aggregate','graph'].filter(k=>value[k]!=null).map(k=>child(base,scope,k,value[k])));
    // Preserve legacy assets without a reference; an explicit same-name save
    // from Treasure Box binds them without changing any of the three child refs.
    const sourceRef=body.source_ref===undefined?existing?.source_ref:normalizeTreasureSourceRef(body.source_ref);
    if(body.source_ref!==undefined)await resolveTreasureSetSource(args,scope,sourceRef);
    try{await atomicWrite(file,{scope,definition:value,...(sourceRef===undefined?{}:{source_ref:sourceRef})},!existing);}catch(e){if(e.code==='EEXIST')throw Error('同名の超わがままセットが登録されました。再読込してください');throw e;}
   }else throw Error('定義操作が不正です');
  }else if(action==='delete'){await unlink(path.join(root,kind,hash(nameOf(name))+'.json')).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  else if(action==='save'){const value=normalize(kind,definition);await atomicWrite(path.join(root,kind,hash(value.name)+'.json'),value);}
  else throw Error('定義操作が不正です');
 }
 async function list(kind){const dir=path.join(root,kind);let names;try{names=await readdir(dir);}catch(e){if(e.code==='ENOENT')return [];throw e;}const items=await Promise.all(names.filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(n=>read(path.join(dir,n))));return items.map(d=>normalize(kind,d)).sort((a,b)=>a.name.localeCompare(b.name,'ja'));}
 const [search,aggregate,graph,records]=await Promise.all([list('search'),list('aggregate'),list('graph'),listSetRecords(base)]);
 const scoped=records.filter(r=>r.scope===scope);
 const set=scoped.map(r=>r.definition).sort((a,b)=>a.name.localeCompare(b.name,'ja'));
 // Format definitions: the FRB_Assets residence is the authority; the
 // legacy config/format_def.json is compatibility fallback only.
 let formats,defaults;
 try{formats=await read(path.join(path.dirname(systemRoot),'FRB_Assets','format_definitions','format_def.json'));}
 catch(e){if(e.code!=='ENOENT')throw e;try{formats=await read(path.join(systemRoot,'format_def.json'));}catch(e2){if(e2.code!=='ENOENT')throw e2;}}
 try{defaults=await read(path.join(systemRoot,'view_def_defaults.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
 return {search,aggregate,graph,set,set_sources:scoped.filter(r=>r.source_ref!==undefined).map(r=>({name:r.definition.name,source_ref:r.source_ref})),formats,defaults};
}
