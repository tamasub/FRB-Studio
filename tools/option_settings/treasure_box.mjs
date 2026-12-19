import path from 'node:path';
import {homedir} from 'node:os';
import {readFile,stat,realpath} from 'node:fs/promises';
export const TREASURE_BOX_NAME='frb_treasure_box.json';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// The ordinal id is a UI navigation key, not a persistent registration identity.
export function normalizeTreasureSourceRef(ref){
 if(!object(ref)||['name','type','url'].some(k=>typeof ref[k]!=='string'||!ref[k].trim()||ref[k].length>8192)||(ref.table!=null&&(typeof ref.table!=='string'||!ref.table.trim()||ref.table.length>8192)))throw Error('宝箱のデータソース参照が不正です');
 return {name:ref.name,type:ref.type,url:ref.url,table:ref.table??null};
}
export const sameTreasureSourceRef=(a,b)=>JSON.stringify(normalizeTreasureSourceRef(a))===JSON.stringify(normalizeTreasureSourceRef(b));
async function readJson(file){if((await stat(file)).size>8*1024*1024)throw Error('宝箱のJSONが大きすぎます');return JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));}
// The Launch host passes its UserConfig and config directories. UserData and
// defaults are their siblings; neither directory is created or written here.
export async function treasureSources({userRoot,systemRoot},trace=()=>{}){
 const candidates=[path.join(path.dirname(userRoot),'UserData',TREASURE_BOX_NAME),path.join(path.dirname(systemRoot),'defaults',TREASURE_BOX_NAME)];
 let data,file;
 for(const candidate of candidates){
  try{data=await readJson(candidate);file=candidate;break;}
  catch(e){if(e.code!=='ENOENT'){trace('treasure.box.error',{path:candidate});throw Error('宝箱のJSONを読み込めません: '+candidate);}}
 }
 if(!file)throw Error('宝箱が見つかりません: '+candidates.join(' / '));
 trace('treasure.box.loaded',{path:file});
 if(!Array.isArray(data.data_sources))throw Error('宝箱に data_sources がありません: '+file);
 return data.data_sources.map((s,i)=>{if(!object(s)||typeof s.caption!=='string'||typeof s.data_type!=='string'||typeof s.url!=='string')throw Error('宝箱のデータソース定義が不正です: '+(i+1));return {id:String(i),name:s.caption,label:s.caption,type:s.data_type,url:s.url,table:s.table,registration_ref:{name:s.caption,type:s.data_type,url:s.url,table:s.table||null},explorer_view_def_id:s.explorer_view_def_id,columns:s.columns,sort:s.sort,row_actions:s.row_actions,output_template:s.output_template};});
}
// Caption metadata only: never import a Treasure Box projection or computed fields.
// The caller has already authorized the DB. Match canonical DB + table, and
// never choose between conflicting labels from equally specific registrations.
export async function sqliteFieldCaptions(args,db,table,fields){
 const canonical=p=>process.platform==='win32'?p.toLowerCase():p;
 let sources;try{sources=await treasureSources(args);}catch{return new Map();}
 const target=canonical(await realpath(db)),allowed=new Set(fields.map(f=>f.field)),exact=new Map(),generic=new Map();
 for(const s of sources){
  if(s.type!=='sqlite_table'||(s.table&&s.table!==table)||!path.isAbsolute(s.url)||!Array.isArray(s.columns))continue;
  let source;try{source=canonical(await realpath(s.url));}catch{continue;}if(source!==target)continue;
  const map=s.table?exact:generic;
  for(const c of s.columns){if(!c||!allowed.has(c.field)||c.value!=null&&c.value!==''||typeof c.caption!=='string'||!c.caption.trim()||c.caption===c.field)continue;
   if(!map.has(c.field))map.set(c.field,new Set());map.get(c.field).add(c.caption);
  }
 }
 const result=new Map();for(const field of allowed){const choices=exact.get(field)||generic.get(field);if(choices?.size===1)result.set(field,[...choices][0]);}return result;
}
// Same CLI default credential convention as Launch's publication adapter.
// Keep the token server-side; anonymous public reads remain available without login.
export async function qiitaReadToken({userRoot,systemRoot}){
 let cfg={};for(const dir of [userRoot,systemRoot,path.join(path.dirname(systemRoot),'defaults')]){try{cfg=await readJson(path.join(dir,'blog_publish.json'));break;}catch(e){if(e.code!=='ENOENT')throw Error('Qiita認証設定を確認してください');}}
 const file=cfg.qiita_credentials?String(cfg.qiita_credentials).replace(/^~(?=[/\\])/,homedir()):path.join(homedir(),'.config','qiita-cli','credentials.json');
 try{const creds=await readJson(file);const token=creds.credentials?.find(c=>c.name===creds.default)?.accessToken;return typeof token==='string'&&token.trim()?token.trim():undefined;}catch(e){if(e.code==='ENOENT')return undefined;throw Error('Qiita CLI 認証情報を確認してください');}
}
export function qiitaEndpoint(value){const u=new URL(value);if(u.origin!=='https://qiita.com'||u.username||u.password||u.search||u.hash||!/^\/api\/v2\/users\/[A-Za-z0-9_-]+\/items$/.test(u.pathname))throw Error('Qiitaユーザー記事一覧APIのURLを指定してください');return u;}
export async function qiitaArticles(source,{fetcher=fetch,token,trace=()=>{}}={}){
 const endpoint=qiitaEndpoint(source.url),rows=[],seen=new Set();let bytes=0;
 if(endpoint.pathname.includes('/YOUR_QIITA_USER_ID/'))throw Error('defaults の frb_treasure_box.json を UserData にコピーして、URLに自分のQiitaユーザーIDを指定してください。');
 const signal=AbortSignal.timeout(60000);
 for(let page=1;page<=200;page++){
  const u=new URL(endpoint);u.searchParams.set('page',String(page));u.searchParams.set('per_page','100');
  const headers={Accept:'application/json'};if(token)headers.Authorization='Bearer '+token;
  trace('treasure.qiita.request',{url:String(u),authenticated:!!token});
  const response=await fetcher(u,{headers,redirect:'error',signal});
  trace('treasure.qiita.response',{status:response.status,page});
  if(!response.ok)throw Error('Qiita API取得失敗 (HTTP '+response.status+')'+(response.status===429?'：利用制限に達しました':''));
  const chunks=[];for await(const chunk of response.body){bytes+=chunk.length;if(bytes>64*1024*1024)throw Error('Qiita取得データが64MBを超えました');chunks.push(Buffer.from(chunk));}
  const items=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!Array.isArray(items)||items.length>100||items.some(r=>!object(r)||typeof r.id!=='string'))throw Error('Qiita APIの応答形式が不正です');
  for(const row of items){if(!seen.has(row.id)){seen.add(row.id);rows.push(row);}}
  if(items.length<100||Number(response.headers.get('total-count')||Infinity)<=page*100){trace('treasure.qiita.complete',{count:rows.length});return rows;}
 }
 throw Error('Qiita記事が取得上限（200ページ）を超えました');
}


