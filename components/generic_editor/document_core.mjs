import {readAssetJson} from '../../wwwroot/js/components/common_named_asset_resolver/asset_sources.mjs';
import {fileURLToPath} from 'node:url';
// Direct DataJSON host. No System/User overlay or destination from HTTP.
import path from 'node:path';
import {portableFilePath,expandFilePath} from './file_path_contract.mjs';
import { fieldReadonly, isLockable, isMarkdownField, documentActions, resolveReferencedViewDef } from './field_contract.mjs';
import '../document_properties/document_properties.js';
import '../markdown_core/markdown_core.js';
import '../layout_core/layout_core.js';
import '../comment_component/comment_component.js';
import '../markdown_editor/document_layout.js';
import '../markdown_editor/markdown_editor.js';
import {fieldStrategyScripts} from './markdown_assets.mjs';
import {applyUpdateHistory} from './update_history.mjs';
import { createHash } from 'node:crypto';
import { readFile, realpath, open, link, rm, rename, lstat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { OptionSettingsError, jsonFile, pathParts, getPath, setPath, leaves, viewDefFields, checkValue, atomicSaveJson } from '../../tools/option_settings/options_core.mjs';
for(const asset of fieldStrategyScripts)await import(new URL('../'+asset.slice('/components/'.length),import.meta.url));
// Studio common single-item check routine + Registry asset, supplied by this
// host so the Logos routine (single_item_check.js) can delegate to it.
try{
 await import('../../wwwroot/js/services/definition/definition_verification_common.js');
 await import('../../wwwroot/js/services/definition/field_contract_resolver.js');
 await import('../../wwwroot/js/services/definition/definition_value_validator.js');
 globalThis.FRBValidationTypeRegistry=await readAssetJson('studio.validation_type.registry',{studioRoot:fileURLToPath(new URL('../../',import.meta.url))});
}catch{globalThis.FRBValidationTypeRegistry=null;}
const fail=(message,code='BAD_DOCUMENT')=>{throw new OptionSettingsError(message,code);};
const K=globalThis.FRBFieldRegistry;
// The persistence host, not the component, owns native/portable path conversion.
const identity=value=>value;
const valuePolicies=new Map([['literal',{store:identity,action:identity}],['portable-path',{store:portableFilePath,action:expandFilePath}]]);
const policy=field=>valuePolicies.get(K.get(field.type)?.valuePolicy||'literal');
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Avoid silently losing precision in unrelated fields during JSON reserialization.
function checkNumbers(v){if(typeof v==='number'&&(!Number.isFinite(v)||(Number.isInteger(v)&&!Number.isSafeInteger(v))))fail('安全に保持できない数値があります');if(v&&typeof v==='object')for(const x of Object.values(v))checkNumbers(x);}
async function load({documentFile,studioRoot,selectOptions={},actionRegistryPath,markdownTemplate,userProfile=process.env.USERPROFILE}){
  const file=await realpath(documentFile);
  if(file!==documentFile && path.resolve(documentFile)!==file)fail('文書の実体パスが変更されました。開き直してください。');
  const imported=path.extname(file).toLowerCase()==='.md';
  let current,bom=false;
  if(imported){
    if(!markdownTemplate)fail('Markdown取り込み用テンプレートがありません');
    const bytes=await readFile(file);bom=bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]));const template=await jsonFile(markdownTemplate);
    if(bytes.length>8*1024*1024)fail('Markdownが大きすぎます');
    let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('UTF-8のMarkdownが必要です');}
    if(!obj(template.data)||!obj(template.data.view_def))fail('Markdown取り込み用テンプレートが不正です');
    current={data:{...template.data,body},revision:createHash('sha256').update(bytes).digest('hex')+':'+template.revision};
  }else{
    if(path.extname(file).toLowerCase()!=='.json')fail('JSONファイルが必要です');
    current=await jsonFile(file);
  }
  const data=current.data;
  if(!obj(data))fail('DataJSONはオブジェクトである必要があります');
  const ref=data.view_def;let definition;
  const viewDefs=Object.hasOwn(data,'view_defs')?data.view_defs:undefined;
  if(viewDefs!==undefined&&!obj(viewDefs))fail('view_defs はObjectで指定してください');
  // Document-local item definitions (項目定義資産). Placement follows what
  // the asset guarantees (憲法24条): definitions that only mean something
  // inside this document live in this document JSON, beside view_def/body.
  if(data.item_definitions!==undefined&&!obj(data.item_definitions))fail('item_definitions はObjectで指定してください');
  if(Object.hasOwn(data,'view_def_id')){
    definition={data:resolveReferencedViewDef(data,viewDefs),revision:'inline-id'};
  }else if(obj(ref)){
    // The document revision already covers the entire inline definition.
    // No filesystem lookup, external fallback or second write target.
    definition={data:ref,revision:'inline'};
  }else{
    if(typeof ref!=='string'||!ref.trim()||!ref.toLowerCase().endsWith('.json'))fail('ViewDefが必要です');
    const candidates=path.isAbsolute(ref)?[ref]:[path.resolve(studioRoot,'defs',ref),path.resolve(studioRoot,ref),path.resolve(path.dirname(file),ref)];
    for(const candidate of candidates){let resolved;try{resolved=await realpath(candidate);}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')continue;throw e;}const found=await jsonFile(resolved);if(found.revision!=='missing'){definition=found;break;}}
  }
  if(!definition||definition.data?.editor!=='generic_editor')fail('Generic Editor用ViewDefではありません');
  const viewDef=structuredClone(definition.data);
  // Trusted host-supplied choices only, never a DataJSON-supplied file path.
  // Resolve presentation on a copy, preserving the original inline definition.
  for(const view of viewDef.views??[])for(const section of view.sections??[])for(const field of section.fields??[]){
    if(field.type==='select'&&field.options_source==='git_repositories'&&Array.isArray(selectOptions.git_repositories))field.options=structuredClone(selectOptions.git_repositories);
  }
  const fields=viewDefFields(viewDef,0,viewDefs);const edited={};
  if(fields.some(f=>['view_def','view_def_id','view_defs'].some(k=>f.field===k||f.field.startsWith(k+'.'))))fail('view_defは編集対象にできません');
  checkNumbers(data);
  for(const field of fields){const parts=pathParts(field.field);const value=getPath(data,parts);if(!value.found)fail('DataJSONに項目がありません: '+field.field);checkValue(field,value.value,value.value,{viewDefs});setPath(edited,parts,policy(field).store(value.value,userProfile));}
  let registry={},registryRevision='none';
  if(actionRegistryPath){try{const raw=await readFile(actionRegistryPath);registry=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')).actions||{};registryRevision=createHash('sha256').update(raw).digest('hex');}catch(e){if(e.code!=='ENOENT')throw e;}}
  // Never expose executable paths from installed definitions to the document.
  delete viewDef.registered_actions;
  if(registryRevision!=='none')viewDef.registered_actions=Object.entries(registry).map(([id,a])=>({id,action_ref:id,caption:a.caption,caption_rules:a.caption_rules,propertyDefinitions:a.propertyDefinitions||[],enabled:a.enabled!==false,button:a.button!==false,show_progress:a.show_progress!==false,show_completion:a.show_completion!==false,auto_save_property_updates:a.auto_save_property_updates===true}));
  const revision=current.revision+':'+definition.revision+(registryRevision==='none'?'':':'+registryRevision);
  return {file,data,fields,current,revision,viewDef,viewDefs,edited,id:'document',caption:path.basename(file),mode:'document',imported,bom};
}
const layoutBodyField=fields=>fields.some(f=>f.field==='document_layout'||f.field.startsWith('document_layout.'))?undefined:fields.find(f=>f.field==='body'&&isMarkdownField(f));
// Definition and value updates are deliberately different channels. No generic
// patch endpoint: only a declared component may write an unowned string leaf.
function rawFormFields(def){
  return (def.views??[]).flatMap(v=>(v.sections??[]).filter(s=>s.type==='form').flatMap(s=>(s.fields??[]).map(f=>({path:(s.dataPath==='$'?'':s.dataPath.slice(2)+'.')+f.field,field:f}))));
}
const inlineEditable=d=>!d.imported&&obj(d.data.view_def)&&!Object.hasOwn(d.data,'view_def_id');
const bindingCatalog=d=>K.catalog(d.data,rawFormFields(d.viewDef).map(f=>f.path));
function writableBody(d){const f=d.fields.find(f=>f.field==='body'&&isMarkdownField(f));return f&&(!fieldReadonly(f)||isLockable(f))&&!d.imported;}
function applyComponents(d,result,componentValues,fieldDefinitionUpdates,userProfile){
 try{
  if(componentValues!==undefined){
   if(!obj(componentValues)||!writableBody(d))throw Error('この文書ではコンポーネントの値を編集できません');
   const declarations=K.declarations(result.body);
   const meta=bindingCatalog(d),keys=Object.keys(componentValues);
   for(const key of keys){
    if(!declarations.has(key)||keys.some(p=>p!==key&&K.overlaps(p,key)))throw Error('コンポーネントの接続定義と一致しません: '+key);
    const {strategy,spec}=declarations.get(key),received=componentValues[key];
    K.assertTarget(meta,key,strategy.valueKind);
    K.validateItemValue(spec,received,result.item_definitions,strategy.defaultValidationType,strategy.defaultConstraintOverrides);checkValue(spec,received,received);
    const old=getPath(result,pathParts(key));if(!old.found||old.value!==received)setPath(result,pathParts(key),policy(spec).store(received,userProfile));
   }
  }
  if(fieldDefinitionUpdates!==undefined){
   if(!obj(fieldDefinitionUpdates)||!inlineEditable(d))throw Error('このViewDefは参照専用です');
   const definitions=rawFormFields(result.view_def);
   for(const [key,patch] of Object.entries(fieldDefinitionUpdates)){
    const f=definitions.find(x=>x.path===key)?.field,strategy=K.get(f?.type);
    if(!f||!strategy||f.edit?.visible===false||fieldReadonly(f)||!obj(patch)||Object.keys(patch).some(k=>!strategy.configKeys.includes(k)))throw Error('変更できないField定義です: '+key);
    for(const k of strategy.configKeys)if(Object.hasOwn(patch,k)){if(patch[k]===null)delete f[k];else f[k]=patch[k];}
    K.validateConfig(f);
   }
   viewDefFields(result.view_def,0,d.viewDefs);
  }
 }catch(e){fail(e.message,'VALIDATION_FAILED');}
}
const publicDoc=({id,caption,viewDef,viewDefs,edited,revision,mode,imported,data,fields})=>{
  const supportsLayout=!imported&&typeof edited.body==='string'&&layoutBodyField(fields);
  const raw=supportsLayout?data.document_layout:undefined;
  let documentLayout,layoutWarning;
  if(supportsLayout){
    try{documentLayout=globalThis.FRBDocumentLayout.validate(raw??globalThis.FRBDocumentLayout.empty(),edited.body,{allowStale:true});if(raw&&documentLayout.entries.length!==raw.entries.length)layoutWarning='外部変更された画像・表の書式は適用されません。';}
    catch{layoutWarning='文書書式の定義が不正なため、独自書式の編集を無効にしました。原本は保持されます。';}
  }
  const d={data,viewDef,imported,fields};
  return {id,caption,viewDef,viewDefs,edited,revision,mode,imported,viewDefEditable:inlineEditable(d),pathBindings:writableBody(d)?bindingCatalog(d):undefined,format:imported?'md':'json',canMarkdown:typeof edited.body==='string',documentLayout,layoutWarning,itemDefinitions:obj(data.item_definitions)?structuredClone(data.item_definitions):undefined};
};
export async function composeDocument(args){return publicDoc(await load(args));}
async function mergeDocument(args,{edited,revision,documentLayout,componentValues,fieldDefinitionUpdates}){
  const d=await load(args);
  if(revision!==d.revision)fail('文書またはViewDefが外部で更新されました。再読み込みしてください','STALE_REVISION');
  if(!obj(edited)||!isDeepStrictEqual(leaves(edited).sort(),d.fields.map(f=>f.field).sort()))fail('編集可能項目の不一致','VALIDATION_FAILED');
  const result=structuredClone(d.data);
  for(const f of d.fields){const parts=pathParts(f.field),raw=getPath(edited,parts).value,baseRaw=getPath(d.data,parts).value;const value=policy(f).store(raw,args.userProfile),base=policy(f).store(baseRaw,args.userProfile);checkValue(f,value,base,{viewDefs:d.viewDefs});try{!isDeepStrictEqual(value,base)&&K.get(f.type)&&K.validateItemValue(f,value,result.item_definitions,K.get(f.type).defaultValidationType,K.get(f.type).defaultConstraintOverrides);}catch(e){fail(f.field+': '+e.message,'VALIDATION_FAILED');}if((fieldReadonly(f)&&!isLockable(f))&&!isDeepStrictEqual(value,base))fail(f.field+': 読取専用','VALIDATION_FAILED');setPath(result,parts,value);}
  if(documentLayout!==undefined){
    const field=layoutBodyField(d.fields);
    if(d.imported||!field||typeof result.body!=='string')fail('この文書では独自書式を保存できません','VALIDATION_FAILED');
    let layout;try{if(Object.hasOwn(d.data,'document_layout'))globalThis.FRBDocumentLayout.validate(d.data.document_layout,d.data.body,{allowStale:true});layout=globalThis.FRBDocumentLayout.validate(documentLayout,result.body);}catch(e){fail(e.message,'VALIDATION_FAILED');}
    if(fieldReadonly(field)&&!isLockable(field)&&!isDeepStrictEqual(layout,globalThis.FRBDocumentLayout.validate(d.data.document_layout??globalThis.FRBDocumentLayout.empty(),d.data.body,{allowStale:true})))fail('文書書式: 読取専用','VALIDATION_FAILED');
    if(layout.entries.length)result.document_layout=layout;else delete result.document_layout;
  }
  applyComponents(d,result,componentValues,fieldDefinitionUpdates,args.userProfile);
  checkNumbers(result);
  return {d,result};
}
export async function prepareDocumentAction(args,body){
  const {d,result}=await mergeDocument(args,body);
  if(d.imported)fail('先にJSONとして保存してください');
  const header=globalThis.FRBDocumentProperties.parse(result.body);
  const props=header?.properties.filter(p=>p.key==='actions')||[];
  const selected=props.length===1&&props[0].editable&&Array.isArray(props[0].value)?props[0].value:[];
  const registered=(d.viewDef.registered_actions||[]).find(a=>a.id===body.action_id&&selected.includes(a.id));
  const legacy=documentActions(d.viewDef).find(a=>a.id===body.action_id);
  const action=registered||legacy&&Object.fromEntries(Object.entries(legacy).filter(([key])=>key!=='action_ref'));
  if(!action?.enabled)fail('実行できないActionです');
  for(const field of d.fields){const parts=pathParts(field.field);setPath(result,parts,policy(field).action(getPath(result,parts).value,args.userProfile));}
  if(writableBody(d)){const meta=bindingCatalog(d);for(const [key,{spec,strategy}] of K.declarations(result.body)){try{K.assertTarget(meta,key,strategy.valueKind);}catch{continue;}const parts=pathParts(key),value=getPath(result,parts);if(value.found&&typeof value.value==='string')setPath(result,parts,policy(spec).action(value.value,args.userProfile));}}
  return {action, snapshot:result};
}
// Save-format check and write are bound to the exact source revision, payload,
// target bytes and warnings. Confirmation never authorizes a different snapshot.
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function targetState(file){
  try{const st=await lstat(file);if(!st.isFile()||st.isSymbolicLink())fail('保存先は通常のファイルである必要があります','BAD_TARGET');const bytes=await readFile(file);return {revision:digest(bytes),bytes};}
  catch(e){if(e.code==='ENOENT')return {revision:'missing'};throw e;}
}
async function markdownPlan(args,d,result){
  if(typeof result.body!=='string'||!d.fields.some(f=>f.field==='body'))fail('この文書にはMarkdown本文がありません','BAD_FORMAT');
  const plan=globalThis.FRBMarkdownExport.analyzeStandardMarkdown(result.body);
  if(K.scan(result.body).length)plan.warnings.push({line:null,message:'入力コンポーネントは通常のMarkdownではコードとして表示され、接続するJSONデータは保存されません。'});
  // A template's infrastructure is implicit when opening a plain Markdown file.
  // Non-default document properties, definitions and extra data are not.
  if(!d.imported){
    if(!args.markdownTemplate)fail('Markdown取り込み用テンプレートがありません');
    const templateFile=await jsonFile(args.markdownTemplate),template=templateFile.data;
    if(!obj(template)||!obj(template.view_def)||template.view_def.editor!=='generic_editor')fail('Markdown取り込み用テンプレートが不正です');
    const fields=viewDefFields(template.view_def,0);
    if(fields.length!==1||fields[0].field!=='body')fail('Markdown取り込み用テンプレートの本文定義が不正です');
    checkValue(fields[0],plan.markdown,plan.markdown);plan.templateRevision=templateFile.revision;
    for(const [key,value] of Object.entries(result))if(key!=='body'&&(!template||!Object.hasOwn(template,key)||!isDeepStrictEqual(value,template[key])))plan.warnings.push({line:null,message:key==='document_layout'?'画像・表・コンポーネントのサイズ、配置等の独自書式はMarkdownに保存されません。':'JSON固有の項目「'+key+'」はMarkdownに保存されません。'});
  }
  return plan;
}
export async function saveDocument(args,body){
  const {d,result}=await mergeDocument(args,body);const {revision}=body;
  // Common save-time history (update_history.mjs): only a document that
  // declares update_history:true in its document properties gets history
  // rows appended on save; every other save is exactly as before. The
  // rows join the result before format/confirmation handling, so the
  // confirmation token binds the exact bytes that will be written.
  if(typeof result.body==='string'){
    const header=globalThis.FRBDocumentProperties.parse(result.body);
    const properties={};
    for(const prop of header?.properties??[])if(prop.editable)properties[prop.key]=prop.value;
    const history=applyUpdateHistory({before:d.data,after:result,properties,
      user:process.env.USERNAME||''});
    if(history.entries.length)result.body=history.body;
  }
  if(d.viewDef.standard_actions?.save?.enabled===false || d.viewDef.standard_actions?.save?.visible===false)fail('保存は無効です');
  const currentFormat=d.imported?'md':'json',format=body.format??currentFormat;
  if(!['md','json'].includes(format))fail('保存形式が不正です','BAD_FORMAT');
  if(format===currentFormat&&format==='json'){
    await atomicSaveJson(d.file,result,d.current.revision,{noOp:isDeepStrictEqual(result,d.data),verify:async()=>{if((await load(args)).revision!==revision)fail('文書またはViewDefが変更されました','STALE_REVISION');}});
    return composeDocument(args);
  }
  const target=format===currentFormat?d.file:d.file.slice(0,-path.extname(d.file).length)+'.'+format;
  const state=await targetState(target);const conversion=target!==d.file;
  if(!conversion&&state.revision!==d.current.revision.split(':')[0])fail('文書が外部で更新されました','STALE_REVISION');
  const plan=format==='md'?await markdownPlan(args,d,result):{warnings:[]};
  const overwrite=conversion&&state.revision!=='missing';
  const confirmation={target:path.basename(target),overwrite,warnings:plan.warnings};
  const approval=digest(JSON.stringify({revision,result,format,target,targetRevision:state.revision,templateRevision:plan.templateRevision,confirmation}));
  if(body.confirmation!==undefined&&body.confirmation!==approval)fail('確認後に保存対象が変更されました。もう一度保存してください','STALE_REVISION');
  if((overwrite||plan.warnings.length)&&body.confirmation!==approval)return {confirmation:{...confirmation,token:approval}};
  const text=format==='md'?(d.imported&&d.bom?'\uFEFF':'')+plan.markdown:JSON.stringify(result,null,2)+'\n';
  const bytes=Buffer.from(text,'utf8');if(format==='md'&&bytes.length>8*1024*1024)fail('Markdownが大きすぎます');
  const lock=target+'.lock',temp=target+'.tmp-'+randomUUID();let handle;
  try{handle=await open(lock,'wx');}catch(e){if(e.code==='EEXIST')fail('他の保存処理が実行中です','LOCKED');throw e;}
  try{
    const verify=async()=>{if((await load(args)).revision!==revision||(await targetState(target)).revision!==state.revision||(plan.templateRevision&&(await jsonFile(args.markdownTemplate)).revision!==plan.templateRevision))fail('保存中に外部変更されました。再読み込みしてください','STALE_REVISION');};
    await verify();
    if(!state.bytes?.equals(bytes)){
      const out=await open(temp,'wx');try{await out.writeFile(bytes);await out.sync();}finally{await out.close();}
      await verify();
      if(state.revision==='missing'){
        try{await link(temp,target);}catch(e){if(e.code==='EEXIST')fail('保存先が新たに作成されました','STALE_REVISION');throw e;}
      }else await rename(temp,target);
    }
  }finally{await rm(temp,{force:true});await handle.close();await rm(lock,{force:true});}
  args.documentFile=target;
  return composeDocument(args);
}
