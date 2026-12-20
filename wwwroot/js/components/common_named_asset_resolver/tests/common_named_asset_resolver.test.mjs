import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import '../common_named_asset_resolver.js';
import {resolveAssetFiles,readAssetJson,readAssetJsonSync,namedAssetRoutes} from '../asset_sources.mjs';
import '../../../../../components/value_formatter/value_formatter.js';
import '../../../../../components/editor_contract/single_item_check.js';
import {resolveReferencedViewDef} from '../../../../../components/generic_editor/field_contract.mjs';
import {explorerProfile} from '../../../../../tools/option_settings/explorer_viewdef.mjs';
const R=globalThis.FRBCommonNamedAssetResolver;
const F=globalThis.FRBValueFormatter;
const I=globalThis.FRBLogosSingleItemCheck;
const studio=fileURLToPath(new URL('../../../../../',import.meta.url));
const json=async(file,value)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(value),'utf8');};
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'frb-named-assets-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 return {studioRoot:path.join(root,'Studio'),systemRoot:path.join(root,'Launch','config'),userRoot:path.join(root,'UserConfig')};
}
test('exact names, namespace, legacy short reference, no foreign fallback or inherited properties',()=>{
 const A={caption:'A'},B={caption:'B'},namespaces={one:{fieldTypes:{x:A}},two:{fieldTypes:{x:B}}};
 assert.equal(R.resolveNamespace('two.x',{namespaces,group:'fieldTypes'}).definition,B);
 assert.equal(R.resolveNamespace('x',{namespaces,group:'fieldTypes'}).definition,A);
 assert.equal(R.resolveNamespace('three.x',{namespaces,group:'fieldTypes'}).status,'NOT_FOUND');
 assert.equal(R.resolveNamespace('two.x',{namespaces,group:'fieldTypes',flat:{'two.x':A}}).definition,A);
 assert.equal(R.resolveFlat('constructor',{}).status,'NOT_FOUND');
 assert.equal(R.resolveFlat('x',Object.create({x:A})).status,'NOT_FOUND');
});
test('item-definition scope is strict and the legacy result contract is retained',()=>{
 const local={caption:'ローカル'},common={caption:'共通'};
 const tables={documentItemDefinitions:{user_id:local,'studio.user_id':local},commonItemDefinitions:{'studio.user_id':common}};
 assert.deepEqual(I.resolveItemDefinition({itemDefinitionId:' user_id ',...tables}),{status:'RESOLVED',id:'user_id',namespace:'document',definition:local});
 assert.deepEqual(I.resolveItemDefinition({itemDefinitionId:'studio.user_id',...tables}),{status:'RESOLVED',id:'studio.user_id',namespace:'studio',definition:common});
 assert.equal(I.resolveItemDefinition({itemDefinitionId:'studio.user_id',documentItemDefinitions:tables.documentItemDefinitions}).status,'UNRESOLVED_COMMON');
 assert.deepEqual(I.resolveItemDefinition({itemDefinitionId:''}),{status:'NONE',id:'',definition:null});
 assert.equal(I.resolveItemDefinition({itemDefinitionId:'constructor',documentItemDefinitions:{}}).status,'NOT_FOUND');
});
test('Format resolves aliases, explicit and layered defaults and keeps raw fallback',()=>{
 const local={kind:'number',digits:0,grouping:false};
 const common={kind:'number',digits:0,grouping:true};
 const legacy={formats:{integer:common}};
 const commonLayer={formats:{'studio.format.integer':common},type_defaults:{integer:'integer'}};
 const doc={formats:{'studio.format.integer':local},type_defaults:{integer:'missing'}};
 assert.equal(F.resolve(commonLayer,{explicit:'integer'}).id,'studio.format.integer');
 assert.equal(F.resolve(legacy,{explicit:'studio.format.integer'}).definition,common);
 assert.equal(F.resolveInLayers([doc,commonLayer],{explicit:'integer'}).definition,local);
 assert.equal(F.resolveInLayers([doc,commonLayer],{type:'integer'}).definition,common);
 assert.equal(F.resolveInLayers([doc,commonLayer],{explicit:'absent'}).definition.kind,'raw');
 assert.equal(F.format(12500,common),'12,500');
});
test('ViewDef ID is opaque, validation catalog rejects duplicate names',()=>{
 const def={editor:'generic_editor'};
 assert.equal(resolveReferencedViewDef({view_def_id:'a.b'},{'a.b':def}),def);
 assert.throws(()=>resolveReferencedViewDef({view_def_id:'a.b'},{a:{b:def}}),/未登録/);
 assert.equal(R.resolveUnique('x',[{id:'x'},{id:'x'}]).status,'AMBIGUOUS');
 assert.equal(R.resolveUnique('x',[{id:'y'}]).status,'NOT_FOUND');
 assert.equal(R.resolveUnique('x',[{id:'x'}]).status,'RESOLVED');
});
test('configured physical order: primary, missing-only legacy, invalid asset never masked',async t=>{
 const roots=await fixture(t);
 const [primary,legacy]=resolveAssetFiles('studio.format.registry',roots);
 await json(legacy,{version:'legacy'});
 assert.deepEqual(await readAssetJson('studio.format.registry',roots),{version:'legacy'});
 await json(primary,{version:'common'});
 assert.deepEqual(readAssetJsonSync('studio.format.registry',roots),{version:'common'});
 assert.deepEqual(await readAssetJson('studio.format.registry',roots),{version:'common'});
 await fs.writeFile(primary,'invalid');
 await assert.rejects(readAssetJson('studio.format.registry',roots),SyntaxError);
 assert.throws(()=>resolveAssetFiles('../a',roots),{code:'NAMED_ASSET_NOT_FOUND'});
 assert.equal(namedAssetRoutes().get('/frb-assets/format_definitions/format_def.json'),'studio.format.registry');
 assert.equal(namedAssetRoutes().get('/frb-named-assets/studio.format.registry'),'studio.format.registry');
 assert.equal(namedAssetRoutes().has('/frb-named-assets/studio.view_def.defaults'),false);
});
test('legacy relative source fallback records the actual source and retains the original error',async()=>{
 const calls=[];
 const result=await R.readLegacySource('config/x.json',async name=>{calls.push(name);if(name.includes('/'))throw Error('not found');return {a:1};},(value,source)=>({value,source}));
 assert.deepEqual(calls,['config/x.json','x.json']);
 assert.deepEqual(result,{value:{a:1},source:'x.json'});
 await assert.rejects(R.readLegacySource('config/x.json',async name=>{throw Error(name);},()=>{}),/config\/x\.json/);
});
test('Studio FieldType / FieldGroup / Enum caches isolate inline document definitions',async()=>{
 const context=vm.createContext({console:{info(){},warn(){}},window:{__frbJsonObjectUnsavedGuardLoaderInstalled:true,__frbResponsibilityPatternDefTraceLoaderInstalled:true},location:{protocol:'http:',hostname:'localhost',href:'http://localhost:5055/index.html'},document:{getElementById(){return null;}}});
 context.cloneData=v=>v==null?v:JSON.parse(JSON.stringify(v));
 context.fetchApiJson=async()=>({namespaces:{}});
 for(const file of ['wwwroot/js/core/state.js','wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js','wwwroot/js/core/field_types.js'])
  vm.runInContext(await fs.readFile(path.join(studio,file),'utf8'),context,{filename:file});
 const result=await vm.runInContext(`(async()=>{
  const a={commonTypes:{namespaces:{x:{fieldTypes:{v:{caption:'A'}}}}},fieldGroups:{v:{caption:'A'}},commonEnums:{namespaces:{x:{enums:{v:{items:[],caption:'A'}}}}}};
  const b={commonTypes:{namespaces:{x:{fieldTypes:{v:{caption:'B'}}}}},fieldGroups:{v:{caption:'B'}},commonEnums:{namespaces:{x:{enums:{v:{items:[],caption:'B'}}}}}};
  const read=async d=>[findFieldType(await loadFieldTypeRegistryForViewDef(d),'x.v')?.caption,findFieldGroup(await loadFieldGroupRegistryForViewDef(d),'view.v')?.caption,findEnum(await loadEnumRegistryForViewDef(d),'x.v')?.caption];
  return JSON.stringify([await read(a),await read(b),await read(a)]);
 })()`,context);
 assert.deepEqual(JSON.parse(result),[['A','A','A'],['B','B','B'],['A','A','A']]);
});
test('Forger host serves named assets and previous URLs identically, unknown names denied',async t=>{
 const roots=await fixture(t);
 for(const id of ['studio.format.registry','studio.validation_type.registry','studio.rules.forger_constitution']){
  await json(resolveAssetFiles(id,roots)[0],{id});
 }
 const proc=spawn(process.execPath,[path.join(studio,'tools/option_settings/server.mjs'),'--studio-root',roots.studioRoot,'--system-root',roots.systemRoot,'--user-root',roots.userRoot],{stdio:['ignore','pipe','pipe']});
 t.after(()=>{proc.kill();});
 const lines=createInterface({input:proc.stdout});
 const first=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('host launch timeout')),5000);
  lines.once('line',line=>{clearTimeout(timeout);resolve(JSON.parse(line));});
  proc.once('error',e=>{clearTimeout(timeout);reject(e);});
  proc.once('exit',code=>{clearTimeout(timeout);reject(Error('host exited: '+code));});
 });
 try{
  for(const [route,id] of namedAssetRoutes()){
   const res=await fetch('http://127.0.0.1:'+first.port+route);
   assert.equal(res.status,200,route);
   assert.deepEqual(await res.json(),{id},route);
  }
  const unknown=await fetch('http://127.0.0.1:'+first.port+'/frb-named-assets/unknown');
  assert.equal(unknown.status,403);
 }finally{lines.close();}
});

test('Explorer profile uses common Format catalog and still accepts legacy reference on save',async t=>{
 const roots=await fixture(t);
 const [primary,legacy]=resolveAssetFiles('studio.format.registry',roots);
 await json(primary,{formats:{'studio.format.integer':{kind:'number'}}});
 await json(legacy,{formats:{integer:{kind:'raw'}}});
 await json(resolveAssetFiles('studio.view_def.defaults',roots)[0],{grid:{column_width:{manual_minimum:20,manual_maximum:1000},type_defaults:{integer:{align:'right'}}}});
 const db=path.join(roots.systemRoot,'fixture.db');
 await fs.writeFile(db,'fixture');
 const profile=await explorerProfile(roots,db,'sample',[{field:'value',type:'integer'}]);
 assert.ok(profile.publicData.formats.formats['studio.format.integer']);
 const saved=await profile.save({mode:'update',fields:[{field:'value',format_ref:'integer'}]});
 assert.equal(saved.fields[0].format_ref,'integer');
 await assert.rejects(profile.save({mode:'update',fields:[{field:'value',format_ref:'invalid'}]}),/表示形式が不正/);
});
