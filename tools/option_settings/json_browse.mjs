import path from 'node:path';
import {realpath,readdir,stat,open} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
const MAX=32*1024*1024;
// Capabilities are session-local, issued only for entries the host has listed.
// Direct datasource resolution is restricted to the same canonical allowed roots.
export function createJSONBrowser(roots,baseDirectory,browseRoots=null){
 const entries=new Map(),byPath=new Map();let initial,visible;
 function issue(file,root,kind,label){const k=JSON.stringify([file,root,kind]);if(byPath.has(k))return byPath.get(k);if(entries.size>=100000)throw Error('探索項目の上限に達しました。');const item={id:randomBytes(18).toString('hex'),kind,label};entries.set(item.id,{file,root,kind});byPath.set(k,item);return item;}
 async function init(list=roots){const result=[];const seen=new Set();for(const r of list){if(!r.path)continue;try{const dir=await realpath(r.path);if(seen.has(dir)||!(await stat(dir)).isDirectory())continue;seen.add(dir);result.push(issue(dir,dir,'directory',r.label+' — '+dir));}catch{}}return result;}
 function inside(root,file){const rel=path.relative(root,file);return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);}
 async function checked(id,kind){const item=entries.get(id);if(!item||item.kind!==kind)throw Error('未登録の探索対象です。');const actual=await realpath(item.file);if(actual!==item.file||!inside(item.root,actual))throw Error('探索範囲外です。');return item;}
 async function resolveDescriptor(value,kind='json'){
  const pattern=kind==='sqlite'?/\.(db|sqlite|sqlite3)$/i:/\.json$/i;
  if(typeof value!=='string'||!value.trim()||!pattern.test(value)||value.includes('\0'))throw Error('datasource に有効なJSONパスを指定してください。');
  if(!path.isAbsolute(value)&&!baseDirectory)throw Error('相対パスの基準文書がありません。');
  const requested=path.resolve(baseDirectory||process.cwd(),value);
  const actual=await realpath(requested);
  const rootsList=initial??=await init();
  const owner=rootsList.map(x=>entries.get(x.id).root).find(root=>inside(root,actual)&&inside(root,requested));
  if(!owner||actual!==requested||!pattern.test(actual))throw Error('datasource が許可されたJSON探索範囲外です。');
  if(!(await stat(actual)).isFile())throw Error('通常ファイルのみ探索できます。');return issue(actual,owner,kind,path.basename(actual));
 }
 return {async resolveSQLite(value){if(!path.isAbsolute(value||''))throw Error('DBのフルパスを指定してください。');return resolveDescriptor(value,'sqlite');},async sqlitePath(id){return (await checked(id,'sqlite')).file;},async selectedPath(id){const item=await checked(id,'json');return {path:item.file};},async resolve(value){const item=await resolveDescriptor(value);return this.read(item.id);},async browse(id){if(!id)return browseRoots?.length?(visible??=await init(browseRoots)):(initial??=await init());const item=await checked(id,'directory');const children=await readdir(item.file,{withFileTypes:true});const allowed=children.filter(e=>e.isDirectory()||e.isFile()&&/\.json$/i.test(e.name)).sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory())||a.name.localeCompare(b.name,'ja'));if(allowed.length>20000)throw Error('20,000件を超えるフォルダーは探索できません。');return allowed.map(e=>issue(path.join(item.file,e.name),item.root,e.isDirectory()?'directory':'json',e.name));},async read(id){const item=await checked(id,'json');const f=await open(item.file,'r');try{const s=await f.stat();if(!s.isFile()||s.size>MAX)throw Error('JSONは32MB以下の通常ファイルのみです。');const bytes=Buffer.alloc(s.size+1);let n=0;while(n<bytes.length){const r=await f.read(bytes,n,bytes.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead;}if(n!==s.size)throw Error('読み込み中にファイルサイズが変わりました。');let root;try{root=JSON.parse(bytes.subarray(0,n).toString('utf8').replace(/^\uFEFF/,''));}catch{throw Error('JSONの構文が不正です。');}return {root};}finally{await f.close();}}};
}
