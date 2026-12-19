import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,cp,mkdir,readFile,stat,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { createLaunchFixture } from './option_fixture.mjs';
const studioRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const fixtureRoot=path.join(studioRoot,'tests','option_settings','fixtures');
test('loopback host serves ONE Editor, rejects unauthorized save, and commits exposed fields',async t=>{
 const base=await mkdtemp(path.join(os.tmpdir(),'frb-option-host-'));
 const {systemRoot}=await createLaunchFixture(base),userRoot=path.join(base,'user');await cp(path.join(fixtureRoot,'webview_settings.json'),path.join(systemRoot,'webview_settings.json'));
 t.after(()=>rm(base,{recursive:true,force:true}));
 const child=spawn(process.execPath,[path.join(studioRoot,'tools','option_settings','server.mjs'),'--studio-root',studioRoot,'--system-root',systemRoot,'--user-root',userRoot],{stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill());
 let info;
 const deadline=setTimeout(()=>child.kill(),5000);
 try{ info=await new Promise((resolve,reject)=>{
  let buffer='';child.stdout.on('data',chunk=>{buffer+=chunk.toString();if(buffer.includes('\n')){
   try{resolve(JSON.parse(buffer.split('\n')[0]));}catch(e){reject(e);}
  }});child.on('exit',code=>reject(Error('Server exited '+code)));
 });}finally{clearTimeout(deadline);}
 const url=`http://127.0.0.1:${info.port}`;
 const header={'X-FRB-Option-Token':info.token};
 const html=await fetch(url+'/');assert.equal(html.status,200);
 const script=await (await fetch(url+'/editor.js')).text();assert.ok(script.includes('class GenericEditor'));
 const contract=await fetch(url+'/field_contract.mjs');assert.equal(contract.status,200);assert.match(contract.headers.get('content-type'),/javascript/);assert.match(await contract.text(),/export function matchesVisibility/);
 assert.equal((await fetch(url+'/api/options')).status,403);
 const doc=await (await fetch(url+'/api/compose?id=webview',{headers:header})).json();
 assert.deepEqual(Object.keys(doc.edited),['remember_login','new_tab_url']);
 await assert.rejects(stat(path.join(userRoot,'webview_settings.json')),{code:'ENOENT'});
 const jsonBody={edited:doc.edited,revision:doc.revision};
 const denied=await fetch(url+'/api/save?id=webview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(jsonBody)});
 assert.equal(denied.status,403);
 const saved=await fetch(url+'/api/save?id=webview',{method:'POST',headers:{...header,'Content-Type':'application/json'},body:JSON.stringify(jsonBody)});
 assert.equal(saved.status,200);
 assert.deepEqual(JSON.parse(await readFile(path.join(userRoot,'webview_settings.json'),'utf8')),doc.edited);
 const stale=await fetch(url+'/api/save?id=webview',{method:'POST',headers:{...header,'Content-Type':'application/json'},body:JSON.stringify(jsonBody)});
 assert.equal(stale.status,409);
});

test('Forger startup diagnostics are authenticated, bounded, numeric-only and once per session',async t=>{
 const base=await mkdtemp(path.join(os.tmpdir(),'frb-forger-metrics-'));
 const {systemRoot}=await createLaunchFixture(base),userRoot=path.join(base,'user');
 const file=path.join(base,'sample.json');
 await cp(path.join(studioRoot,'../FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json'),file);
 const original=await readFile(file);
 const child=spawn(process.execPath,[path.join(studioRoot,'tools','option_settings','server.mjs'),'--studio-root',studioRoot,'--system-root',systemRoot,'--user-root',userRoot,'--document',file],{stdio:['ignore','pipe','pipe']});
 t.after(async()=>{child.kill();await rm(base,{recursive:true,force:true});});
 const records=[];let buffer='';
 const info=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Server startup timeout')),5000);
  child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code));});
  child.stdout.on('data',chunk=>{
   buffer+=chunk.toString();while(buffer.includes('\n')){
    const i=buffer.indexOf('\n');const record=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);records.push(record);
    if(record.port){clearTimeout(timer);resolve(record);}
   }
  });
 });
 const url='http://127.0.0.1:'+info.port;
 const header={'X-FRB-Option-Token':info.token,'Content-Type':'application/json'};
 const post=(body,headers=header)=>fetch(url+'/api/diagnostics/startup',{method:'POST',headers,body:JSON.stringify(body)});
 const metrics={success:1,ready_ms:300.123456,finished_ms:301,visible_at_ready:1,slowest_js_index:0,slowest_js_ms:20,markdown_chars:100};
 const summary={kind:'summary',metrics};
 assert.equal((await post(summary,{'Content-Type':'application/json'})).status,403);
 assert.equal((await post(summary,{...header,Origin:'https://example.com'})).status,403);
 assert.equal((await post({kind:['summary'],metrics})).status,400);
 assert.equal((await post({kind:'summary',metrics:{...metrics,secret:'content'}})).status,400);
 assert.equal((await post({kind:'summary',metrics:{...metrics,ready_ms:-1}})).status,400);
 assert.equal((await post({kind:'summary',metrics:{...metrics,ready_ms:302}})).status,400);
 assert.equal((await post({...summary,extra:'x'.repeat(5000)})).status,413);
 assert.equal((await post(summary)).status,200);
 assert.equal((await post(summary)).status,200);
 assert.equal((await post({kind:'frame',metrics:{frame_ms:330,visible:1}})).status,200);
 assert.equal((await post({kind:'frame',metrics:{frame_ms:330,visible:1}})).status,200);
 const deadline=Date.now()+2000;
 while(records.length<3&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
 assert.equal(records.length,3);
 assert.equal(records[1].trace,'web.startup.summary');
 assert.deepEqual(records[1].metrics,{...metrics,ready_ms:300.123});
 assert.match(records[1].slowest_js,/codemirror\.js$/);
 assert.deepEqual(records[2],{trace:'web.startup.frame',metrics:{frame_ms:330,visible:1}});
 const doc=await fetch(url+'/api/compose?id=document',{headers:header});
 assert.equal(doc.status,200);assert.equal((await doc.json()).mode,'document');
 assert.deepEqual(await readFile(file),original);
});

