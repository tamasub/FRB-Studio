import path from 'node:path';
import {readFile,mkdir,realpath,lstat,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const configName='forger_image_roots.json';
export async function imageConfig({systemRoot,userRoot}){
 let cfg;for(const dir of [userRoot,systemRoot]){try{cfg=JSON.parse(await readFile(path.join(dir,configName),'utf8'));break;}catch(e){if(e.code!=='ENOENT')throw e;}}
 cfg??={image_roots:{},default_image_root:''};
 const roots=Object.fromEntries(Object.entries(cfg.image_roots||{}).filter(([k,v])=>/^[\w-]+$/.test(k)&&typeof v==='string'&&path.isAbsolute(v)));
 const variables=Object.fromEntries(Object.entries(cfg.variables||{}).filter(([k,v])=>/^[\w-]+$/.test(k)&&['string','number','boolean'].includes(typeof v)&&!Object.hasOwn(roots,k)));
 return {variables,image_roots:roots,default_image_root:Object.hasOwn(roots,cfg.default_image_root)?cfg.default_image_root:''};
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
export async function storeImage(cfg,{root,storage,data}){
 if(typeof data!=='string'||data.length>28*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('PNGデータが不正です');
 const buf=Buffer.from(data,'base64');if(buf.length<33||!buf.subarray(0,8).equals(pngSig)||buf.toString('ascii',12,16)!=='IHDR')throw Error('PNG形式が必要です');
 const dest=await folder(cfg,root,storage,true);const name=new Date().toISOString().replace(/[-:TZ.]/g,'')+'_'+randomUUID()+'.png';await writeFile(path.join(dest,name),buf,{flag:'wx'});return {name};
}
export async function loadImage(cfg,{root,storage,name}){
 if(!validName(name)||!name.toLowerCase().endsWith('.png'))throw Error('画像ファイル名が不正です');
 const dest=await folder(cfg,root,storage,false),file=path.join(dest,name),st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>21*1024*1024||!equal(await realpath(file),file))throw Error('画像が読み込めません');
 const buf=await readFile(file);if(!buf.subarray(0,8).equals(pngSig))throw Error('PNG形式が必要です');return {data:'data:image/png;base64,'+buf.toString('base64')};
}
