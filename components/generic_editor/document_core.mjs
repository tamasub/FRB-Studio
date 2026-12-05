// Direct DataJSON host. No System/User overlay or destination from HTTP.
import path from 'node:path';
import {portableFilePath,expandFilePath} from './file_path_contract.mjs';
import { fieldReadonly, isLockable, documentActions } from './field_contract.mjs';
import '../document_properties/document_properties.js';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { OptionSettingsError, jsonFile, pathParts, getPath, setPath, leaves, viewDefFields, checkValue, atomicSaveJson } from '../../tools/option_settings/options_core.mjs';
const fail=(message,code='BAD_DOCUMENT')=>{throw new OptionSettingsError(message,code);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Avoid silently losing precision in unrelated fields during JSON reserialization.
function checkNumbers(v){if(typeof v==='number'&&(!Number.isFinite(v)||(Number.isInteger(v)&&!Number.isSafeInteger(v))))fail('安全に保持できない数値があります');if(v&&typeof v==='object')for(const x of Object.values(v))checkNumbers(x);}
async function load({documentFile,studioRoot,selectOptions={},actionRegistryPath,userProfile=process.env.USERPROFILE}){
  const file=await realpath(documentFile);
  if(file!==documentFile && path.resolve(documentFile)!==file)fail('文書の実体パスが変更されました。開き直してください。');
  if(path.extname(file).toLowerCase()!=='.json')fail('JSONファイルが必要です');
  const current=await jsonFile(file);const data=current.data;
  if(!obj(data))fail('DataJSONはオブジェクトである必要があります');
  const ref=data.view_def;let definition;
  if(obj(ref)){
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
  const fields=viewDefFields(viewDef);const edited={};
  if(fields.some(f=>f.field==='view_def'||f.field.startsWith('view_def.')))fail('view_defは編集対象にできません');
  checkNumbers(data);
  for(const field of fields){const parts=pathParts(field.field);const value=getPath(data,parts);if(!value.found)fail('DataJSONに項目がありません: '+field.field);checkValue(field,value.value,value.value);setPath(edited,parts,field.type==='file-select'?portableFilePath(value.value,userProfile):value.value);}
  let registry={},registryRevision='none';
  if(actionRegistryPath){try{const raw=await readFile(actionRegistryPath);registry=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')).actions||{};registryRevision=createHash('sha256').update(raw).digest('hex');}catch(e){if(e.code!=='ENOENT')throw e;}}
  // Never expose executable paths from installed definitions to the document.
  delete viewDef.registered_actions;
  if(registryRevision!=='none')viewDef.registered_actions=Object.entries(registry).map(([id,a])=>({id,action_ref:id,caption:a.caption,caption_rules:a.caption_rules,propertyDefinitions:a.propertyDefinitions||[],enabled:a.enabled!==false,show_progress:a.show_progress!==false,show_completion:a.show_completion!==false}));
  const revision=current.revision+':'+definition.revision+(registryRevision==='none'?'':':'+registryRevision);
  return {file,data,fields,current,revision,viewDef,edited,id:'document',caption:path.basename(file),mode:'document'};
}
const publicDoc=({id,caption,viewDef,edited,revision,mode})=>({id,caption,viewDef,edited,revision,mode});
export async function composeDocument(args){return publicDoc(await load(args));}
async function mergeDocument(args,{edited,revision}){
  const d=await load(args);
  if(revision!==d.revision)fail('文書またはViewDefが外部で更新されました。再読み込みしてください','STALE_REVISION');
  if(!obj(edited)||!isDeepStrictEqual(leaves(edited).sort(),d.fields.map(f=>f.field).sort()))fail('編集可能項目の不一致','VALIDATION_FAILED');
  const result=structuredClone(d.data);
  for(const f of d.fields){const parts=pathParts(f.field),raw=getPath(edited,parts).value,baseRaw=getPath(d.data,parts).value;const value=f.type==='file-select'?portableFilePath(raw,args.userProfile):raw,base=f.type==='file-select'?portableFilePath(baseRaw,args.userProfile):baseRaw;checkValue(f,value,base);if((fieldReadonly(f)&&!isLockable(f))&&!isDeepStrictEqual(value,base))fail(f.field+': 読取専用','VALIDATION_FAILED');setPath(result,parts,value);}
  return {d,result};
}
export async function prepareDocumentAction(args,body){
  const {d,result}=await mergeDocument(args,body);
  const header=globalThis.FRBDocumentProperties.parse(result.body);
  const props=header?.properties.filter(p=>p.key==='actions')||[];
  const selected=props.length===1&&props[0].editable&&Array.isArray(props[0].value)?props[0].value:[];
  const registered=(d.viewDef.registered_actions||[]).find(a=>a.id===body.action_id&&selected.includes(a.id));
  const legacy=documentActions(d.viewDef).find(a=>a.id===body.action_id);
  const action=registered||legacy&&Object.fromEntries(Object.entries(legacy).filter(([key])=>key!=='action_ref'));
  if(!action?.enabled)fail('実行できないActionです');
  for(const field of d.fields)if(field.type==='file-select'){const parts=pathParts(field.field);setPath(result,parts,expandFilePath(getPath(result,parts).value,args.userProfile));}
  return {action, snapshot:result};
}
export async function saveDocument(args,body){
  const {d,result}=await mergeDocument(args,body);const {revision}=body;
  if(d.viewDef.standard_actions?.save?.enabled===false || d.viewDef.standard_actions?.save?.visible===false)fail('保存は無効です');
  await atomicSaveJson(d.file,result,d.current.revision,{noOp:isDeepStrictEqual(result,d.data),verify:async()=>{if((await load(args)).revision!==revision)fail('文書またはViewDefが変更されました','STALE_REVISION');}});
  return composeDocument(args);
}
