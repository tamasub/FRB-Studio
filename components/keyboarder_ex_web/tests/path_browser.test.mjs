import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,utimes,symlink,realpath} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createPathBrowser} from '../path_browser.mjs';

async function fixture(t){
 const base=await realpath(await mkdtemp(path.join(os.tmpdir(),'keyboarder-ex-')));
 t.after(()=>rm(base,{recursive:true,force:true}));
 const downloads=path.join(base,'Downloads'),exp=path.join(base,'FRB'),folder=path.join(downloads,'folder');
 for(const p of [downloads,exp,folder])await mkdir(p);
 const first=path.join(downloads,'new.ZIP'),second=path.join(downloads,'old.zip'),text=path.join(downloads,'text.txt');
 await writeFile(first,'new');await writeFile(second,'old');await writeFile(text,'text');await utimes(second,1,1);
 await writeFile(path.join(folder,'inside.zip'),'inside');
 const roots=[{label:'FRB実験',path:exp},{label:'Downloads',path:downloads}];
 return {base,downloads,exp,folder,first,second,text,roots,browser:createPathBrowser({roots,downloads,drives:async()=>[{label:'Drive',path:base}],userProfile:base})};
}
test('three initial points, root order, folder-only and file-inclusive mode',async t=>{
 const f=await fixture(t),b=f.browser;
 const drives=await b.start({mode:'folder'});assert.equal(drives.rootType,'Drives');assert.deepEqual(drives.items.map(r=>r.label),['Drive']);
 const exp=await b.start({initial:{type:'Files_Exp_Root'},mode:'folder'});assert.deepEqual(exp.items.map(r=>r.label),['FRB実験','Downloads']);
 const children=await b.browse({id:exp.items[1].id,mode:'folder'});assert.deepEqual(children.items.map(r=>r.label),['folder']);
 const chosen=await b.choose({id:children.items[0].id,mode:'folder'});assert.equal(chosen.kind,'folder');assert.equal(chosen.path,f.folder);
 await assert.rejects(b.choose({id:children.items[0].id,selectFolders:false}));
 const all=await b.start({initial:{type:'Path',path:f.downloads},mode:'file_and_folder'});assert.equal(all.folder.path,f.downloads);assert.deepEqual(all.items.map(x=>x.kind),['folder','file','file','file']);
 const fromFile=await b.start({initial:{type:'Path',path:f.first},filter:'*.zip'});assert.equal(fromFile.items.find(x=>x.id===fromFile.selectedId).path,f.first);
 const parent=await b.browse({id:fromFile.parent.id});assert.equal(parent.folder.path,f.base);
 const invalid=await b.start({initial:{type:'Path',path:path.join(f.base,'missing')}});assert.equal(invalid.rootType,'Drives');assert.match(invalid.notice,/初期パス/);
 await assert.rejects(b.start({initial:{type:'unknown'}}));
});
test('legacy Downloads filter, newest first, portable selection and no data change',async t=>{
 const f=await fixture(t),b=f.browser,opts={mode:'file_and_folder',filter:'*.zip',selectFolders:false};
 const view=await b.start({...opts,initial:{type:'Path',path:'%Downloads%'}});
 assert.deepEqual(view.items.map(x=>x.label),['new.ZIP','old.zip','folder']);
 assert.equal((await b.choose({...opts,id:view.items[0].id})).portablePath,'%USERPROFILE%'+path.sep+'Downloads'+path.sep+'new.ZIP');
 assert.equal((await b.browse({...opts,id:view.items[2].id})).items[0].label,'inside.zip');
 await assert.rejects(b.choose({...opts,id:view.items[2].id}),/選択できません/);
 await assert.rejects(b.choose({id:view.items[0].id,mode:'folder'}),/選択できません/);
 await assert.rejects(b.browse({id:'unissued'}));
 await assert.rejects(b.choose({id:'unissued'}));
 await assert.rejects(b.start({filter:'../*'}));
 assert.equal(await readFile(f.first,'utf8'),'new');
 assert.equal(await readFile(f.second,'utf8'),'old');
});
test('stale or substituted filesystem entries are rejected',async t=>{
 const f=await fixture(t),b=f.browser;
 const view=await b.start({initial:{type:'Path',path:f.downloads}});
 const id=view.items.find(e=>e.path===f.first).id;
 await rm(f.first);await assert.rejects(b.choose({id}));
 // Windows dev accounts can lack symlink privilege; only assert the substitution
 // if link creation itself succeeds.
 try{await symlink(f.text,f.first);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;return;}
 await assert.rejects(b.choose({id}),/変更されました/);
});
test('real loopback host uses registered Exp roots and protects path picker by token and document mode',async t=>{
 const f=await fixture(t),studio=fileURLToPath(new URL('../../../',import.meta.url)),sys=path.join(f.base,'config'),user=path.join(f.base,'user'),doc=path.join(f.base,'test.json');
 await mkdir(sys);await mkdir(user);await writeFile(doc,'{}');
 const child=spawn(process.execPath,[path.join(studio,'tools/option_settings/server.mjs'),'--studio-root',studio,'--system-root',sys,'--user-root',user,'--document',doc,'--downloads',f.downloads,'--exp-roots',JSON.stringify(f.roots)],{stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill());
 const info=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('server startup timeout')),5000);child.stdout.on('data',chunk=>{text+=chunk;if(text.includes('\n')){clearTimeout(timer);resolve(JSON.parse(text.split('\n')[0]));}});child.on('exit',code=>{clearTimeout(timer);reject(Error('server exit '+code));});});
 const url='http://127.0.0.1:'+info.port+'/api/files/path-picker',header={'Content-Type':'application/json','X-FRB-Option-Token':info.token};
 const post=(data,headers=header)=>fetch(url,{method:'POST',headers,body:JSON.stringify(data)});
 assert.equal((await post({action:'start'},{'Content-Type':'application/json'})).status,403);
 assert.equal((await post({action:'start'},{...header,Origin:'https://example.org'})).status,403);
 assert.equal((await post({action:'read'})).status,400);
 const response=await post({action:'start',initial:{type:'Files_Exp_Root'},mode:'folder'});assert.equal(response.status,200);
 const view=await response.json();assert.deepEqual(view.items.map(i=>i.label),['FRB実験','Downloads']);
 const selected=await post({action:'choose',id:view.items[0].id,mode:'folder'});assert.equal((await selected.json()).path,f.exp);
 assert.equal(await readFile(doc,'utf8'),'{}');
});
