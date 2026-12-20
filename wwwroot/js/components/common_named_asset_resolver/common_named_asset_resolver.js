// 共通名前資産解決基盤 (common_named_asset_resolver)
// Pure resolution: name + supplied registry/policy -> resolved asset, not file I/O or rendering.
(function(g){'use strict';
if(g.FRBCommonNamedAssetResolver)return;
const own=(table,key)=>table!=null&&Object.hasOwn(table,key)?table[key]:undefined;
const name=id=>typeof id==='string'?id:'';
const split=id=>{const dot=id.indexOf('.');return dot>0?{namespace:id.slice(0,dot),key:id.slice(dot+1)}:{namespace:'',key:id};};
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hit=(id,definition,scope)=>({status:'RESOLVED',id,definition,scope});
const miss=id=>({status:'NOT_FOUND',id,definition:null});
// Opaque ids; never traverse arbitrary properties. Aliases are explicitly supplied.
// reportedId lets older consumers preserve their existing public reference.
function resolveFlat(id,table,{scope,aliases=[],accept=v=>v!=null}={}){
 id=name(id);
 if(!id)return miss(id);
 for(const candidate of [{key:id,reportedId:id},...aliases]){
  const definition=own(table,candidate.key);
  if(accept(definition))return hit(candidate.reportedId??candidate.key,definition,scope);
 }
 return miss(id);
}
// Prefix alias policy, e.g. legacy "integer" <-> "studio.format.integer".
function prefixAliases(id,prefix){
 if(typeof id!=='string'||!id)return [];
 if(id.startsWith(prefix)&&id.length>prefix.length)return [{key:id.slice(prefix.length),reportedId:id}];
 return !id.includes('.')?[{key:prefix+id}]:[];
}
// Ordered, explicitly scoped registry layers. Only a missing match falls through.
function resolveLayers(id,layers,options={}){
 for(const layer of layers??[]){
  const found=resolveFlat(id,layer.table,{...options,scope:layer.scope});
  if(found.status==='RESOLVED')return found;
 }
 return miss(id);
}
// Each layer may declare its own default id; it is resolved in that same layer.
function resolveLayerDefaults(layers,options={}){
 for(const layer of layers??[]){
  if(layer.id==null)continue;
  const found=resolveFlat(layer.id,layer.table,{...options,aliases:options.aliasesFor?.(layer.id)??[],scope:layer.scope});
  if(found.status==='RESOLVED')return found;
 }
 return miss('');
}
// Namespace-qualified references are strict. For legacy unqualified references,
// the first registered namespace wins, as Studio's existing contract specified.
function resolveNamespace(id,{namespaces,group,flat}={}){
 id=name(id);
 if(!id)return miss(id);
 const exact=resolveFlat(id,flat,{accept:Boolean});
 if(exact.status==='RESOLVED')return exact;
 const {namespace,key}=split(id);
 if(namespace)return resolveFlat(key,own(own(namespaces,namespace),group),{scope:namespace});
 return resolveLayers(key,Object.entries(namespaces??{}).map(([scope,entry])=>({scope,table:own(entry,group)})),{accept:Boolean});
}
// Item definition scope is selected by the namespace, not guessed from other tables.
function resolveScoped(id,{namespaceScopes={},defaultScope='document',tables={}}={}){
 id=name(id).trim();
 if(!id)return {status:'NONE',id,definition:null};
 const {namespace}=split(id);
 const scope=own(namespaceScopes,namespace)??defaultScope;
 const resolved=resolveFlat(id,own(tables,scope),{scope,accept:isObject});
 return {...resolved,namespace:scope===defaultScope?defaultScope:namespace,scope};
}
// Catalogs expressed as arrays require uniqueness (Validation Type etc.).
function resolveUnique(id,items,idKey='id',normalize=value=>value){
 const matches=Array.isArray(items)?items.filter(item=>normalize(own(item,idKey))===id):[];
 return {status:matches.length===1?'RESOLVED':matches.length?'AMBIGUOUS':'NOT_FOUND',id,definition:matches[0]??null};
}
// Existing Studio API compatibility: try the declared relative source, then its basename.
// The API accepts legacy physical references; callers still validate the source name.
async function readLegacySource(name,read,consume){
 try{return await consume(await read(name),name);}
 catch(error){
  const basename=name.split('/').pop();
  if(basename&&basename!==name){
   try{return await consume(await read(basename),basename);}catch{/* keep the first error */}
  }
  throw error;
 }
}
g.FRBCommonNamedAssetResolver=Object.freeze({own,split,resolveFlat,prefixAliases,resolveLayers,resolveLayerDefaults,resolveNamespace,resolveScoped,resolveUnique,readLegacySource});
})(globalThis);
