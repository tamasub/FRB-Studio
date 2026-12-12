import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {imageConfig,storeImage,loadImage} from '../../tools/option_settings/image_storage.mjs';
import '../../components/markdown_editor/variable_resolver.js';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN5sAAAAASUVORK5CYII=';
test('recursive variables, document priority, unknown and cyclic reference',()=>{
 const r=globalThis.FRBVariableResolver;const vars={root:'/base',image_root:'%root%',title:'日本語',id:'%title%_%type%',type:'tech'};
 assert.equal(r.resolve('%image_root%/%id%',vars,{strict:true}).value,'/base/日本語_tech');
 assert.equal(r.resolve('%missing%',vars).value,'%missing%');assert.throws(()=>r.resolve('%missing%',vars,{strict:true}));assert.throws(()=>r.resolve('%a%',{a:'%b%',b:'%a%'},{strict:true}));
});
test('allowlisted root, Unicode storage name, unique writes, exact PNG read, no deletes',async()=>{
 const base=await mkdtemp(path.join(tmpdir(),'frb-image-'));try{
 const systemRoot=path.join(base,'system'),userRoot=path.join(base,'user'),root=path.join(base,'images');await mkdir(systemRoot);await mkdir(userRoot);
 await writeFile(path.join(systemRoot,'forger_image_roots.json'),JSON.stringify({image_roots:{images_Root_1:root},default_image_root:'images_Root_1',variables:{shared:'共通'}}));
 const cfg=await imageConfig({systemRoot,userRoot});assert.equal(cfg.variables.shared,'共通');assert.equal(cfg.default_image_root,'images_Root_1');
 const one=await storeImage(cfg,{root,storage:'日本語 空白',data:png});const two=await storeImage(cfg,{root,storage:'日本語 空白',data:png});assert.notEqual(one.name,two.name);
 assert.equal((await loadImage(cfg,{root,storage:'日本語 空白',name:one.name})).data,'data:image/png;base64,'+png);assert.equal((await readdir(path.join(root,'日本語 空白'))).length,2);
 for(const storage of ['../escape','a/b','a\\b','C:drive','CON','bad.','..'])await assert.rejects(storeImage(cfg,{root,storage,data:png}));
 await assert.rejects(storeImage(cfg,{root:base,storage:'escape',data:png}));await assert.rejects(storeImage(cfg,{root,storage:'a',data:'YWJj'}));await assert.rejects(loadImage(cfg,{root,storage:'日本語 空白',name:'../a.png'}));
 if(process.platform!=='win32'){await symlink(base,path.join(root,'link'));await assert.rejects(storeImage(cfg,{root,storage:'link',data:png}));}
 assert.equal((await readdir(path.join(root,'日本語 空白'))).length,2);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('storage variable normalization is local to folder names and rejects traversal',()=>{
 const r=globalThis.FRBVariableResolver, vars={title:'Markdown / Table Editor サンプル',type:'tech',alias:'%title%'};
 assert.equal(r.storageName('%title%',vars),'Markdown _ Table Editor サンプル');
 assert.equal(r.storageName('%type%_%alias%',vars),'tech_Markdown _ Table Editor サンプル');
 assert.equal(r.resolve('%title%',vars).value,vars.title);
 assert.equal(r.storageName('%title%',{title:'CON'}),'_CON');
 assert.equal(r.storageName('%title%',{title:'name.'}),'name_');
 for(const [expr,v] of [['../escape',vars],['%title%',{title:'../escape'}],['%missing%',vars],['%a%',{a:'%a%'}]])assert.throws(()=>r.storageName(expr,v));
});

test('Zenn folder config, sibling images, hash dedup and scoped references',async()=>{
 const {loadImageReference}=await import('../../tools/option_settings/image_storage.mjs');
 const base=await mkdtemp(path.join(tmpdir(),'frb-zenn-'));try{
 const systemRoot=path.join(base,'system'),userRoot=path.join(base,'user'),articles=path.join(base,'repo','articles'),images=path.join(base,'repo','images'),other=path.join(base,'other');
 for(const dir of [systemRoot,userRoot,articles,images,other])await mkdir(dir,{recursive:true});
 await writeFile(path.join(systemRoot,'forger_image_roots.json'),JSON.stringify({variables:{zenn_articles_root:articles},image_roots:{images_Root_FRB_Images:other},default_image_root:'images_Root_FRB_Images'}));
 // Old user config still receives the new system setting.
 await writeFile(path.join(userRoot,'forger_image_roots.json'),JSON.stringify({variables:{custom:'keep'},image_roots:{images_Root_FRB_Images:other},default_image_root:'images_Root_FRB_Images'}));
 const args={systemRoot,userRoot},doc=path.join(articles,'article.md'),cfg=await imageConfig(args,doc);
 assert.equal(cfg.zenn_image_root,images);assert.equal(cfg.variables.custom,'keep');assert.equal(cfg.default_image_root,'images_Root_FRB_Images');
 await mkdir(path.join(images,'old'));await writeFile(path.join(images,'old','既存 画像.png'),Buffer.from(png,'base64'));
 assert.equal((await loadImageReference(cfg,doc,'/images/old/'+encodeURIComponent('既存 画像.png'))).data,'data:image/png;base64,'+png);
 const a=await storeImage(cfg,{zenn:true,root:other,mode:'hash',data:png}),b=await storeImage(cfg,{zenn:true,mode:'hash',data:png});assert.deepEqual(a,b);assert.match(a.relative,/^[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{64}\.png$/);
 assert.equal((await readFile(path.join(images,a.relative))).toString('base64'),png);assert.deepEqual(await readdir(other),[]);
 assert.equal((await loadImageReference(cfg,doc,'/images/'+a.relative)).data,'data:image/png;base64,'+png);
 await writeFile(path.join(articles,'secret.png'),Buffer.from(png,'base64'));await assert.rejects(loadImageReference(cfg,doc,'/images/../articles/secret.png'));
 if(process.platform!=='win32'){await symlink(articles,path.join(images,'escape'));await assert.rejects(loadImageReference(cfg,doc,'/images/escape/secret.png'));}
 for(const file of [path.join(other,'normal.md'),path.join(articles,'other.json'),path.join(articles,'child','nested.md')]){
  const normal=await imageConfig(args,file);assert.equal(normal.zenn_image_root,undefined);await assert.rejects(storeImage(normal,{zenn:true,mode:'hash',data:png}));
 }
 await writeFile(path.join(userRoot,'forger_image_roots.json'),JSON.stringify({variables:{zenn_articles_root:other},image_roots:{}}));
 assert.equal((await imageConfig(args,doc)).zenn_image_root,undefined);assert.equal((await imageConfig(args,path.join(other,'x.md'))).zenn_image_root,path.join(base,'images'));
 }finally{await rm(base,{recursive:true,force:true});}
});

test('topics parses as editable string list in Zenn flow and block headers',async()=>{
 await import('../../components/document_properties/document_properties.js');
 const parse=globalThis.FRBDocumentProperties.parse;
 for(const src of ['topics: ["AI駆動開発","FRB"]','topics: [FRB, 思考拡張]','topics:\n  - FRB\n  - 思考拡張','topics: []']){
  const p=parse('---\n'+src+'\npublished: false\n---\n本文').properties[0];
  assert.equal(p.key,'topics');assert.equal(p.type,'list');assert.equal(p.editable,true);assert.ok(Array.isArray(p.value));
 }
});
