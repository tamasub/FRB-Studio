(function(g){'use strict';
const infer=values=>g.StudioSmartSearch.inferFieldType(values);
function normalizeSnapshot(snap){
 return {...snap,fields:snap.fields.map(f=>{const inferred=f.type==='text'?infer(snap.rows.map(r=>r[f.field])):f.type;return {...f,type:['date','datetime'].includes(inferred)?inferred:f.type};})};
}
// An adapter returns source descriptors, collection descriptors and a snapshot
// {fields:[{field,caption,type}],rows:[object]}. Search and UI do not know SQLite.
class SQLiteAdapter{
 constructor({request}={}){this.request=request||async function(endpoint,params={},options={}){const token=new URLSearchParams(location.search).get('session');if(!token)throw Error('SQLite実験は start_data_experiment.bat から起動してください。');const res=await fetch('/api/'+endpoint+'?'+new URLSearchParams(params),{...options,headers:{...options.headers,'X-FRB-Session':token},cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'データ取得失敗');return data;};}
 async sources(){return this.request('sources');}
 async resolve(descriptor){return {...await this.request('sqlite/resolve',{path:descriptor.path}),direct:true};}
 async collections(source){return this.request(source.direct?'sqlite/tables':'tables',{source:source.id});}
 async snapshot(source,collection){return normalizeSnapshot(await this.request(source.direct?'sqlite/rows':'rows',{source:source.id,table:collection.id}));}
 saveProfile(profile,mode,fields){return this.request('explorer/viewdef',{id:profile.id},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,fields})});}
}
// Host-owned, read-only JSON resolution within approved roots.
class JSONAdapter{
 constructor({request}={}){this.request=request;}
 async browse(id){if(!this.request)throw Error('JSONファイル探索には登録済みのローカルホストが必要です。');return this.request('json/browse',id?{id}:{});}
 async selectedPath(id){return (await this.request('json/path',{id})).path;}
 async readDescriptor(descriptor){if(!this.request)throw Error('JSON探索には登録済みのローカルホストが必要です。');return (await this.request('json/resolve',{path:descriptor.path})).root;}
 async readSelected(item,descriptor){if(item.label!==descriptor.path.split(/[\\/]/).pop())throw Error('datasource と同名のJSONファイルを選択してください。');return (await this.request('json/read',{id:item.id})).root;}
 children(node){return node!==null&&typeof node==='object'?Object.keys(node).map(key=>({key,label:Array.isArray(node)?`[${key}]`:key,value:node[key]})):[];}
 snapshot(array){
  if(array.length>20000)throw Error('20,000件を超えるArrayは検索できません。階層探索は可能です。');
  const objects=array.length>0&&array.every(v=>v!==null&&typeof v==='object'&&!Array.isArray(v))&&array.some(v=>Object.keys(v).length);
  const keys=objects?[...new Set(array.flatMap(Object.keys))]:['value'];
  if(keys.length>64)throw Error('64項目を超えるArrayは検索できません。階層探索は可能です。');
  const rows=array.map(v=>{const row=Object.create(null);if(objects){for(const k of keys)if(Object.hasOwn(v,k))row[k]=v[k];}else row.value=v;return row;});
  const fields=keys.map(k=>{const values=rows.filter(r=>Object.hasOwn(r,k)&&r[k]!=null).map(r=>r[k]);return {field:k,caption:k||'（空のキー）',type:infer(values)};});
  return {fields,rows};
 }
}
// The treasure box supplies display/output policy; adapters return raw rows.
class TreasureAdapter{
 constructor({request}={}){this.request=request;}
 async sources(){return this.request('treasure/sources');}
 async collections(source){return this.request('treasure/tables',{id:source.id,url:source.url,...(source.registration_ref?{source_ref:JSON.stringify(source.registration_ref)}:{})});}
 saveProfile(profile,mode,fields){return this.request('explorer/viewdef',{id:profile.id},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,fields})});}
 async snapshot(source){
  const data=await this.request('treasure/rows',{id:source.id,url:source.url,...(source.table?{table:source.table}:{}),...(source.registration_ref?{source_ref:JSON.stringify(source.registration_ref)}:{})});
  const snap=Array.isArray(data)?{rows:data,fields:[]}:normalizeSnapshot(data);
  const rawRows=snap.rows,rawKeys=new Set([...snap.fields.map(f=>f.field),...rawRows.flatMap(Object.keys)]),columns=Array.isArray(source.columns)?source.columns:[];
  const derived=columns.filter(c=>c.value!==undefined&&c.value!==null&&c.value!=='');
  const ids=new Set();for(const c of columns){if(typeof c.field!=='string'||!c.field.trim()||ids.has(c.field))throw Error('表示列の項目IDが不正または重複しています: '+c.field);ids.add(c.field);}
  // Only raw fields may be referenced in v0.1; no derived-column cycles or overwrite.
  const rawFields=new Set([...rawKeys,...columns.filter(c=>!derived.includes(c)).map(c=>c.field)]);
  const calculations=derived.map(c=>{
   if(rawKeys.has(c.field))throw Error('計算列が元データの項目と重複しています: '+c.field);
   try{return [c.field,globalThis.FRBExpressionEvaluator.compile(c.value,{type:c.type,fields:rawRows.length?rawFields:undefined})];}
   catch(e){throw Error('計算列 '+c.field+': '+e.message);}
  });
  const rows=calculations.length?rawRows.map((row,i)=>{
   const calculated=Object.fromEntries(calculations.map(([field,run])=>{try{return [field,run(row)];}catch(e){throw Error('計算列 '+field+'（'+(i+1)+'行目）: '+e.message);}}));
   return {...row,...calculated};
  }):rawRows;
  const keys=[...new Set([...rawKeys,...columns.map(c=>c.field)])];
  const fields=keys.map(field=>{const c=columns.find(c=>c.field===field)||{},values=rows.map(r=>r[field]).filter(v=>v!=null);const declared=snap.fields.find(f=>f.field===field)||{};return {...declared,...c,field,caption:c.caption||declared.caption||field,type:c.type||declared.type||infer(values),format_type:c.type&&c.type!==declared.type?undefined:declared.format_type};});
  return {rows,fields,profile:snap.profile,visibleFields:columns.length?columns.map(c=>fields.find(f=>f.field===c.field)):fields};
 }
}
class Registry{
 constructor(){this.adapters=new Map();}
 register(type,adapter){this.adapters.set(type,adapter);return this;}
 get(type){const a=this.adapters.get(type);if(!a)throw Error(type+' アダプターは未接続です。');return a;}
}
g.FRBDataSource={SQLiteAdapter,JSONAdapter,TreasureAdapter,Registry};
})(window);
