import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {composeDocument,saveDocument} from '../../components/generic_editor/document_core.mjs';
const sample=new URL('../../../FRB_Launch/examples/FRBTreasureBoxGreatGrandchild_横からつまめ.json',import.meta.url);
const fields=d=>d.views[0].sections[0].fields;
async function fixture(t,modify=()=>{}){
  const dir=await mkdtemp(path.join(tmpdir(),'frb-id-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const original=JSON.parse(await readFile(sample,'utf8'));modify(original);
  const documentFile=path.join(dir,'宝箱.json');await writeFile(documentFile,JSON.stringify(original));
  return {args:{documentFile,studioRoot:dir},documentFile,original};
}
test('flat ID definitions: 4 levels, no-op bytes, nested update, unchanged definitions/unknown data',async t=>{
  const {args,documentFile,original}=await fixture(t,d=>{d.unrelated={keep:true};d.data_sources[0].children[0].children[0].unknown='保持';});
  const before=await readFile(documentFile);const doc=await composeDocument(args);
  assert.deepEqual(doc.viewDefs,original.view_defs);assert.deepEqual(doc.viewDef,original.view_defs.treasure_box);
  assert.equal(Object.keys(doc.viewDefs).length,4);
  for(const def of Object.values(doc.viewDefs))for(const field of fields(def))assert.ok(!Object.hasOwn(field,'item_view_def')&&!Object.hasOwn(field,'new_item'));
  await saveDocument(args,doc);assert.deepEqual(await readFile(documentFile),before);
  doc.edited.data_sources[0].children[0].children[0].memo='横から編集';
  await saveDocument(args,doc);
  const saved=JSON.parse(await readFile(documentFile,'utf8'));
  assert.deepEqual(saved,{...original,data_sources:doc.edited.data_sources});
  assert.equal(saved.data_sources[0].children[0].children[0].unknown,'保持');
  await assert.rejects(saveDocument(args,doc),{code:'STALE_REVISION'});
});
test('same ID at multiple depths and distinct IDs within same array; no definition recursion',async t=>{
  const {args,original}=await fixture(t,d=>{
    const grandchildren=d.data_sources[0].children;
    grandchildren.push({view_def_id:'great_grandchild',memo:'同じ配列の別ViewDef'});
    grandchildren[0].children.push({view_def_id:'grandchild',label:'再利用',children:[{view_def_id:'great_grandchild',memo:'さらに深い'}]});
  });
  const doc=await composeDocument(args);assert.deepEqual(doc.edited.data_sources,original.data_sources);
  doc.edited.data_sources[0].children[0].children[1].children[0].memo='さらに深い編集';
  const saved=await saveDocument(args,doc);assert.deepEqual(saved.edited,doc.edited);
});
test('missing/invalid/unknown object IDs, wrong editor, required/type errors fail without writes',async t=>{
  const {args,documentFile}=await fixture(t);const before=await readFile(documentFile);const doc=await composeDocument(args);
  for(const alter of [row=>delete row.view_def_id,row=>row.view_def_id='unknown',row=>row.view_def_id='constructor',row=>row.view_def_id=null,row=>row.view_def_id='grandchild',row=>row.memo='',row=>row.memo=123]){
    const edited=structuredClone(doc.edited);alter(edited.data_sources[0].children[0].children[0]);
    await assert.rejects(saveDocument(args,{...doc,edited}));assert.deepEqual(await readFile(documentFile),before);
  }
  const original=JSON.parse(before);
  for(const alter of [d=>d.view_def_id='missing',d=>delete d.view_defs,d=>d.view_defs.great_grandchild.editor='other',d=>fields(d.view_defs.great_grandchild).push({field:'view_def_id',type:'text'}),d=>fields(d.view_defs.great_grandchild)[0].type='markdown-editor']){
    const d=structuredClone(original);alter(d);await writeFile(documentFile,JSON.stringify(d));const bytes=await readFile(documentFile);await assert.rejects(composeDocument(args));assert.deepEqual(await readFile(documentFile),bytes);
  }
});
test('definition changes invalidate pending edits; depth guard applies to actual ID-linked data',async t=>{
  const {args,documentFile,original}=await fixture(t);const doc=await composeDocument(args);
  const changed=structuredClone(original);changed.view_defs.great_grandchild.app.name='外部変更';await writeFile(documentFile,JSON.stringify(changed));
  await assert.rejects(saveDocument(args,doc),{code:'STALE_REVISION'});
  let item=changed.data_sources[0].children[0];
  for(let i=0;i<6;i++){const next={view_def_id:'grandchild',label:String(i),children:[]};item.children=[next];item=next;}
  await writeFile(documentFile,JSON.stringify(changed));await assert.rejects(composeDocument(args),/最大深さ/);
});
