(function(g){'use strict';
// An adapter returns source descriptors, collection descriptors and a snapshot
// {fields:[{field,caption,type}],rows:[object]}. Search and UI do not know SQLite.
class SQLiteAdapter{
 constructor({request}={}){this.request=request||async function(endpoint,params={}){const token=new URLSearchParams(location.search).get('session');if(!token)throw Error('SQLite実験は start_data_experiment.bat から起動してください。');const res=await fetch('/api/'+endpoint+'?'+new URLSearchParams(params),{headers:{'X-FRB-Session':token},cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'データ取得失敗');return data;};}
 async sources(){return this.request('sources');}
 async resolve(descriptor){return {...await this.request('sqlite/resolve',{path:descriptor.path}),direct:true};}
 async collections(source){return this.request(source.direct?'sqlite/tables':'tables',{source:source.id});}
 async snapshot(source,collection){return this.request(source.direct?'sqlite/rows':'rows',{source:source.id,table:collection.id});}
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
