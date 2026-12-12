import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {treasureSources,qiitaArticles,qiitaEndpoint,qiitaReadToken,sqliteFieldCaptions} from '../../tools/option_settings/treasure_box.mjs';
import {composeDocument} from '../../components/generic_editor/document_core.mjs';
const url='https://qiita.com/api/v2/users/example/items';
const template=new URL('../../../FRB_Launch/defaults/frb_treasure_box.json',import.meta.url);
const raw={id:'id1',title:'記事',body:'本文',url:'https://qiita.com/example/items/id1',page_views_count:null};
test('defaults composes, UserData wins, reloads, no legacy redirect or writes; raw fields remain',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'frb-treasure-'));t.after(()=>rm(dir,{recursive:true,force:true}));const userRoot=path.join(dir,'UserConfig'),systemRoot=path.join(dir,'launch','config'),userData=path.join(dir,'UserData'),defaults=path.join(dir,'launch','defaults');for(const folder of [userRoot,systemRoot,userData,defaults])await mkdir(folder,{recursive:true});
 const doc=await composeDocument({documentFile:fileURLToPath(template),studioRoot:dir});assert.equal(doc.edited.data_sources[0].sort.field,'published_at');
 const defaultFile=path.join(defaults,'frb_treasure_box.json'),personalFile=path.join(userData,'frb_treasure_box.json');const defaultsData={data_sources:doc.edited.data_sources};await writeFile(defaultFile,JSON.stringify(defaultsData));
 const args={userRoot,systemRoot},events=[];const trace=(event,fields)=>events.push({event,...fields});
 await writeFile(path.join(userRoot,'forger_treasure_box.json'),JSON.stringify({path:'/obsolete.json'}));
 const [fallback]=await treasureSources(args,trace);assert.match(fallback.url,/YOUR_QIITA_USER_ID/);assert.equal(events.at(-1).path,defaultFile);
 await assert.rejects(qiitaArticles(fallback,{fetcher:()=>{throw Error('must not fetch placeholder');}}),/UserData/);
 const personal={data_sources:[{...defaultsData.data_sources[0],url,caption:'個人用'}]};await writeFile(personalFile,JSON.stringify(personal));
 const [source]=await treasureSources(args,trace);assert.equal(events.at(-1).path,personalFile);assert.equal(source.url,url);assert.equal(source.name,'個人用');assert.equal(source.columns.length,5);assert.equal(source.sort.direction,'desc');
 personal.data_sources[0].caption='変更済み';await writeFile(personalFile,JSON.stringify(personal));assert.equal((await treasureSources(args))[0].name,'変更済み');
 await writeFile(personalFile,'bad JSON');await assert.rejects(treasureSources(args,trace),/読み込めません/);assert.equal(events.at(-1).path,personalFile);
 await rm(personalFile);assert.equal((await treasureSources(args))[0].url,fallback.url);await rm(defaultFile);await assert.rejects(treasureSources(args),/見つかりません/);
 const credentials=path.join(dir,'credentials.json');await writeFile(credentials,JSON.stringify({default:'test',credentials:[{name:'test',accessToken:'fixture-only'}]}));await writeFile(path.join(userRoot,'blog_publish.json'),JSON.stringify({qiita_credentials:credentials}));assert.equal(await qiitaReadToken(args),'fixture-only');
 const ctx=vm.createContext({window:{}});vm.runInContext(readFileSync(new URL('../../wwwroot/js/responsibilities/smart_search_engine.js',import.meta.url),'utf8'),ctx);ctx.window.StudioSmartSearch=ctx.StudioSmartSearch;for(const file of ['function_registry/function_registry.js','function_registry/supported_functions.js','function_registry/expression_evaluator.js','data_source/data_source.js'])vm.runInContext(readFileSync(new URL('../../components/'+file,import.meta.url),'utf8'),ctx);const adapter=new ctx.window.FRBDataSource.TreasureAdapter({request:async()=>[raw]});const snap=await adapter.snapshot(source);assert.equal(snap.visibleFields.length,5);assert.equal(snap.rows[0].body,'本文');assert.equal(snap.rows[0].published_at,null);assert.ok(!Object.hasOwn(raw,'published_at'));assert.equal(snap.visibleFields[4].type,'number');
});
test('Qiita fetch pages, preserves null/unknown fields, rejects unapproved endpoint and HTTP errors',async()=>{
 const requests=[],events=[];const items=Array.from({length:100},(_,i)=>({...raw,id:String(i)}));const rows=await qiitaArticles({url},{token:'fake-test',trace:(event,fields)=>events.push({event,...fields}),fetcher:async(u,options)=>{requests.push([String(u),options]);return new Response(JSON.stringify(u.searchParams.get('page')==='1'?items:[{...raw,id:'last'}]));}});assert.equal(rows.length,101);assert.equal(events.at(-1).count,101);assert.equal(events[1].status,200);assert.ok(!JSON.stringify(events).includes('fake-test'));assert.equal(rows[100].page_views_count,null);assert.equal(rows[100].body,'本文');assert.equal(requests[1][1].headers.Authorization,'Bearer fake-test');assert.equal(requests[0][1].redirect,'error');assert.equal(new URL(requests[1][0]).searchParams.get('page'),'2');
 for(const bad of ['http://qiita.com/api/v2/users/x/items','https://qiita.com.evil.test/api/v2/users/x/items','https://qiita.com/api/v2/users/x/items?foo=1','https://qiita.com/api/v2/items'])assert.throws(()=>qiitaEndpoint(bad));
 await assert.rejects(qiitaArticles({url},{fetcher:async()=>new Response('',{status:429})}),/429/);
});
test('sort by actual instant/number, missing values last; template substitution',()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync(new URL('../../components/data_explorer/data_explorer.js',import.meta.url),'utf8'),ctx);const {compareValue,renderTemplate}=ctx.window.FRBDataExplorer;
 assert.ok(compareValue(2,10,'number',false)<0);assert.ok(compareValue(null,10,'number',true)>0);assert.ok(compareValue('2026-12-05T12:00:00+09:00','2026-12-05T04:00:00Z','datetime',true)>0);assert.equal(renderTemplate('- [%title%](%url%)',[raw]),'- [記事](https://qiita.com/example/items/id1)');
});

