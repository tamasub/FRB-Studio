import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {composeDocument,saveDocument,prepareDocumentAction} from '../../components/generic_editor/document_core.mjs';
const R=globalThis.FRBFieldRegistry;
const textbox=(field='note',dataPath='$.data')=>({type:'text',field,dataPath,caption:'備考',placeholder:'入力してください'});
const picker=(field='path',dataPath='$.data')=>({type:'file-select',field,dataPath,caption:'パス',selection_mode:'folder'});
async function fixture(t){
 const dir=await mkdtemp(path.join(tmpdir(),'frb-textbox-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const documentFile=path.join(dir,'test.json');
 const view_def={editor:'generic_editor',actions:[{id:'trial',caption:'Trial',script:'./trial.py'}],views:[{sections:[
  {type:'form',dataPath:'$',fields:[{field:'body',type:'markdown-editor'}]},
  {type:'form',dataPath:'$.form',fields:[{type:'text',field:'title',caption:'タイトル',unknown:'retain'},{type:'text',field:'hidden',edit:{visible:false}}]}
 ]}]};
 const original={view_def,body:'テスト\n\n'+R.source(textbox())+'\n\n'+R.source(picker()),data:{note:'初期値',path:'F:/before',numeric:12},form:{title:'form value',hidden:'do not edit'},unknown:[1,2]};
 await writeFile(documentFile,JSON.stringify(original));
 return {args:{studioRoot:dir,documentFile,userProfile:'C:\\Users\\Test'},documentFile,original};
}
test('TextBox is a small branch-free strategy; shared hosts have no TextBox-specific route',async()=>{
 const source=await readFile(new URL('../../components/text_box/text_box.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/\b(?:if|switch)\s*\(|\?/);
 for(const file of ['generic_editor/editor.js','markdown_editor/markdown_editor.js','slash_menu/slash_menu.js','generic_editor/document_core.mjs']){
  const code=await readFile(new URL('../../components/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(code,/\bTextBox\b|['"]textbox['"]/);
 }
 assert.equal(R.requireType('text').valuePolicy,'literal');
 assert.equal(R.requireType('file-select').valuePolicy,'portable-path');
 assert.equal(R.parse(R.source(textbox())).field,'note');
});
test('TextBox and path selection share binding, while native-looking TextBox text stays literal',async t=>{
 const {args,documentFile,original}=await fixture(t);
 let doc=await composeDocument(args);const before=await readFile(documentFile);
 await saveDocument(args,doc);assert.deepEqual(await readFile(documentFile),before);
 const value='C:\\Users\\Test\\literal %USERPROFILE% 日本語';
 const snapshot=await prepareDocumentAction(args,{...doc,action_id:'trial',componentValues:{'data.note':value,'data.path':'C:\\Users\\Test\\picked'}});
 assert.equal(snapshot.snapshot.data.note,value);assert.equal(snapshot.snapshot.data.path,'C:\\Users\\Test\\picked');assert.deepEqual(await readFile(documentFile),before);
 doc=await saveDocument(args,{...doc,componentValues:{'data.note':value,'data.path':'C:\\Users\\Test\\picked'}});
 const actual=JSON.parse(await readFile(documentFile,'utf8'));
 assert.deepEqual(actual,{...original,data:{...original.data,note:value,path:'%USERPROFILE%\\picked'}});
 assert.equal(doc.pathBindings.values['data.note'],value);
});
test('registered TextBox settings edit definition only; unknown properties are retained',async t=>{
 const {args,documentFile,original}=await fixture(t);let doc=await composeDocument(args);
 doc=await saveDocument(args,{...doc,fieldDefinitionUpdates:{'form.title':{caption:'新ラベル',placeholder:'入力'}}});
 const expected=structuredClone(original);Object.assign(expected.view_def.views[0].sections[1].fields[0],{caption:'新ラベル',placeholder:'入力'});
 assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')),expected);
 const bytes=await readFile(documentFile);
 for(const patch of [{placeholder:12},{dataPath:'$.elsewhere'},{field:'other'},{type:'file-select'}])await assert.rejects(saveDocument(args,{...doc,fieldDefinitionUpdates:{'form.title':patch}}),{code:'VALIDATION_FAILED'});
 assert.deepEqual(await readFile(documentFile),bytes);
});
test('invalid values, conflicting storage contracts and unsafe bindings fail without persistence',async t=>{
 const {args,documentFile}=await fixture(t),doc=await composeDocument(args),bytes=await readFile(documentFile);
 for(const value of [42,[],{},'line one\nline two'])await assert.rejects(saveDocument(args,{...doc,componentValues:{'data.note':value}}),{code:'VALIDATION_FAILED'});
 for(const [spec,key] of [[textbox('body','$'),'body'],[textbox('hidden','$.form'),'form.hidden'],[textbox('numeric'),'data.numeric'],[textbox('title','$.form'),'form.title']]){
  await assert.rejects(saveDocument(args,{...doc,edited:{...doc.edited,body:R.source(spec)},componentValues:{[key]:'bad'}}),{code:'VALIDATION_FAILED'});
 }
 await assert.rejects(saveDocument(args,{...doc,edited:{...doc.edited,body:doc.edited.body+'\n\n'+R.source(picker('note'))},componentValues:{'data.note':'ambiguous'}}),{code:'VALIDATION_FAILED'});
 assert.deepEqual(await readFile(documentFile),bytes);
});
test('new binding is created after save, previous value is preserved when deleting the block',async t=>{
 const {args,documentFile}=await fixture(t);let doc=await composeDocument(args);doc.edited.body+='\n\n'+R.source(textbox('new_value'));
 doc=await saveDocument(args,{...doc,componentValues:{'data.new_value':'創造'}});
 doc.edited.body='本文だけ';
 await saveDocument(args,doc);
 assert.equal(JSON.parse(await readFile(documentFile,'utf8')).data.new_value,'創造');
});
