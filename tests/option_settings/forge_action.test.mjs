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

// Exercise the actual editor completion/save methods and actual document store;
// only the browser widgets and HTTP transport are substituted.
test('registered action writeback automatically saves JSON only on safe success',async()=>{
  const {runInNewContext}=await import('node:vm');
  const source=await readFile(new URL('../../components/generic_editor/editor.js',import.meta.url),'utf8');
  const classSource=source.slice(source.indexOf('class GenericEditor {'),source.indexOf('const editor=new GenericEditor();'));
  const base=await mkdtemp(path.join(tmpdir(),'forge-autosave-'));
  try{
    const documentFile=path.join(base,'article.json');
    const actionRegistryPath=path.join(base,'actions.json');
    const original=JSON.parse(await readFile(new URL('../../../FRB_Launch/templates/forger/Qiita Article Template.json',import.meta.url),'utf8'));
    await writeFile(documentFile,JSON.stringify(original));
    await writeFile(actionRegistryPath,await readFile(new URL('../../../FRB_Launch/defaults/forger_actions.json',import.meta.url)));
    const args={documentFile,actionRegistryPath,studioRoot:base};
    const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);};
    const statusHost={...el('status'),classList:{toggle(){}},setAttribute(){}};
    const api=async(url,opts)=>{
      const payload=JSON.parse(opts.body);
      return url==='/api/action'?prepareDocumentAction(args,payload):saveDocument(args,payload);
    };
    const Editor=runInNewContext(classSource+'\nGenericEditor',{el,root:{querySelectorAll:()=>[]},childEditors:[],api,qs:new URLSearchParams('native=1')});
    const editor=new Editor({fieldsHost:{},statusHost});
    const doc=await composeDocument(args);Object.assign(editor,{id:doc.id,revision:doc.revision,original:doc.edited,documentMode:true,format:'json'});
    let body=doc.edited.body;
    const assignBody=value=>{if(value!==body){body=value;editor.changeVersion++;editor.dirty=true;}};
    const props=()=>Object.fromEntries(globalThis.FRBDocumentProperties.parse(body).properties.filter(p=>p.editable).map(p=>[p.key,p.value]));
    editor.documentPropertyEditor=()=>({
      commitPendingEdits(){},
      getDocumentProperties:props,
      updateDocumentProperties(values){
        const header=globalThis.FRBDocumentProperties.parse(body);
        assignBody(globalThis.FRBDocumentProperties.update(body,values)+body.slice(header.lines.join('\n').length));
      }
    });
    editor.gather=()=>({body});
    editor.refreshActionCaptions=()=>{};
    editor.showSaveFormat=()=>{};
    const disk=()=>readFile(documentFile,'utf8');
    const start=async()=>{await editor.runAction('qiita.publish');assert.equal(editor.actionStage,'api.accepted');return editor.actionRequest;};
    const finish=(success=true,id='a'.repeat(20))=>editor.finishAction({success,message:success?'投稿完了':'投稿失敗',property_updates:{qiita_id:id}});
    assignBody(body+'公開対象の本文');
    let before=await disk();
    const request=await start();assert.equal(request.action.auto_save_property_updates,true);
    assert.equal(await disk(),before);
    await finish();assert.equal(JSON.parse(await disk()).body,body);assert.equal(props().qiita_id,'a'.repeat(20));assert.equal(editor.dirty,false);assert.match(statusHost.textContent,/自動保存完了/);
    before=await disk();assert.equal((await start()).snapshot.body,body);
    await finish(false,'b'.repeat(20));assert.equal(await disk(),before);assert.equal(props().qiita_id,'a'.repeat(20));
    await start();assignBody(body+'処理中変更');await finish();assert.equal(await disk(),before);assert.equal(editor.dirty,true);assert.match(statusHost.textContent,/自動保存未完了/);
    assert.equal(await editor.save(),true);assert.equal(JSON.parse(await disk()).body,body);
    await start();assignBody(body.replace('a'.repeat(20),'c'.repeat(20)));before=await disk();await finish();assert.equal(await disk(),before);assert.equal(props().qiita_id,'c'.repeat(20));assert.match(statusHost.textContent,/書き戻し未完了/);
    // Restore the saved ID, then simulate an external edit after action acceptance.
    assignBody(JSON.parse(before).body);await start();
    const external=JSON.parse(before);external.outside=true;await writeFile(documentFile,JSON.stringify(external));before=await disk();
    await finish(true,'d'.repeat(20));assert.equal(await disk(),before);assert.equal(props().qiita_id,'d'.repeat(20));assert.match(statusHost.textContent,/外部で更新/);
    // Legacy document action cannot activate automatic save by providing a flag.
    editor.actionRequest={action:{auto_save_property_updates:true}};editor.actionPropertySnapshot=props();editor.actionEditVersion=editor.changeVersion;
    await finish(true,'e'.repeat(20));assert.equal(await disk(),before);assert.equal(props().qiita_id,'e'.repeat(20));assert.match(statusHost.textContent,/保存してください/);
  }finally{await rm(base,{recursive:true,force:true});}
});
