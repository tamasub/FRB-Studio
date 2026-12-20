// Node host adapter for common_named_asset_resolver. No UI or user-supplied paths.
import './common_named_asset_resolver.js';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
const resolver=globalThis.FRBCommonNamedAssetResolver;
const parse=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
const config=parse(readFileSync(new URL('./asset_sources.json',import.meta.url)));
const rootsFor=({studioRoot,systemRoot}={})=>({studio:studioRoot,system:systemRoot,launch:systemRoot&&path.dirname(systemRoot)});
const namedRoutePrefix='/frb-named-assets/';
function source(id){
 const result=resolver.resolveFlat(id,config.assets);
 if(result.status!=='RESOLVED')throw Object.assign(Error('未登録の名前資産: '+id),{code:'NAMED_ASSET_NOT_FOUND'});
 return result.definition;
}
export function resolveAssetFiles(id,roots){
 const base=rootsFor(roots);
 return source(id).locations.map(location=>{
  const root=resolver.own(base,location.root),relative=location.path;
  if(!root||typeof relative!=='string'||!relative||relative.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('\\')||p.includes(':')))
   throw Error('名前資産の配置設定が不正です: '+id);
  return path.resolve(root,...relative.split('/'));
 });
}
// Only absence permits fallback; malformed content or denied access is an error.
export async function readAssetBytes(id,roots){
 const files=resolveAssetFiles(id,roots);
 let missing;
 for(const file of files){try{return await readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;missing=e;}}
 throw missing??Error('名前資産の配置先がありません: '+id);
}
export async function readAssetJson(id,roots){return parse(await readAssetBytes(id,roots));}
export function readAssetJsonSync(id,roots){
 let missing;
 for(const file of resolveAssetFiles(id,roots)){try{return parse(readFileSync(file));}catch(e){if(e.code!=='ENOENT')throw e;missing=e;}}
 throw missing??Error('名前資産の配置先がありません: '+id);
}
// The host exposes only the registered names and compatibility URLs.
export function namedAssetRoutes(){
 const routes=new Map();
 for(const [id,definition] of Object.entries(config.assets)){
  if(!definition.legacy_routes.length)continue;
  for(const route of [namedRoutePrefix+id,...definition.legacy_routes]){
   if(routes.has(route))throw Error('名前資産ルート重複: '+route);
   routes.set(route,id);
  }
 }
 return routes;
}
