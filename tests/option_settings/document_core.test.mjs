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

async function markdownFixture(t){
 const {args,documentFile}=await fixture(t);const md=documentFile.replace(/\.json$/,'.md');await rm(documentFile);
 const template=path.join(path.dirname(md),'template.json');await writeFile(template,JSON.stringify({view_def:{editor:'generic_editor',views:[{sections:[{type:'form',dataPath:'$',fields:[{field:'body',type:'markdown-editor'}]}]}]},body:'template'}));
 const raw='<div align="center">\r\n<h1>研究😀</h1>\r\n</div>\r\n\r\n## 本文\r\n';await writeFile(md,raw);return {args:{...args,documentFile:md,markdownTemplate:template},md,target:documentFile,raw};
}
test('Markdown normal save preserves bytes; explicit JSON conversion keeps original',async t=>{
 const {args,md,target,raw}=await markdownFixture(t);const doc=await composeDocument(args);assert.equal(doc.format,'md');assert.equal(doc.edited.body,raw);await assert.rejects(readFile(target),{code:'ENOENT'});
 const saved=await saveDocument(args,doc);assert.equal(saved.format,'md');assert.equal(await readFile(md,'utf8'),raw);await assert.rejects(readFile(target),{code:'ENOENT'});
 saved.edited.body+='追記';const mdSaved=await saveDocument(args,saved);assert.equal(await readFile(md,'utf8'),raw+'追記');
 const jsonSaved=await saveDocument(args,{...mdSaved,format:'json'});assert.equal(jsonSaved.format,'json');assert.equal(args.documentFile,target);assert.equal(JSON.parse(await readFile(target,'utf8')).body,raw+'追記');assert.equal(await readFile(md,'utf8'),raw+'追記');
 jsonSaved.edited.body+='後続';await saveDocument(args,jsonSaved);assert.equal(JSON.parse(await readFile(target,'utf8')).body,raw+'追記後続');assert.equal(await readFile(md,'utf8'),raw+'追記');
});
test('conversion collision: no write before approval; changed target rejects approval',async t=>{
 const {args,md,target,raw}=await markdownFixture(t);const doc=await composeDocument(args);await writeFile(target,'existing');const request={...doc,format:'json'};const p=await saveDocument(args,request);assert.equal(p.confirmation.overwrite,true);assert.equal(await readFile(target,'utf8'),'existing');assert.equal(args.documentFile,md);
 await writeFile(target,'other');await assert.rejects(saveDocument(args,{...request,confirmation:p.confirmation.token}),{code:'STALE_REVISION'});assert.equal(await readFile(target,'utf8'),'other');const next=await saveDocument(args,request);await saveDocument(args,{...request,confirmation:next.confirmation.token});assert.equal(JSON.parse(await readFile(target,'utf8')).body,raw);
});
test('Markdown loss preview, cancel by not committing, approve conversion; source fence examples ignored',async t=>{
 const {args,md,target,raw}=await markdownFixture(t);const doc=await composeDocument(args);const rich='```frb-table\n'+JSON.stringify({version:1,rows:[['A'],['B']],align:['left'],sizes:{rows:[20,null],cols:[120]},styles:{table:{background:'#ff0000'},rows:[{},{}],cells:[[{}],[{}]]}})+'\n```';
 doc.edited.body=raw+'\r\n'+rich+'\n<box>\n中身\n</box>\n';const p=await saveDocument(args,doc);assert.equal(await readFile(md,'utf8'),raw);assert.ok(p.confirmation.warnings.some(w=>w.message.includes('列幅')));assert.ok(p.confirmation.warnings.some(w=>w.message.includes('背景色')));assert.ok(p.confirmation.warnings.some(w=>w.message.includes('レイアウト')));
 await assert.rejects(saveDocument(args,{...doc,edited:{body:'changed'},confirmation:p.confirmation.token}),{code:'STALE_REVISION'});
 const saved=await saveDocument(args,{...doc,confirmation:p.confirmation.token});assert.equal(saved.format,'md');assert.ok(saved.edited.body.includes('| A |'));assert.ok(saved.edited.body.includes('中身'));assert.ok(!saved.edited.body.includes('frb-table'));assert.ok(!saved.edited.body.includes('<box>'));await assert.rejects(readFile(target),{code:'ENOENT'});
 saved.edited.body='````text\n'+rich+'\n<box>\n</box>\n````';const fenced=await saveDocument(args,saved);assert.equal(fenced.edited.body,saved.edited.body);assert.ok(!fenced.confirmation);
});
test('JSON -> Markdown: additional metadata warns, original JSON preserved',async t=>{
 const {args,md,target,raw}=await markdownFixture(t);const doc=await composeDocument(args);await saveDocument(args,{...doc,format:'json'});const data=JSON.parse(await readFile(target,'utf8'));data.extra={value:1};await writeFile(target,JSON.stringify(data));const before=await readFile(target);const json=await composeDocument(args);json.edited.body+='新規';const p=await saveDocument(args,{...json,format:'md'});assert.equal(p.confirmation.overwrite,true);assert.ok(p.confirmation.warnings.some(w=>w.message.includes('extra')));assert.equal(await readFile(md,'utf8'),raw);const saved=await saveDocument(args,{...json,format:'md',confirmation:p.confirmation.token});assert.equal(saved.format,'md');assert.equal(await readFile(md,'utf8'),raw+'新規');assert.deepEqual(await readFile(target),before);
});
test('Markdown BOM and stale source preservation',async t=>{
 const {args,md,raw}=await markdownFixture(t);const bytes=Buffer.from('\ufeff'+raw);await writeFile(md,bytes);const doc=await composeDocument(args);await saveDocument(args,doc);assert.deepEqual(await readFile(md),bytes);doc.edited.body+='x';const saved=await saveDocument(args,doc);assert.equal(await readFile(md,'utf8'),'\ufeff'+raw+'x');await writeFile(md,raw);await assert.rejects(saveDocument(args,saved),{code:'STALE_REVISION'});
});
