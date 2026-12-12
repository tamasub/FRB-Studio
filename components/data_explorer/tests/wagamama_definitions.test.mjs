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
