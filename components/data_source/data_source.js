(function(g){'use strict';
// An adapter returns source descriptors, collection descriptors and a snapshot
// {fields:[{field,caption,type}],rows:[object]}. Search and UI do not know SQLite.
class SQLiteAdapter{
 constructor({request}={}){this.request=request||async function(endpoint,params={}){const token=new URLSearchParams(location.search).get('session');if(!token)throw Error('SQLite実験は start_data_experiment.bat から起動してください。');const res=await fetch('/api/'+endpoint+'?'+new URLSearchParams(params),{headers:{'X-FRB-Session':token},cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'データ取得失敗');return data;};}
 async sources(){return this.request('sources');}
 async collections(source){return this.request('tables',{source:source.id});}
 async snapshot(source,collection){return this.request('rows',{source:source.id,table:collection.id});}
}
// JSON is an explicitly chosen browser File, never an arbitrary host path.
class JSONAdapter{
 async read(file,descriptor){
  if(!file||file.name!==descriptor.path.split(/[\\/]/).pop())throw Error('datasource と同名のJSONファイルを選択してください。');
  if(file.size>32*1024*1024)throw Error('JSONが32MBを超えています。');
  let root;try{root=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{throw Error('JSONの構文が不正です。');}
  return root;
 }
 children(node){return node!==null&&typeof node==='object'?Object.keys(node).map(key=>({key,label:Array.isArray(node)?`[${key}]`:key,value:node[key]})):[];}
 snapshot(array){
  if(array.length>20000)throw Error('20,000件を超えるArrayは検索できません。階層探索は可能です。');
  const objects=array.length>0&&array.every(v=>v!==null&&typeof v==='object'&&!Array.isArray(v))&&array.some(v=>Object.keys(v).length);
  const keys=objects?[...new Set(array.flatMap(Object.keys))]:['value'];
  if(keys.length>64)throw Error('64項目を超えるArrayは検索できません。階層探索は可能です。');
  const rows=array.map(v=>{const row=Object.create(null);if(objects){for(const k of keys)if(Object.hasOwn(v,k))row[k]=v[k];}else row.value=v;return row;});
  const fields=keys.map(k=>{const values=rows.filter(r=>Object.hasOwn(r,k)&&r[k]!=null).map(r=>r[k]);return {field:k,caption:k||'（空のキー）',type:values.length&&values.every(v=>typeof v==='number')?'number':values.length&&values.every(v=>typeof v==='boolean')?'boolean':'text'};});
  return {fields,rows};
 }
}
class Registry{
 constructor(){this.adapters=new Map();}
 register(type,adapter){this.adapters.set(type,adapter);return this;}
 get(type){const a=this.adapters.get(type);if(!a)throw Error(type+' アダプターは未接続です。');return a;}
}
g.FRBDataSource={SQLiteAdapter,JSONAdapter,Registry};
})(window);
