// FRB Studio Family / Option Settings v0.1
// ViewDef is the single source of truth for the USER-owned fields.
// Compose must NOT write. Save owns ONLY the User config file.
import { readFile, mkdir, rename, open, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { pathParts as contractPathParts, fieldsFromViewDef, isInformationField, isMarkdownField, objectArrayDefinition, resolveObjectArrayItem, fieldReadonly, isLockable } from '../../components/generic_editor/field_contract.mjs';

// Launch owns its ViewDefs and registry. Studio supplies only the shared engine.
const launchRootFrom = systemRoot => path.resolve(systemRoot, '..');
const registryFileFrom = systemRoot => path.join(launchRootFrom(systemRoot), 'defs', 'launch', 'options', 'options_registry.json');
const MISSING = 'missing';
const clone = value => structuredClone(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const sha = content => createHash('sha256').update(content).digest('hex');

export class OptionSettingsError extends Error {
  constructor(message, code='INVALID_OPTION_SETTINGS') { super(message); this.code = code; }
}

export async function jsonFile(file, { absent=null }={}) {
  let bytes;
  try { bytes = await readFile(file); }
  catch (err) {
    if (err.code === 'ENOENT') return { data: absent, revision: MISSING };
    throw err;
  }
  try {
    const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
    return { data: JSON.parse(text), revision: sha(bytes) };
  } catch (err) {
    throw new OptionSettingsError(`JSON読み込みエラー: ${file} (${err.message})`, 'INVALID_JSON');
  }
}

export function pathParts(field) {
  try { return contractPathParts(field); }
  catch (err) { throw new OptionSettingsError(err.message,'BAD_VIEWDEF'); }
}
export function getPath(obj, parts) {
  let at = obj;
  for (const part of parts) {
    if (!isObject(at) || !own(at, part)) return { found:false };
    at = at[part];
  }
  return { found:true, value:at };
}
export function setPath(obj, parts, value) {
  let at = obj;
  for (const p of parts.slice(0,-1)) {
    if (!own(at,p)) at[p] = {};
    if (!isObject(at[p])) throw new OptionSettingsError(`設定値の構造が不正: ${parts.join('.')}`);
    at = at[p];
  }
  at[parts.at(-1)] = clone(value);
}
export function leaves(obj, prefix='') {
  if (!isObject(obj)) return [prefix];
  return Object.entries(obj).flatMap(([k,v]) => leaves(v, prefix ? prefix+'.'+k : k));
}
// Registered editor_contract strategies (TextBox/BooleanBox/NumberBox use
// the built-in type names text/boolean/number; AssetApproval registers its
// own type asset-approval). The document host loads the strategy modules
// before composing, so a registered type is a supported Field Type here.
// The Node Option Composer (cli/server, Launch startup) loads no DOM
// strategy modules, so the standard component types are also known here
// by their declared value kind; otherwise a combobox field that renders
// fine in the GUI would fail composition at Launch startup.
// Unregistered types still fail loudly instead of rendering half-broken.
const registeredStrategy = field => globalThis.FRBFieldRegistry?.get?.(field.type);
const STANDARD_COMPONENT_VALUE_KINDS = Object.freeze({
  combobox: 'string',
  multi_select: 'stringArray',
  date: 'string',
});
const BUILTIN_FIELD_TYPES = Object.freeze([
  'boolean', 'text', 'select', 'number', 'stringArray', 'file-select',
  'objectArray', ...Object.keys(STANDARD_COMPONENT_VALUE_KINDS),
]);
const fieldValueKind = field =>
  registeredStrategy(field)?.valueKind ?? STANDARD_COMPONENT_VALUE_KINDS[field.type];
const isRealDate = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
export function viewDefFields(viewDef, depth=0, viewDefs) {
  if(depth>6)throw new OptionSettingsError("子Forger定義の最大深さは6です", "BAD_VIEWDEF");
  let fields;
  try { fields=fieldsFromViewDef(viewDef); }
  catch (err) { throw new OptionSettingsError(err.message,'BAD_VIEWDEF'); }
  const names = new Set();
  for (const field of fields) {
    pathParts(field.field);
    if (names.has(field.field)) throw new OptionSettingsError(`重複Field: ${field.field}`, 'BAD_VIEWDEF');
    names.add(field.field);
    if(depth && (!['boolean','text','select','number','stringArray','objectArray'].includes(field.type)||fieldReadonly(field)||isLockable(field)))throw new OptionSettingsError('子Forgerでは未対応のField: '+field.field+'/'+field.type,'BAD_VIEWDEF');
    if(viewDefs!==undefined&&['view_def','view_def_id','view_defs'].some(k=>field.field===k||field.field.startsWith(k+'.')))throw new OptionSettingsError('ViewDef参照・定義は編集対象にできません: '+field.field,'BAD_VIEWDEF');
    if(field.type==='objectArray'){
      const spec=objectArrayDefinition(field,viewDefs);
      // Validate legacy inline schemas even when the array is empty.
      if(spec.viewDef)viewDefFields(spec.viewDef,depth+1,viewDefs);
      if(spec.newItem!==undefined){
        const item=resolveObjectArrayItem(spec,spec.newItem,viewDefs);
        const children=viewDefFields(item.viewDef,depth+1,viewDefs);
        for(const child of children){const v=getPath(spec.newItem,pathParts(child.field));if(!v.found)throw new OptionSettingsError('new_item に項目がありません: '+child.field,'BAD_VIEWDEF');checkValue(child,v.value,v.value,{allowEmptyRequired:true,viewDefs,depth:depth+1});}
      }
    }
    if (!BUILTIN_FIELD_TYPES.includes(field.type) && !registeredStrategy(field) && !isInformationField(field) && !isMarkdownField(field)) {
      throw new OptionSettingsError(`未対応のField Type: ${field.field}/${field.type}`, 'UNSUPPORTED_VIEWDEF_FIELD');
    }
  }
  // Explicit and predictable ownership: do not accept ambiguous parent + child fields.
  for (const name of names) {
    if ([...names].some(other => other !== name && other.startsWith(name+'.'))) {
      throw new OptionSettingsError(`親子Fieldが重複: ${name}`, 'BAD_VIEWDEF');
    }
  }
  return fields.filter(f => !isInformationField(f));
}
export function checkValue(field, value, systemValue, {allowEmptyRequired=false,viewDefs,depth=0}={}) {
  const fail = reason => { throw new OptionSettingsError(`${field.field}: ${reason}`, 'VALIDATION_FAILED'); };
  if(!allowEmptyRequired && field.edit?.required===true && typeof value==='string'&&!value.trim())fail('必須入力です');
  if(field.type==='objectArray'){
    if(!Array.isArray(value)||!value.every(isObject))fail('オブジェクト配列を指定してください');
    const spec=objectArrayDefinition(field,viewDefs);
    for(const row of value){
      const item=resolveObjectArrayItem(spec,row,viewDefs);
      // Follow the selected Object's definition, not a tree of definitions.
      const children=viewDefFields(item.viewDef,depth+1,viewDefs);
      for(const child of children){
        const parts=pathParts(child.field), v=getPath(row,parts), base=item.referenced?v:getPath(spec.newItem,parts);
        if(!v.found||!base.found)fail('子項目がありません: '+child.field);
        checkValue(child,v.value,base.value,{allowEmptyRequired,viewDefs,depth:depth+1});
      }
    }
  }
  if (field.type === 'boolean' && typeof value !== 'boolean') fail('真偽値を指定してください');
  if ((['text','file-select'].includes(field.type) || isMarkdownField(field)) && typeof value !== 'string') fail('文字列を指定してください');
  if (field.type === 'select') {
    if (typeof value !== 'string') fail('選択値を指定してください');
    const options=(field.options??[]).map(o=>typeof o==='string'?o:String(o.value??''));
    if (!options.includes(value)) fail('許可されていない選択値です');
  }
  if (field.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) fail('数値を指定してください');
    if (Number.isFinite(field.edit?.min) && value < field.edit.min) fail('最小値未満です');
    if (Number.isFinite(field.edit?.max) && value > field.edit.max) fail('最大値超過です');
    if (Number.isInteger(field.edit?.step) && Number.isInteger(systemValue) && !Number.isInteger(value)) fail('整数を指定してください');
  }
  if (field.type === 'stringArray' && (!Array.isArray(value) || !value.every(v=>typeof v==='string'))) fail('文字列配列を指定してください');
  // Registered strategy types validate by their declared value kind; the
  // single-item check itself stays in the Logos routine (憲法21条).
  const valueKind = fieldValueKind(field);
  if (valueKind && !['boolean','text','select','number','stringArray','file-select','objectArray'].includes(field.type)) {
    if (valueKind === 'string' && typeof value !== 'string') fail('文字列を指定してください');
    if (field.type === 'date' && value !== '' && !isRealDate(value)) fail('日付（YYYY-MM-DD）を指定してください');
    if (field.type === 'combobox' && value !== '') {
      // Saved value is the CD (valueField, default 'cd'); the name is
      // display only. Inline options are judged here; an enumRef is the
      // authority when present, resolved on the host side, not here.
      if (!field.enumRef && Array.isArray(field.options) && field.options.length) {
        const vf = field.valueField || 'cd';
        const allowed = new Set(field.options.map(o => typeof o === 'string' ? o : String(o[vf] ?? o.value ?? o.cd ?? o.id ?? '')));
        if (!allowed.has(value)) fail('許可されていない選択値です');
      }
    }
    if (valueKind === 'boolean' && typeof value !== 'boolean') fail('真偽値を指定してください');
    if (valueKind === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) fail('数値を指定してください');
    if (valueKind === 'stringArray') {
      if (!Array.isArray(value) || !value.every(v=>typeof v==='string')) fail('文字列配列を指定してください');
      if (new Set(value).size !== value.length) fail('選択値が重複しています');
      // Inline options are judged here; an enumRef is the authority when
      // present, and its asset is resolved on the host side, not here.
      if (!field.enumRef && Array.isArray(field.options) && field.options.length) {
        // Saved values are CDs (valueField, default 'cd'); names are
        // display only, same rule as combobox above.
        const vf = field.valueField || 'cd';
        const allowed=new Set(field.options.map(o=>typeof o==='string'?o:String(o[vf] ?? o.value ?? o.cd ?? o.id ?? '')));
        if (value.some(v=>!allowed.has(v))) fail('許可されていない選択値です');
      }
    }
  }
  // Existing system types remain the authoritative type contract, even if a
  // ViewDef accidentally labels the field differently.
  if (typeof systemValue !== typeof value || Array.isArray(systemValue) !== Array.isArray(value)) {
    fail('System標準値と型が一致しません');
  }
}
function mergeSystemWithUser(system, user, fields) {
  const effective = clone(system);
  for (const field of fields) {
    const parts = pathParts(field.field);
    const replacement = getPath(user, parts);
    if (replacement.found) setPath(effective,parts,replacement.value);
  }
  return effective;
}

export async function optionsCatalog({ studioRoot, systemRoot, userRoot }) {
  const { data:registry } = await jsonFile(registryFileFrom(systemRoot));
  if (!Array.isArray(registry?.options)) throw new OptionSettingsError(`Launch側Options Registryがありません、または不正です: ${registryFileFrom(systemRoot)}`, 'BAD_REGISTRY');
  return registry.options.map(({id,caption})=>({id,caption}));
}
export async function composeOptions({ studioRoot, systemRoot, userRoot, id }) {
  const { data:registry } = await jsonFile(registryFileFrom(systemRoot));
  if (!Array.isArray(registry?.options)) throw new OptionSettingsError(`Launch側Options Registryがありません、または不正です: ${registryFileFrom(systemRoot)}`, 'BAD_REGISTRY');
  const option = registry.options.find(e=>e.id===id);
  if (!option) throw new OptionSettingsError(`未登録の設定: ${id}`, 'UNKNOWN_OPTION');
  if (!/^[a-z][a-z_0-9]*$/.test(option.id) || !/^[a-z_]+\.json$/.test(option.dataFile)) {
    throw new OptionSettingsError('Options Registryのパスが不正', 'BAD_REGISTRY');
  }
  const launchRoot = launchRootFrom(systemRoot);
  const viewDefPath = path.resolve(launchRoot, option.viewDef);
  if (!viewDefPath.startsWith(launchRoot + path.sep)) {
    throw new OptionSettingsError('ViewDefはLaunch領域外を参照できません', 'BAD_REGISTRY');
  }
  const [viewDefRead,systemRead,userRead]=await Promise.all([
    jsonFile(viewDefPath), jsonFile(path.join(systemRoot,option.dataFile)),
    jsonFile(path.join(userRoot,option.dataFile),{absent:{}})
  ]);
  const {data:viewDef}=viewDefRead,{data:system}=systemRead,{data:user}=userRead;
  if (!isObject(system) || !isObject(user)) throw new OptionSettingsError('System/User設定はオブジェクトである必要があります');
  const fields=viewDefFields(viewDef);
  const edited = {}, currentUser = {};
  // Runtime must not accidentally apply old/unknown user fields.
  for (const field of fields) {
    const parts=pathParts(field.field),base=getPath(system,parts),override=getPath(user,parts);
    if (!base.found) throw new OptionSettingsError(`System標準値がありません: ${field.field}`, 'MISSING_DEFAULT');
    checkValue(field,base.value,base.value);
    if (override.found) {
      checkValue(field,override.value,base.value);
      setPath(currentUser,parts,override.value);
    }
    setPath(edited,parts,override.found?override.value:base.value);
  }
  return {
    id:option.id, caption:option.caption, viewDef, edited,
    effective: mergeSystemWithUser(system,currentUser,fields),
    user:currentUser, revision:userRead.revision,
    userFile:path.join(userRoot,option.dataFile), dataFile:option.dataFile
  };
}

// A successful Save means the User explicitly owns ALL displayed values, including
// unchanged System defaults. Unknown fields and hidden system fields are rejected.
export async function saveOptions(args, { edited, revision }) {
  const composed=await composeOptions(args);
  const fieldList=viewDefFields(composed.viewDef);
  if (!isObject(edited)) throw new OptionSettingsError('編集結果はJSONオブジェクトである必要があります', 'VALIDATION_FAILED');
  const keys = leaves(edited).sort();
  const expected = fieldList.map(f=>f.field).sort();
  if (JSON.stringify(keys)!==JSON.stringify(expected)) {
    throw new OptionSettingsError('編集可能項目以外の追加、または編集項目の欠落があります', 'VALIDATION_FAILED');
  }
  const result={};
  for (const field of fieldList) {
    const parts=pathParts(field.field), value=getPath(edited,parts).value;
    const base=getPath(composed.effective,parts).value;
    checkValue(field,value,base);
    if(isMarkdownField(field)&&(field.readonly===true||field.edit?.readonly===true)&&value!==base)throw new OptionSettingsError(`${field.field}: 読取専用です`,'VALIDATION_FAILED');
    if (field.field==='new_tab_url') {
      try {
        const url=new URL(value);
        if (!['http:','https:'].includes(url.protocol) || !url.hostname || /\s/.test(value)) throw new Error();
      } catch { throw new OptionSettingsError('new_tab_url: 有効なhttp(s) URLを指定してください','VALIDATION_FAILED'); }
    }
    if (field.field==='index_folders' && value.some(v=>!v.trim())) throw new OptionSettingsError('index_folders: 空行は指定できません','VALIDATION_FAILED');
    if (field.field==='extensions' && (!value.length || value.some(v=>!/^\.[\w]+$/.test(v)))) throw new OptionSettingsError('extensions: .json などの拡張子を指定してください','VALIDATION_FAILED');
    setPath(result,parts,value);
  }
  await atomicSaveJson(composed.userFile, result, revision);
  return composeOptions(args);
}

export async function atomicSaveJson(userFile, result, revision, {verify=async()=>{}, noOp=false}={}) {
  // Lock before reading revision: concurrent editors cannot overwrite each other.
  await mkdir(path.dirname(userFile),{recursive:true});
  const lockFile=userFile+'.lock';
  let handle;
  try { handle=await open(lockFile,'wx'); }
  catch (err) {
    if (err.code==='EEXIST') throw new OptionSettingsError('他の保存処理が実行中です','LOCKED');
    throw err;
  }
  let tmpFile;
  try {
    const current=await jsonFile(userFile,{absent:{}});
    if (revision !== current.revision) throw new OptionSettingsError('User設定が外部で更新されました。再読み込みしてください','STALE_REVISION');
    await verify();
    if (noOp) return;
    const content=JSON.stringify(result,null,2)+'\n';
    tmpFile=userFile+'.tmp-'+randomUUID();
    const tmp=await open(tmpFile,'wx');
    try { await tmp.writeFile(content,'utf8'); await tmp.sync(); }
    finally { await tmp.close(); }
    if ((await jsonFile(userFile,{absent:{}})).revision !== revision) throw new OptionSettingsError('保存中に外部変更されました。','STALE_REVISION');
    await verify();
    await rename(tmpFile,userFile);
    tmpFile=null;
  } finally {
    if (tmpFile) await rm(tmpFile,{force:true}).catch(()=>{});
    await handle.close();
    await rm(lockFile,{force:true});
  }
}
