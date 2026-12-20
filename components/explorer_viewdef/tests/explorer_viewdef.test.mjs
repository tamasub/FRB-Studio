import '../../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import '../../value_formatter/value_formatter.js';
import '../explorer_viewdef.js';
import {explorerProfile} from '../../../tools/option_settings/explorer_viewdef.mjs';
const config=new URL('../../../../FRB_Launch/config/',import.meta.url),formats=JSON.parse(readFileSync(new URL('format_def.json',config))),defaults=JSON.parse(readFileSync(new URL('view_def_defaults.json',config)));
test('width uses formatted text, clamps long content, empty table and preserves user width',()=>{
 const api=globalThis.FRBExplorerViewDef,measure=s=>s.length*10;
 const fields=[{field:'x',caption:'X',type:'number',format_ref:'duration_hms'},{field:'long',caption:'Long',type:'text'}];const profile={formats,defaults,fields:['x','long'],viewDef:{fields:[]}};
 const r=api.resolve(fields,[{x:34608,long:'a'.repeat(500)}],profile,measure);assert.equal(r.fields[0].width,104);assert.equal(r.fields[1].width,400);assert.equal(r.missing.length,2);
 profile.viewDef.fields=[{field:'x',width:199,width_source:'user',format_ref:'raw'}];const next=api.resolve(fields,[],profile,measure);assert.equal(next.fields[0].width,199);assert.equal(next.fields[0].format_ref,'raw');assert.deepEqual(next.missing.map(x=>x.field),['long']);
});
test('scoped persistence, added schema field, invalid patch and identity isolation',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'frb-profile-'));t.after(()=>rm(dir,{recursive:true,force:true}));const systemRoot=path.join(dir,'config'),userRoot=path.join(dir,'UserConfig'),db=path.join(dir,'DB.db');await mkdir(systemRoot);await mkdir(userRoot);await writeFile(db,'untouched');await writeFile(path.join(systemRoot,'format_def.json'),JSON.stringify(formats));await writeFile(path.join(systemRoot,'view_def_defaults.json'),JSON.stringify(defaults));const args={systemRoot,userRoot},fields=[{field:'x',type:'number',format_type:'integer'}];
 const p=await explorerProfile(args,db,'t',fields);await p.save({mode:'initialize',fields:[{field:'x',width:100}]});await p.save({mode:'update',fields:[{field:'x',width:200,format_ref:'duration_hms'}]});await p.save({mode:'initialize',fields:[{field:'x',width:90}]});
 const q=await explorerProfile(args,db,'t',[...fields,{field:'y',type:'text'}]);assert.equal(q.publicData.viewDef.fields[0].width,200);assert.equal(q.publicData.viewDef.fields[0].format_ref,'duration_hms');await q.save({mode:'initialize',fields:[{field:'y',width:80}]});await assert.rejects(q.save({mode:'update',fields:[{field:'unknown',width:90}]}));await assert.rejects(q.save({mode:'update',fields:[{field:'x',width:99999}]}));await assert.rejects(q.save({mode:'update',fields:[{field:'x',format_ref:'bad'}]}));
 const other=await explorerProfile(args,db,'other',fields);assert.equal(other.publicData.viewDef.fields.length,0);await assert.rejects(explorerProfile(args,db,'t',fields,'../escape'));
 assert.equal((await readFile(db,'utf8')),'untouched');assert.equal((await readdir(path.join(dir,'UserData','ViewDefs'))).length,1);
});
