import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {wagamamaDefinitions as store} from '../../../tools/option_settings/wagamama_definitions.mjs';
test('named search and aggregate definitions are independently persisted and reusable',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'frb-wls-'));try{
 const args={userRoot:path.join(base,'UserConfig'),systemRoot:path.join(base,'config')};await mkdir(args.userRoot);
 const scope=JSON.stringify({db_path:'example.db',table:'記事'});
 const search={name:'日本',query:'country=Japan\nservice=qiita'};
 const aggregate={name:'サービス別時間',dimensions:['service','country'],metrics:[{operator:'count',as:'__frb_count'},{operator:'sum',field:'seconds',as:'seconds'}],formats:{seconds:'duration_hms',__frb_count:'integer',service:'raw'}};
 assert.deepEqual((await store(args,scope)).search,[]);
 await store(args,scope,{kind:'search',definition:search});await store(args,scope,{kind:'aggregate',definition:{...aggregate,query:'ignored'}});
 const loaded=await store(args,scope);assert.deepEqual(loaded.search,[search]);assert.deepEqual(loaded.aggregate,[aggregate]);
 await store(args,scope,{kind:'search',definition:{...search,query:'country=US'}});assert.equal((await store(args,scope)).search[0].query,'country=US');assert.deepEqual((await store(args,scope)).aggregate,[aggregate]);
 assert.deepEqual((await store(args,'other')).aggregate,[]);
 await assert.rejects(store(args,scope,{kind:'aggregate',definition:{...aggregate,dimensions:['service','service']}}));
 await assert.rejects(store(args,scope,{kind:'aggregate',definition:{...aggregate,formats:{unknown:'integer'}}}));
 assert.deepEqual((await store(args,scope)).aggregate,[aggregate]);
 const dir=path.join(base,'UserData','WagamamaListSet');const names=await readdir(dir);assert.equal(names.length,1);const files=await readdir(path.join(dir,names[0],'aggregate'));assert.equal(files.length,1);assert.match(await readFile(path.join(dir,names[0],'aggregate',files[0]),'utf8'),/サービス別時間/);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('delete is scoped by kind, name and data source, and persists',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'frb-wls-delete-'));try{
 const args={userRoot:path.join(base,'UserConfig'),systemRoot:path.join(base,'config')};
 const search={name:'同名',query:'city=Kobe'}, aggregate={name:'同名',dimensions:['city'],metrics:[{operator:'count',as:'count'}],formats:{}};
 await store(args,'A',{kind:'search',definition:search});await store(args,'A',{kind:'search',definition:{name:'残す',query:'x'}});await store(args,'A',{kind:'aggregate',definition:aggregate});await store(args,'B',{kind:'search',definition:search});
 const result=await store(args,'A',{action:'delete',kind:'search',name:'同名'});assert.deepEqual(result.search,[{name:'残す',query:'x'}]);assert.deepEqual(result.aggregate,[aggregate]);assert.deepEqual((await store(args,'B')).search,[search]);
 await store(args,'A',{action:'delete',kind:'aggregate',name:'同名'});assert.deepEqual((await store(args,'A')).aggregate,[]);
 await assert.rejects(store(args,'A',{action:'delete',kind:'../escape',name:'同名'}));await assert.rejects(store(args,'A',{action:'unknown',kind:'search',name:'残す'}));
 assert.equal((await store(args,'A')).search.length,1);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('optional total presentation is persisted and legacy definitions remain valid',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'frb-wls-total-'));try{
 const args={userRoot:path.join(base,'UserConfig'),systemRoot:path.join(base,'config')};
 const aggregate={name:'全体合計',dimensions:['repository'],metrics:[{operator:'sum',field:'code_lines',as:'code_lines'}],formats:{code_lines:'ks'}};
 await store(args,'A',{kind:'aggregate',definition:{...aggregate,show_total:true}});assert.deepEqual((await store(args,'A')).aggregate,[{...aggregate,show_total:true}]);
 await assert.rejects(store(args,'A',{kind:'aggregate',definition:{...aggregate,show_total:'true'}}));
 await store(args,'A',{kind:'aggregate',definition:{...aggregate,show_total:false}});assert.deepEqual((await store(args,'A')).aggregate,[aggregate]);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('multi-value search pattern is preserved verbatim across reload',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'frb-wls-multi-'));try{
 const args={userRoot:path.join(base,'UserConfig'),systemRoot:path.join(base,'config')};
 const search={name:'実装・テスト',query:'category = implementation,test name=="A,B",C'};
 await store(args,'sample',{kind:'search',definition:search});assert.deepEqual((await store(args,'sample')).search,[search]);
 }finally{await rm(base,{recursive:true,force:true});}
});