test('Markdown startup asset collection preserves load order and shared reuse',async()=>{
 const {markdownStyles,markdownScripts}=await import('../../components/generic_editor/markdown_assets.mjs');
 const {prepareMarkdownFields}=await import('../../components/generic_editor/markdown_field.mjs');
 const seen=[];
 const prevDocument=global.document,prevWindow=global.window;
 global.document={createElement:tag=>({tag}),head:{append(node){seen.push(node.href||node.src);queueMicrotask(()=>node.onload());}}};
 class Registry{register(){return this;}}
 global.window={FRBDataExplorer:{},FRBDataSource:{Registry,SQLiteAdapter:class{},JSONAdapter:class{},TreasureAdapter:class{}},FRBDocumentCommands:class{}};
 try{
  const metrics={};
  await prepareMarkdownFields(()=>{},metrics);
  assert.deepEqual(seen,[...markdownStyles,...markdownScripts]);
  assert.equal(metrics.assets_reused,0);
  assert.equal(metrics.css_count,markdownStyles.length);
  assert.equal(metrics.js_count,markdownScripts.length);
  assert.equal(metrics.mermaid_loaded,1);
  for(const k of ['css_ms','js_ms','registry_ms','slowest_js_ms'])assert.ok(Number.isFinite(metrics[k])&&metrics[k]>=0,k);
  assert.ok(metrics.slowest_js_index>=0&&metrics.slowest_js_index<markdownScripts.length);
  const reused={};
  await prepareMarkdownFields(()=>{},reused);
  assert.deepEqual(reused,{assets_reused:1});
  assert.equal(seen.length,markdownStyles.length+markdownScripts.length);
 }finally{global.document=prevDocument;global.window=prevWindow;}
});
