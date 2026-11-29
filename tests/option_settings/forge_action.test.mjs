import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {composeDocument,prepareDocumentAction,saveDocument} from '../../components/generic_editor/document_core.mjs';
import {documentActions} from '../../components/generic_editor/field_contract.mjs';
const action={id:'run',caption:'実行',script:'./run.py'};
function sample(){return {view_def:{editor:'generic_editor',views:[{sections:[{type:'form',dataPath:'$',fields:[{field:'title',type:'text',readOnly:true,lockable:true},{field:'body',type:'markdown-editor',readOnly:true},{field:'zip_path',type:'file-select'}]}]}],actions:[action,{id:'draft',caption:'準備中'}]},title:'原文',body:'固定',zip_path:'',hidden:{keep:1}};}
async function fixture(fn){const root=await mkdtemp(path.join(tmpdir(),'forge-'));try{const documentFile=path.join(root,'日本語.json');const data=sample();await writeFile(documentFile,JSON.stringify(data));await fn({documentFile,studioRoot:root},data);}finally{await rm(root,{recursive:true,force:true});}}
test('defaults, explicit suppress, draft and malformed definitions',()=>{assert.deepEqual(documentActions({actions:[action]})[0],{...action,enabled:true,show_progress:true,show_completion:true});assert.equal(documentActions({actions:[{...action,show_progress:false,show_completion:false}]})[0].show_progress,false);assert.equal(documentActions({actions:[{id:'x',caption:'未実装'}]})[0].enabled,false);assert.throws(()=>documentActions({actions:[action,action]}));assert.throws(()=>documentActions({actions:[{...action,show_progress:'false'}]}));});
test('execution snapshot preserves hidden and inline definition, current edits, no save',()=>fixture(async(args,data)=>{const before=await readFile(args.documentFile);const doc=await composeDocument(args);const edited={...doc.edited,title:'更新',zip_path:'C:/Downloads/日本語.zip'};const r=await prepareDocumentAction(args,{action_id:'run',edited,revision:doc.revision});assert.equal(r.snapshot.title,'更新');assert.deepEqual(r.snapshot.hidden,data.hidden);assert.deepEqual(r.snapshot.view_def,data.view_def);assert.deepEqual(await readFile(args.documentFile),before);await assert.rejects(prepareDocumentAction(args,{action_id:'draft',edited,revision:doc.revision}));await assert.rejects(prepareDocumentAction(args,{action_id:'run',edited:{...edited,body:'改変'},revision:doc.revision}));await saveDocument(args,{edited,revision:doc.revision});assert.equal(JSON.parse(await readFile(args.documentFile)).title,'更新');}));
test('hidden standard save forbids API while execution stays possible; stale rejected',()=>fixture(async(args,data)=>{data.view_def.standard_actions={save:{visible:false}};await writeFile(args.documentFile,JSON.stringify(data));const d=await composeDocument(args);await assert.rejects(saveDocument(args,{edited:d.edited,revision:d.revision}),/保存は無効/);await prepareDocumentAction(args,{action_id:'run',edited:d.edited,revision:d.revision});data.hidden.keep=2;await writeFile(args.documentFile,JSON.stringify(data));await assert.rejects(prepareDocumentAction(args,{action_id:'run',edited:d.edited,revision:d.revision}),/外部で更新/);}));

test('portable file paths: load/display, save, action expansion only for file-select',()=>fixture(async(args,data)=>{
  args.userProfile='C:\\Users\\tsub-';
  data.zip_path='c:/users/TSUB-/Downloads/日本語.zip';
  data.title='C:\\Users\\tsub-\\文章';
  data.hidden.path=data.zip_path;
  await writeFile(args.documentFile,JSON.stringify(data));
  const before=await readFile(args.documentFile);
  const doc=await composeDocument(args);
  assert.equal(doc.edited.zip_path,'%USERPROFILE%\\Downloads\\日本語.zip');
  assert.equal(doc.edited.title,data.title);
  const action=await prepareDocumentAction(args,{action_id:'run',edited:doc.edited,revision:doc.revision});
  assert.equal(action.snapshot.zip_path,'C:\\Users\\tsub-\\Downloads\\日本語.zip');
  assert.equal(action.snapshot.title,data.title);
  assert.equal(action.snapshot.hidden.path,data.hidden.path);
  assert.deepEqual(await readFile(args.documentFile),before);
  const saved=await saveDocument(args,{edited:doc.edited,revision:doc.revision});
  assert.equal(JSON.parse(await readFile(args.documentFile)).zip_path,doc.edited.zip_path);
  args.userProfile='D:\\Users\\Other';
  const other=await composeDocument(args);
  assert.equal(other.edited.zip_path,doc.edited.zip_path);
  assert.equal((await prepareDocumentAction(args,{action_id:'run',edited:other.edited,revision:saved.revision})).snapshot.zip_path,'D:\\Users\\Other\\Downloads\\日本語.zip');
}));
