import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {createJSONBrowser} from './json_browse.mjs';
const tmp=await mkdtemp(path.join(os.tmpdir(),'airgrid-direct-'));
try{
 const doc=path.join(tmp,'document'),other=path.join(tmp,'other'),outside=path.join(tmp,'outside');
 for(const dir of [doc,other,outside])await mkdir(dir);
 for(const [dir,value] of [[doc,'document'],[other,'other'],[outside,'outside']])await writeFile(path.join(dir,'same.json'),JSON.stringify({value}));
 const browser=createJSONBrowser([{label:'doc',path:doc},{label:'other',path:other}],doc);
 assert.deepEqual(await browser.resolve('same.json'),{root:{value:'document'}});
 assert.deepEqual(await browser.resolve(path.join(other,'same.json')),{root:{value:'other'}});
 await assert.rejects(browser.resolve(path.join(outside,'same.json')));
 await assert.rejects(browser.resolve('../outside/same.json'));
 await assert.rejects(browser.resolve('missing.json'));
 await assert.rejects(browser.resolve('same.txt'));
 const exp=createJSONBrowser([{label:'doc',path:doc},{label:'other',path:other}],doc,[{label:'Exp root',path:other}]);
 const rootItems=await exp.browse();assert.equal(rootItems.length,1);assert.match(rootItems[0].label,/^Exp root/);const files=await exp.browse(rootItems[0].id);assert.equal((await exp.selectedPath(files[0].id)).path,path.join(other,'same.json'));assert.deepEqual(await exp.resolve('same.json'),{root:{value:'document'}});await assert.rejects(exp.resolve(path.join(outside,'same.json')));
 console.log('PASS: Exp root browse list, canonical selected path and separate direct resolution');
 console.log('PASS: document-relative exact path, identical filenames, absolute allowed path, outside/missing/non-JSON rejected');
}finally{await rm(tmp,{recursive:true,force:true});}
