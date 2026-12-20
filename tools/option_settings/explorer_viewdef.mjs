import {readAssetJson} from '../../wwwroot/js/components/common_named_asset_resolver/asset_sources.mjs';
import '../../components/value_formatter/value_formatter.js';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,mkdir,rename,writeFile,unlink,realpath} from 'node:fs/promises';
const read=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
const queues=new Map();
export async function explorerProfile({userRoot,systemRoot},db,table,fields,explicit){
 let formats,defaults;
 try{[formats,defaults]=await Promise.all([readAssetJson('studio.format.registry',{systemRoot}),readAssetJson('studio.view_def.defaults',{systemRoot})]);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 const canonical=await realpath(db),identity={db_path:process.platform==='win32'?canonical.toLowerCase():canonical,table};
 const key=createHash('sha256').update(JSON.stringify(identity)).digest('hex');
 if(explicit!=null&&explicit!==''&&(typeof explicit!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(explicit)))throw Error('探索ViewDef ID が不正です');
 const file=path.join(path.dirname(userRoot),'UserData','ViewDefs',(explicit||key)+'.viewdef.json');
 const readCurrent=async()=>{try{const value=await read(file);if(value.schema_version!=='1.0'||JSON.stringify(value.source)!==JSON.stringify(identity)||!Array.isArray(value.fields))throw Error('探索ViewDefの対象または形式が一致しません');return value;}catch(e){if(e.code!=='ENOENT')throw e;return {schema_version:'1.0',source:identity,fields:[]};}};
 const viewDef=await readCurrent(),allowed=new Map(fields.map(f=>[f.field,f]));
 const save=async body=>{
  if(!body||!['initialize','update'].includes(body.mode)||!Array.isArray(body.fields)||body.fields.length>64||!body.fields.length)throw Error('ViewDef更新形式が不正です');
  const seen=new Set();const patches=body.fields.map(f=>{if(!f||!allowed.has(f.field)||seen.has(f.field))throw Error('未許可の項目です');seen.add(f.field);const p={field:f.field};
   if(Object.hasOwn(f,'width')){const w=defaults.grid.column_width;if(!Number.isInteger(f.width)||f.width<w.manual_minimum||f.width>w.manual_maximum)throw Error('列幅が範囲外です');p.width=f.width;p.width_source=body.mode==='initialize'?'auto':'user';}
   if(Object.hasOwn(f,'format_ref')){if(typeof f.format_ref!=='string'||!globalThis.FRBValueFormatter.lookup(formats,f.format_ref))throw Error('表示形式が不正です');p.format_ref=f.format_ref;}
   if(Object.keys(p).length===1)throw Error('更新項目がありません');return p;});
  const previous=queues.get(file)||Promise.resolve();const job=previous.catch(()=>{}).then(async()=>{const current=await readCurrent(),map=new Map(current.fields.map(f=>[f.field,f]));for(const p of patches){const f=allowed.get(p.field),t=defaults.grid.type_defaults[f.format_type||f.type]||{};const base={field:f.field,caption:f.field,type:f.type,visible:true,align:t.align||'left'};const currentField=map.get(p.field);map.set(p.field,body.mode==='initialize'?{...base,...p,...currentField}:{...base,...currentField,...p});}current.fields=[...map.values()];await mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';try{await writeFile(temp,JSON.stringify(current,null,2)+'\n',{flag:'wx'});await rename(temp,file);}finally{await unlink(temp).catch(()=>{});}return current;});queues.set(file,job);try{return await job;}finally{if(queues.get(file)===job)queues.delete(file);}
 };
 return {publicData:{formats,defaults,viewDef,fields:[...allowed.keys()]},save};
}
