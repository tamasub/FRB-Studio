import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,mkdir,realpath,lstat,writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
const configName='forger_image_roots.json';
export async function imageConfig({systemRoot,userRoot},documentFile){
 const read=async dir=>{try{return JSON.parse(await readFile(path.join(dir,configName),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return null;}};
 const system=await read(systemRoot),user=await read(userRoot),cfg=user||system||{image_roots:{},default_image_root:''};
 const roots=Object.fromEntries(Object.entries(cfg.image_roots||{}).filter(([k,v])=>/^[\w-]+$/.test(k)&&typeof v==='string'&&path.isAbsolute(v)));
 const variables=Object.fromEntries(Object.entries(cfg.variables||{}).filter(([k,v])=>/^[\w-]+$/.test(k)&&['string','number','boolean'].includes(typeof v)&&!Object.hasOwn(roots,k)));
 // Existing user config may predate the Zenn setting. Inherit just this new
 // variable from System unless explicitly overridden (empty disables it).
 const zenn=process.env.FRB_ZENN_ARTICLES_ROOT??cfg.variables?.zenn_articles_root??system?.variables?.zenn_articles_root;
 if(typeof zenn==='string')variables.zenn_articles_root=zenn;
 const result={variables,image_roots:roots,default_image_root:Object.hasOwn(roots,cfg.default_image_root)?cfg.default_image_root:''};
 if(documentFile&&typeof zenn==='string'&&path.isAbsolute(zenn)&&path.extname(documentFile).toLowerCase()==='.md'&&equal(path.resolve(zenn),path.dirname(path.resolve(documentFile)))){
  result.zenn_image_root=path.join(path.dirname(path.resolve(zenn)),'images');
 }
 return result;
}
const validName=s=>typeof s==='string'&&s.length>0&&s.length<=180&&!/[<>:"/\\|?*\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)&&!/^\.{1,2}$/.test(s)&&!/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s);
const equal=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const pngSig=Buffer.from([137,80,78,71,13,10,26,10]);
async function folder(cfg,root,storage,create){
 if(typeof root!=='string'||!Object.values(cfg.image_roots).some(v=>equal(path.resolve(v),path.resolve(root)))||!path.isAbsolute(root))throw Error('未登録の画像ルートです');
 if(!validName(storage))throw Error('画像収録フォルダー名が不正です');
 if(create)await mkdir(root,{recursive:true});const base=await realpath(root),dest=path.join(base,storage);
 if(create)await mkdir(dest,{recursive:false}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 const st=await lstat(dest);if(!st.isDirectory()||st.isSymbolicLink()||!equal(await realpath(dest),dest))throw Error('画像収録先が許可範囲外です');return dest;
}
export async function storeImage(cfg,{root,storage,data,mode='folder',zenn=false}){
 if(zenn){
  if(!cfg.zenn_image_root||mode!=='hash')throw Error('Zenn画像の収録先が不正です');
  root=cfg.zenn_image_root;
  cfg={...cfg,image_roots:{...cfg.image_roots,zenn:root}};
 }
 if(typeof data!=='string'||data.length>28*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('PNGデータが不正です');
 const buf=Buffer.from(data,'base64');if(buf.length<33||!buf.subarray(0,8).equals(pngSig)||buf.toString('ascii',12,16)!=='IHDR')throw Error('PNG形式が必要です');
 if(mode==='hash'){
  const digest=createHash('sha256').update(buf).digest('hex');
  const first=await folder(cfg,root,digest.slice(0,2),true);const dest=path.join(first,digest.slice(2,4));
  await mkdir(dest).catch(e=>{if(e.code!=='EEXIST')throw e;});const st=await lstat(dest);if(!st.isDirectory()||st.isSymbolicLink()||!equal(await realpath(dest),dest))throw Error('画像収録先が許可範囲外です');
  const name=digest+'.png',file=path.join(dest,name);
  try{await writeFile(file,buf,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;const st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||!equal(await realpath(file),file)||!(await readFile(file)).equals(buf))throw Error('ハッシュ画像の実体が一致しません');}
  return {name,relative:digest.slice(0,2)+'/'+digest.slice(2,4)+'/'+name};
 }
 if(mode!=='folder')throw Error('画像収録方式が不正です');
 const dest=await folder(cfg,root,storage,true);const name=new Date().toISOString().replace(/[-:TZ.]/g,'')+'_'+randomUUID()+'.png';await writeFile(path.join(dest,name),buf,{flag:'wx'});return {name};
}
export async function loadImage(cfg,{root,storage,name}){
 if(!validName(name)||!name.toLowerCase().endsWith('.png'))throw Error('画像ファイル名が不正です');
 const dest=await folder(cfg,root,storage,false),file=path.join(dest,name),st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>21*1024*1024||!equal(await realpath(file),file))throw Error('画像が読み込めません');
 const buf=await readFile(file);if(!buf.subarray(0,8).equals(pngSig))throw Error('PNG形式が必要です');return {data:'data:image/png;base64,'+buf.toString('base64')};
}

// Read-only ordinary Markdown image references. No unrestricted file-serving API.
export async function loadImageReference(cfg,documentFile,value){
 if(typeof value!=='string'||!value||value.length>4096||/[\x00-\x1f]/.test(value))throw Error('画像パスが不正です');
 let decoded;if(/^file:\/\/\//i.test(value)){decoded=fileURLToPath(value);}else{try{decoded=decodeURIComponent(value);}catch{decoded=value;}}
 if(/[\x00-\x1f]/.test(decoded)||/^[/\\]{2}/.test(decoded)||(/^[a-z][a-z0-9+.-]*:/i.test(decoded)&&!(/^[a-z]:[/\\]/i.test(decoded))))throw Error('画像パスが不正です');
 const zenn=cfg.zenn_image_root&&decoded.startsWith('/images/');
 const file=zenn?path.resolve(cfg.zenn_image_root,decoded.slice('/images/'.length)):path.resolve(path.dirname(documentFile),decoded);
 const within=(base,target)=>{const r=path.relative(base,target);return !!r&&!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep);};
 const roots=zenn?[cfg.zenn_image_root]:[path.dirname(documentFile),...Object.values(cfg.image_roots)];if(!roots.some(root=>within(path.resolve(root),file)))throw Error('許可された画像フォルダー外です');const actual=await realpath(file);let allowed=false;for(const root of roots){try{const base=await realpath(root);if(within(base,actual)){allowed=true;break;}}catch{}}
 if(!allowed)throw Error('許可された画像フォルダー外です');
 const st=await lstat(actual);if(!st.isFile()||st.size>21*1024*1024)throw Error('画像を読み込めません');
 const buf=await readFile(actual),ext=path.extname(actual).toLowerCase();
 const type=ext==='.png'&&buf.subarray(0,8).equals(pngSig)?'png':/^[.]jpe?g$/.test(ext)&&buf[0]===255&&buf[1]===216&&buf[2]===255?'jpeg':ext==='.gif'&&/^GIF8[79]a$/.test(buf.toString('ascii',0,6))?'gif':ext==='.webp'&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'?'webp':ext==='.bmp'&&buf.toString('ascii',0,2)==='BM'?'bmp':null;
 if(!type)throw Error('未対応または不正な画像形式です');return {data:'data:image/'+type+';base64,'+buf.toString('base64')};
}
