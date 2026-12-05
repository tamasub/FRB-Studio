import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {composeDocument,saveDocument} from '../../components/generic_editor/document_core.mjs';
const template=new URL('./fixtures/frb_treasure_box_inline_legacy.json',import.meta.url);
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'frb-array-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const original=JSON.parse(await readFile(template,'utf8'));original.extra={keep:true};
 const documentFile=path.join(root,'宝箱.json');await writeFile(documentFile,JSON.stringify(original));
 return {args:{documentFile,studioRoot:root},documentFile,original};
}
test('Treasure Box: compose, no-op, add/edit/reorder, retain inline definition and unrelated properties',async t=>{
 const {args,documentFile,original}=await fixture(t);const bytes=await readFile(documentFile);const doc=await composeDocument(args);
 await saveDocument(args,doc);assert.deepEqual(await readFile(documentFile),bytes);
 const row={...doc.edited.data_sources[0],caption:'Zenn記事一覧',url:'https://example.invalid/zenn',data_type:'zenn_articles'};
 doc.edited.data_sources.unshift(row);const saved=await saveDocument(args,doc);
 assert.deepEqual(saved.edited.data_sources,[row,original.data_sources[0]]);
 assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')),{...original,data_sources:saved.edited.data_sources});
 await assert.rejects(saveDocument(args,doc),{code:'STALE_REVISION'});
});
test('invalid arrays, primitive items, missing child fields and required/type violations cannot write',async t=>{
 const {args,documentFile}=await fixture(t);const doc=await composeDocument(args);const bytes=await readFile(documentFile);const row=doc.edited.data_sources[0];
 for(const value of [{},[3],[{}],[{...row,caption:'  '}],[{...row,url:42}],[{...row,output_template:null}],[{...row,hidden:9007199254740992}]]){
  await assert.rejects(saveDocument(args,{...doc,edited:{data_sources:value}}));assert.deepEqual(await readFile(documentFile),bytes);
 }
});
test('child schema rejects malformed declarations and unsupported field types',async t=>{
 const {args,documentFile,original}=await fixture(t);
 for(const modify of [f=>delete f.new_item,f=>f.columns=[{field:'__proto__'}],f=>f.item_view_def.views[0].sections[0].fields[0].type='markdown-editor',f=>delete f.new_item.url]){
  const bad=structuredClone(original);modify(bad.view_def.views[0].sections[0].fields[0]);await writeFile(documentFile,JSON.stringify(bad));const bytes=await readFile(documentFile);await assert.rejects(composeDocument(args));assert.deepEqual(await readFile(documentFile),bytes);
 }
});