// Resolve exclusively against the *current registered Treasure Box*, not an
// arbitrary path supplied by Logos or pasted into an asset. Prefer a table-
// specific registration; ambiguous candidates are intentionally rejected.
export async function resolveTreasureSetSource(args,scope,sourceRef){
 let identity;try{identity=JSON.parse(scope);}catch{throw Error('セット定義のデータソース識別情報が不正です');}
 if(!object(identity))throw Error('セット定義のデータソース識別情報が不正です');
 const sources=await treasureSources(args),matches=[];
 if(typeof identity.db_path==='string'&&typeof identity.table==='string'&&identity.table){
  const canonical=p=>process.platform==='win32'?p.toLowerCase():p;
  for(const s of sources){
   if(s.type!=='sqlite_table'||(s.table&&s.table!==identity.table)||!path.isAbsolute(s.url))continue;
   let db;try{db=canonical(await realpath(s.url));}catch{continue;}
   if(db===identity.db_path)matches.push({...s,table:identity.table,priority:s.table?1:0});
  }
 }else if(typeof identity.source==='string'){
  for(const s of sources)if(s.type===identity.type&&s.url===identity.source&&(!s.table||s.table===identity.table)){
   if(s.type==='sqlite_table'&&!identity.table)continue;
   matches.push({...s,...(identity.table?{table:identity.table}:{}),priority:s.table?1:0});
  }
 }
 // An explicitly saved reference takes precedence over the legacy specificity rule.
 // A changed/missing reference must never silently select a different registration.
 const priority=Math.max(...matches.map(m=>m.priority));
 const exact=sourceRef===undefined?matches.filter(s=>s.priority===priority):matches.filter(s=>sameTreasureSourceRef(s.registration_ref,sourceRef));
 if(exact.length!==1)throw Error(exact.length?'セットのデータソースが複数登録されています（'+exact.map(s=>s.name).join('、')+'）。宝箱の元のデータソースから超わがままセットを同じ名前で保存し直してください。'+(sourceRef!==undefined?' 同一名称の登録は識別できる名称に変更してください。':''):sourceRef!==undefined?'保存されたデータソースが宝箱に登録されていません。元のデータソースから超わがままセットを同じ名前で保存し直してください。':'セットのデータソースが宝箱に登録されていません。');
 const {priority:_,...source}=exact[0];return source;
}
