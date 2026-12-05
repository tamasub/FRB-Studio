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