// Only captions of actual columns in the authorized canonical DB/table are shared.
test('quick dive caption metadata: exact table, generic fallback, conflicts and no projection',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'frb-captions-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const userRoot=path.join(dir,'UserConfig'),systemRoot=path.join(dir,'config'),userData=path.join(dir,'UserData'),db=path.join(dir,'db.sqlite'),other=path.join(dir,'other.sqlite');
 await mkdir(userData);await writeFile(db,'raw');await writeFile(other,'other');
 const col=(field,caption,extra={})=>({field,caption,...extra});
 const source=(url,table,columns)=>({caption:'登録',data_type:'sqlite_table',url,table,columns});
 const file=path.join(userData,'frb_treasure_box.json'),args={userRoot,systemRoot},fields=['x','y','z','raw'].map(field=>({field}));
 await writeFile(file,JSON.stringify({data_sources:[source(db,null,[col('x','一般'),col('y','共通')]),source(db,'t',[col('x','専用'),col('z','値A'),col('derived','派生'),col('raw','計算',{value:'x+1'})]),source(db,'t',[col('z','値B')]),source(db,'other',[col('raw','別テーブル')]),source(other,'t',[col('raw','別DB')])]}));
 assert.deepEqual([...await sqliteFieldCaptions(args,db,'t',fields)],[['x','専用'],['y','共通']]);
 await writeFile(file,'broken');assert.equal((await sqliteFieldCaptions(args,db,'t',fields)).size,0);
});
