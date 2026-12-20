import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {composeDocument,saveDocument} from '../../components/generic_editor/document_core.mjs';
const K=globalThis.FRBKeyboarderExPathField;
const spec=(field='zenn_articles_root',dataPath='$.variables')=>({type:'file-select',field,dataPath,caption:'フォルダー',selection_mode:'folder',initial:{type:'Files_Exp_Root'},context_menu:true});
async function fixture(t,{external=false,readonly=false}={}){
 const dir=await mkdtemp(path.join(tmpdir(),'kex-component-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const documentFile=path.join(dir,'test.json');
 const form={type:'form',dataPath:'$.form',fields:[{field:'path',type:'file-select',caption:'旧ラベル',unknown:'retain',initial_directory:'%Downloads%',filter:'*.zip'},{field:'hidden',type:'text',edit:{visible:false}}]};
 const viewDef={editor:'generic_editor',views:[{sections:[{type:'form',dataPath:'$',fields:[{field:'body',type:'markdown-editor',readonly}]},form]}]};
 if(external){await mkdir(path.join(dir,'defs'));await writeFile(path.join(dir,'defs','definition.json'),JSON.stringify(viewDef));}
 const original={view_def:external?'definition.json':viewDef,body:'本文\n\n'+K.source(spec()),variables:{zenn_articles_root:'F:/FRB/articles',extra:'keep',object:{},number:12},form:{path:'F:/file.zip',hidden:'protected'},unrelated:[1,2]};
 await writeFile(documentFile,JSON.stringify(original));
 return {args:{documentFile,studioRoot:dir,userProfile:'Z:/Users/Test'},original,documentFile};
}
test('same JSON binding: definition stays in Markdown, value is written only to target',async t=>{
 const {args,documentFile,original}=await fixture(t);
 const doc=await composeDocument(args);
 assert.equal(doc.pathBindings.values['variables.zenn_articles_root'],'F:/FRB/articles');
 assert.equal(doc.pathBindings.values['form.hidden'],undefined);
 assert.equal(doc.pathBindings.values['form.path'],undefined);
 const result=await saveDocument(args,{...doc,componentValues:{'variables.zenn_articles_root':'F:/New'}});
 assert.equal(result.pathBindings.values['variables.zenn_articles_root'],'F:/New');
 const actual=JSON.parse(await readFile(documentFile,'utf8'));
 assert.deepEqual(actual,{...original,variables:{...original.variables,zenn_articles_root:'F:/New'}});
});
test('insertion may create a string leaf; removal or rebinding never deletes previous values',async t=>{
 const {args,documentFile}=await fixture(t);
 let doc=await composeDocument(args);doc.edited.body+='\n\n'+K.source(spec('root','$.image_roots'));
 doc=await saveDocument(args,{...doc,componentValues:{'image_roots.root':'F:/FRB/images'}});
 assert.equal(doc.pathBindings.values['image_roots.root'],'F:/FRB/images');
 doc.edited.body=K.source(spec('another','$.image_roots'));
 doc=await saveDocument(args,{...doc,componentValues:{'image_roots.another':''}});
 assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')).image_roots,{root:'F:/FRB/images',another:''});
});
test('server rejects undeclared targets, prototype, metadata, forms including hidden, nonstring and stale revisions',async t=>{
 const {args,documentFile}=await fixture(t);const doc=await composeDocument(args);const bytes=await readFile(documentFile);
 const bad=[['variables','extra',false],['variables','number','x'],['variables','object','x'],['variables.number','child','x'],['form','path','x'],['form','hidden','x'],['','view_def','x'],['','__proto__.polluted','x'],['','unrelated','x']];
 for(const [base,field,value] of bad){
   const dataPath=base?'$.'+base:'$',key=base?base+'.'+field:field;
   await assert.rejects(saveDocument(args,{...doc,edited:{...doc.edited,body:K.source(spec(field,dataPath))},componentValues:{[key]:value}}),{code:'VALIDATION_FAILED'});
 }
 await assert.rejects(saveDocument(args,{...doc,componentValues:{'variables.extra':'x'}}),{code:'VALIDATION_FAILED'});
 assert.deepEqual(await readFile(documentFile),bytes);
 const result=await saveDocument(args,{...doc,componentValues:{'variables.zenn_articles_root':'F:/new'}});
 assert.notEqual(result.revision,doc.revision);
 await assert.rejects(saveDocument(args,{...doc,componentValues:{'variables.zenn_articles_root':'F:/stale'}}),{code:'STALE_REVISION'});
});
test('ordinary/nested/unclosed code does not authorize writes',async t=>{
 const {args}=await fixture(t);const doc=await composeDocument(args);const body=K.source(spec());
 for(const text of ['````text\n'+body+'\n````','- list\n  '+body.replaceAll('\n','\n  '),body.slice(0,-3),'<!--\n'+body+'\n-->','<box>\n'+body+'\n</box>','> '+body.replaceAll('\n','\n> ')]){
  assert.equal(K.scan(text).length,0,text);
  await assert.rejects(saveDocument(args,{...doc,edited:{...doc.edited,body:text},componentValues:{'variables.zenn_articles_root':'x'}}),{code:'VALIDATION_FAILED'});
 }
});
test('inline Form settings update only the field definition, not the value or unknown properties',async t=>{
 const {args,documentFile,original}=await fixture(t);const doc=await composeDocument(args);assert.equal(doc.viewDefEditable,true);
 const result=await saveDocument(args,{...doc,fieldDefinitionUpdates:{'form.path':{caption:'新ラベル',selection_mode:'folder',initial:{type:'Files_Exp_Root'},initial_directory:null,context_menu:true}}});
 const data=JSON.parse(await readFile(documentFile,'utf8')),expected=structuredClone(original),f=expected.view_def.views[0].sections[1].fields[0];
 Object.assign(f,{caption:'新ラベル',selection_mode:'folder',initial:{type:'Files_Exp_Root'},context_menu:true});delete f.initial_directory;
 assert.deepEqual(data,expected);assert.notEqual(result.revision,doc.revision);
 for(const bad of [{field:'other'},{type:'text'},{selection_mode:'invalid'},{initial:{type:'Path',path:''}}])await assert.rejects(saveDocument(args,{...result,fieldDefinitionUpdates:{'form.path':bad}}),{code:'VALIDATION_FAILED'});
 assert.deepEqual(JSON.parse(await readFile(documentFile,'utf8')),expected);
});
test('external Form definition and read-only Markdown cannot be changed',async t=>{
 const f=await fixture(t,{external:true,readonly:true}),doc=await composeDocument(f.args);assert.equal(doc.viewDefEditable,false);assert.equal(doc.pathBindings,undefined);
 await assert.rejects(saveDocument(f.args,{...doc,fieldDefinitionUpdates:{'form.path':{caption:'no'}}}),{code:'VALIDATION_FAILED'});
 await assert.rejects(saveDocument(f.args,{...doc,componentValues:{'variables.zenn_articles_root':'no'}}),{code:'VALIDATION_FAILED'});
 assert.deepEqual(JSON.parse(await readFile(f.documentFile,'utf8')),f.original);
});
