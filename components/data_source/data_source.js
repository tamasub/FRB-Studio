(function(g){'use strict';
// An adapter returns source descriptors, collection descriptors and a snapshot
// {fields:[{field,caption,type}],rows:[object]}. Search and UI do not know SQLite.
class SQLiteAdapter{
 constructor({request}={}){this.request=request||async function(endpoint,params={}){const token=new URLSearchParams(location.search).get('session');if(!token)throw Error('SQLite実験は start_data_experiment.bat から起動してください。');const res=await fetch('/api/'+endpoint+'?'+new URLSearchParams(params),{headers:{'X-FRB-Session':token},cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'データ取得失敗');return data;};}
 async sources(){return this.request('sources');}
 async collections(source){return this.request('tables',{source:source.id});}
 async snapshot(source,collection){return this.request('rows',{source:source.id,table:collection.id});}
}
class Registry{
 constructor(){this.adapters=new Map();}
 register(type,adapter){this.adapters.set(type,adapter);return this;}
 get(type){const a=this.adapters.get(type);if(!a)throw Error(type+' アダプターは未接続です。');return a;}
}
g.FRBDataSource={SQLiteAdapter,Registry};
})(window);
