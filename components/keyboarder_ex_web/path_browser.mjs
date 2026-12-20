// Read-only host adapter for the physical Keyboarder Ex. It never reads file
// contents, changes files, or grants access to the separate JSON datasource API.
import path from 'node:path';
import {readdir,realpath,stat} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {portableFilePath,expandFilePath} from '../generic_editor/file_path_contract.mjs';

export function createPathBrowser({roots=[],downloads,drives,userProfile=process.env.USERPROFILE}={}){
 const entries=new Map(),ids=new Map();
 function issue(file,kind,label){
  const key=JSON.stringify([file,kind,label]);
  if(ids.has(key))return ids.get(key);
  if(entries.size>=100000)throw Error('探索項目の上限に達しました。');
  const item={id:randomBytes(18).toString('hex'),kind,label,path:file};
  entries.set(item.id,item);ids.set(key,item);return item;
 }
 function options(input={}){
  const mode=input.mode??'file_and_folder',filter=input.filter??'';
  if(!['folder','file_and_folder'].includes(mode)||typeof filter!=='string'||(filter&&!/^\*\.[a-z0-9]+$/i.test(filter)))throw Error('探索モードまたはファイルフィルターが不正です。');
  if(input.selectFolders!==undefined&&typeof input.selectFolders!=='boolean')throw Error('フォルダー選択指定が不正です。');
  return {mode,filter,selectFolders:input.selectFolders!==false};
 }
 function matches(name,o){return !o.filter||name.toLowerCase().endsWith(o.filter.slice(1).toLowerCase());}
 async function inspect(item){
  if(!item||!['folder','file'].includes(item.kind))throw Error('未登録の探索対象です。');
  const actual=await realpath(item.path);
  if(path.relative(actual,item.path)!=='')throw Error('探索対象が変更されました。');
  const s=await stat(actual);
  if(item.kind==='folder'?!s.isDirectory():!s.isFile())throw Error('探索対象が変更されました。');
  return actual;
 }
 async function rootItem(raw,label){
  try{const actual=await realpath(raw);if(!(await stat(actual)).isDirectory())return null;return issue(actual,'folder',label||actual);}catch{return null;}
 }
 async function rootView(type,notice){
  const list=type==='Files_Exp_Root'?roots:await drives();
  const items=[];
  for(const r of list||[]){
   if(r.pc||typeof r.path!=='string'||!path.isAbsolute(r.path))continue;
   const item=await rootItem(r.path,r.label);if(item)items.push(item);
  }
  return {label:type==='Files_Exp_Root'?'Files Exp':'ドライブ',items,notice,rootType:type};
 }
 async function folderView(item,o,preferredPath){
  const current=await inspect(item);
  const children=await readdir(current,{withFileTypes:true});
  const allowed=children.filter(e=>e.isDirectory()||o.mode!=='folder'&&e.isFile()&&matches(e.name,o));
  if(allowed.length>20000)throw Error('20,000件を超えるフォルダーは探索できません。');
  const folders=[],files=[];
  for(const e of allowed){
   const full=path.join(current,e.name);
   const entry=issue(full,e.isDirectory()?'folder':'file',e.name);
   if(e.isDirectory())folders.push(entry);else files.push(entry);
  }
  const nameOrder=(a,b)=>a.label.localeCompare(b.label,'ja',{numeric:true});
  folders.sort(nameOrder);files.sort(nameOrder);
  // Existing Downloads picker presented the newest file first.
  const isDownloads=!!downloads&&path.relative(path.resolve(downloads),current)==='';
  if(isDownloads&&files.length){
   const times=await Promise.all(files.map(async f=>{try{return (await stat(f.path)).mtimeMs;}catch{return 0;}}));
   const byId=new Map(files.map((f,i)=>[f.id,times[i]]));files.sort((a,b)=>byId.get(b.id)-byId.get(a.id)||nameOrder(a,b));
  }
  const items=isDownloads&&!o.selectFolders?[...files,...folders]:[...folders,...files],parent=path.dirname(current);
  return {label:current,folder:item,items,parent:parent!==current?issue(parent,'folder',path.basename(parent)||parent):null,
   selectedId:preferredPath?items.find(e=>path.relative(e.path,preferredPath)==='')?.id:undefined};
 }
 return {
  async start(input={}){
   const o=options(input),initial=input.initial??{type:'Drives'};
   if(!initial||!['Drives','Path','Files_Exp_Root'].includes(initial.type))throw Error('探索開始点の指定が不正です。');
   if(initial.type!=='Path')return rootView(initial.type);
   if(typeof initial.path!=='string'||!initial.path.trim()||initial.path.includes('\0'))throw Error('初期パスが不正です。');
   try{
    const raw=initial.path==='%Downloads%'?downloads:expandFilePath(initial.path,userProfile);
    if(!raw||!path.isAbsolute(raw))throw Error('絶対パスが必要です。');
    const actual=await realpath(raw),s=await stat(actual);
    if(!s.isFile()&&!s.isDirectory())throw Error('初期パスはファイルまたはフォルダーを指定してください。');
    const dir=s.isDirectory()?actual:path.dirname(actual);
    return await folderView(issue(dir,'folder',path.basename(dir)||dir),o,s.isFile()?actual:null);
   }catch{return rootView('Drives','初期パスを開けません。ドライブから選択してください。');}
  },
  async browse(input={}){const o=options(input),item=entries.get(input.id);if(item?.kind!=='folder')throw Error('フォルダーを指定してください。');return folderView(item,o);},
  async choose(input={}){const o=options(input),item=entries.get(input.id);if(!item||item.kind==='folder'&&!o.selectFolders||item.kind==='file'&&(o.mode==='folder'||!matches(item.label,o)))throw Error('この項目は選択できません。');const actual=await inspect(item);return {kind:item.kind,path:actual,portablePath:portableFilePath(actual,userProfile)};}
 };
}
