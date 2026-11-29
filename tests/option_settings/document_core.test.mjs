import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {composeDocument,saveDocument} from '../../components/generic_editor/document_core.mjs';
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'frb-doc-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const studioRoot=path.join(root,'studio');await mkdir(path.join(studioRoot,'defs'),{recursive:true});
 const definition=path.join(studioRoot,'defs','doc.json');const documentFile=path.join(root,'日本語 100%.json');
 const view={editor:'generic_editor',views:[{sections:[{type:'form',dataPath:'$',fields:[{field:'title',type:'text'},{field:'body',type:'markdown-editor'},{field:'note',type:'textarea',readonly:true}]}]}]};
 const original={view_def:'doc.json',title:'研究',body:'# 表\n\n| a | b |\n| --- | --- |\n| a | b |',note:'原文\r\n😀',hidden:{a:[1,2],b:true}};
 await writeFile(definition,JSON.stringify(view));await writeFile(documentFile,JSON.stringify(original));
 return {args:{studioRoot,documentFile},definition,view,original,documentFile};
}
test('read and no-op save preserve exact bytes; actual save preserves unexposed data and Markdown',async t=>{
 const {args,original,documentFile}=await fixture(t);const before=await readFile(documentFile);const doc=await composeDocument(args);assert.equal(doc.mode,'document');assert.equal(doc.edited.note,original.note);
 await saveDocument(args,doc);assert.deepEqual(await readFile(documentFile),before);
 doc.edited.body+='\n<box>\n**日本語😀**\n</box>';const result=await saveDocument(args,doc);assert.equal(result.edited.body,doc.edited.body);assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')),{...original,body:doc.edited.body});
});
test('stale external file or ViewDef rejects saves',async t=>{
 const {args,original,documentFile,definition,view}=await fixture(t);const a=await composeDocument(args);await writeFile(documentFile,JSON.stringify({...original,hidden:42}));await assert.rejects(saveDocument(args,a),{code:'STALE_REVISION'});const b=await composeDocument(args);await writeFile(definition,JSON.stringify({...view,app:{name:'changed'}}));await assert.rejects(saveDocument(args,b),{code:'STALE_REVISION'});assert.equal(JSON.parse(await readFile(documentFile,'utf8')).hidden,42);
});
test('unknown fields, read-only edits and invalid types fail without writes',async t=>{
 const {args,documentFile}=await fixture(t);const doc=await composeDocument(args);const before=await readFile(documentFile);for(const bad of [{...doc.edited,hidden:3},{...doc.edited,note:'changed'},{...doc.edited,body:2}])await assert.rejects(saveDocument(args,{...doc,edited:bad}));assert.deepEqual(await readFile(documentFile),before);
});
test('existing lock prevents writes and legacy ViewDef is rejected',async t=>{
 const {args,documentFile,definition,view}=await fixture(t);const doc=await composeDocument(args);await writeFile(documentFile+'.lock','');await assert.rejects(saveDocument(args,doc),{code:'LOCKED'});await writeFile(definition,JSON.stringify({...view,editor:'studio'}));await assert.rejects(composeDocument(args));
});

async function inlineFixture(t){
 const f=await fixture(t);f.original.view_def=f.view;
 await rm(f.definition);await writeFile(f.documentFile,JSON.stringify(f.original));return f;
}
test('inline ViewDef works without a defs file; no-op and edited saves retain definition',async t=>{
 const {args,original,documentFile,view}=await inlineFixture(t);
 const before=await readFile(documentFile);const doc=await composeDocument(args);
 assert.deepEqual(doc.viewDef,view);assert.equal(doc.edited.body,original.body);assert.equal('view_def' in doc.edited,false);
 await saveDocument(args,doc);assert.deepEqual(await readFile(documentFile),before);
 doc.edited.body+='\n\n**内部定義😀**';const saved=await saveDocument(args,doc);
 assert.deepEqual(saved.viewDef,view);assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')),{...original,body:doc.edited.body});
 assert.notEqual(saved.revision,doc.revision);
});
test('inline definition changes invalidate pending saves',async t=>{
 const {args,original,documentFile}=await inlineFixture(t);const old=await composeDocument(args);
 original.view_def.views[0].sections[0].fields[0].caption='変更後';await writeFile(documentFile,JSON.stringify(original));const bytes=await readFile(documentFile);
 old.edited.body='stale';await assert.rejects(saveDocument(args,old),{code:'STALE_REVISION'});assert.deepEqual(await readFile(documentFile),bytes);
});
test('inline ViewDef cannot edit itself or be injected through save',async t=>{
 const {args,original,documentFile}=await inlineFixture(t);const doc=await composeDocument(args);const before=await readFile(documentFile);
 await assert.rejects(saveDocument(args,{...doc,edited:{...doc.edited,view_def:{editor:'studio'}}}));assert.deepEqual(await readFile(documentFile),before);
 for(const field of ['view_def','view_def.editor']){
  const bad=structuredClone(original);bad.view_def.views[0].sections[0].fields.push({field,type:'text'});await writeFile(documentFile,JSON.stringify(bad));
  await assert.rejects(composeDocument(args),/view_defは編集対象にできません/);
 }
});
test('malformed or unsupported inline definitions do not resolve or write',async t=>{
 const {args,original,documentFile}=await inlineFixture(t);
 for(const view_def of [null,[],{},42,{editor:'studio'}, {editor:'generic_editor',views:[]}]){
  await writeFile(documentFile,JSON.stringify({...original,view_def}));const before=await readFile(documentFile);
  await assert.rejects(composeDocument(args));assert.deepEqual(await readFile(documentFile),before);
 }
});
