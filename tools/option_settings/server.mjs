// A small loopback-only host for the ONE generic ViewDef editor. No external network binding.
import http from 'node:http';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { markdownStyles,markdownScripts } from '../../components/generic_editor/markdown_assets.mjs';
import { optionsCatalog,composeOptions,saveOptions } from './options_core.mjs';
import { createJSONBrowser } from './json_browse.mjs';
import { createPathBrowser } from '../../components/keyboarder_ex_web/path_browser.mjs';
import { composeDocument,saveDocument,prepareDocumentAction } from '../../components/generic_editor/document_core.mjs';

import {explorerProfile} from './explorer_viewdef.mjs';
import {forgerLogosHistory} from './forger_logos_history.mjs';
import {wagamamaDefinitions,listWagamamaSets,resolveWagamamaSet} from './wagamama_definitions.mjs';
import {treasureSources,qiitaArticles,qiitaReadToken,sqliteFieldCaptions,resolveTreasureSetSource,normalizeTreasureSourceRef,sameTreasureSourceRef} from './treasure_box.mjs';
import {imageConfig,storeImage,loadImage,loadImageReference} from './image_storage.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const editorRoot = path.resolve(here, '../../components/generic_editor');
// Keep the existing browser URLs; only the physical asset ownership changes.
const staticFiles = new Map([
  ['/', path.join(here, 'web', 'index.html')],
  ['/index.html', path.join(here, 'web', 'index.html')],
  ...['editor.js','editor.css','field_contract.mjs','markdown_assets.mjs','markdown_field.mjs','quick_dive.mjs'].map(name => ['/'+name, path.join(editorRoot, name)]),
]);
const opts = {};
for (let i=2;i<process.argv.length;i+=2) {
  const key=process.argv[i],value=process.argv[i+1];
  if (!['--studio-root','--system-root','--user-root','--data-source-db','--document','--downloads','--git-repositories','--json-root','--exp-roots','--quick-dive','--treasure-folder'].includes(key) || !value) throw new Error('Bad argument: '+key);
  opts[key.slice(2).replace(/-/g,'')] = ['--git-repositories','--exp-roots'].includes(key)?JSON.parse(value):path.resolve(value);
}
const coreArgs={studioRoot:opts.studioroot,systemRoot:opts.systemroot,userRoot:opts.userroot};
if (!Object.values(coreArgs).every(Boolean)) throw new Error('Usage: server.mjs --studio-root <dir> --system-root <dir> --user-root <dir>');
for(const asset of [...markdownStyles,...markdownScripts])staticFiles.set(asset,path.join(coreArgs.studioRoot,asset.slice(1)));
// The host supplies the Validation Type Registry asset to the browser
// (editor.js loadValidationRegistry); components never read files themselves.
staticFiles.set('/data/json/config/validation_type_registry_v0_1.json',path.join(coreArgs.studioRoot,'data/json/config/validation_type_registry_v0_1.json'));
// Format definition assets (表示形式定義資産) live in the common asset
// residence under Launch: FRB_Launch/FRB_Assets/format_definitions. The
// namespace (studio.format.*) is the address; this resolution platform
// knows the physical place. systemRoot is FRB_Launch/config, so the asset
// residence is its sibling. The legacy config/format_def.json stays as
// compatibility only.
staticFiles.set('/frb-assets/format_definitions/format_def.json',path.join(path.dirname(coreArgs.systemRoot),'FRB_Assets','format_definitions','format_def.json'));
// Rule assets live in FRB_Assets/rules_docs (Forger憲法). Same resolution
// platform: the host fetches the asset named by the document's asset_file.
staticFiles.set('/frb-assets/rules_docs/forger_constitution.json',path.join(path.dirname(coreArgs.systemRoot),'FRB_Assets','rules_docs','forger_constitution.json'));
const actionRegistryPath=path.join(path.dirname(coreArgs.systemRoot),'defaults','forger_actions.json');
const documentArgs=opts.document?{documentFile:opts.document,studioRoot:coreArgs.studioRoot,selectOptions:{git_repositories:opts.gitrepositories},actionRegistryPath,markdownTemplate:path.join(path.dirname(coreArgs.systemRoot),'templates','forger','Forger Document Template.json')}:null;
const expRoots=Array.isArray(opts.exproots)?opts.exproots.filter(r=>r&&typeof r.path==='string'&&typeof r.label==='string'&&path.isAbsolute(r.path)):null;
const jsonBrowser=createJSONBrowser([
  ...(expRoots||[]),
  {label:'文書フォルダー',path:opts.document&&path.dirname(opts.document)},
  {label:'Downloads',path:opts.downloads},
  {label:'FRB Studio',path:opts.studioroot},
  {label:'Launch / System',path:path.dirname(opts.systemroot)},
  {label:'User設定',path:opts.userroot},
  {label:'追加許可フォルダー',path:opts.jsonroot}
],opts.document&&path.dirname(opts.document),expRoots);
const pathBrowser=createPathBrowser({roots:expRoots||[],downloads:opts.downloads,drives:async()=>{
  if(process.platform!=='win32')return [{label:'/',path:'/'}];
  const script=path.join(path.dirname(coreArgs.systemRoot),'src','system_drives.py');
  const {stdout}=await promisify(execFile)(process.env.FRB_DATA_PYTHON||'python',[script,'--json'],{encoding:'utf8',timeout:15000,windowsHide:true});
  return JSON.parse(stdout);
}});
const quickFile=opts.quickdive;
const treasureFolder=opts.treasurefolder;
if(treasureFolder&&(quickFile||documentArgs))throw Error('Treasure Explorer is a separate read-only mode');
const quickMarkdown=quickFile&&path.extname(quickFile).toLowerCase()==='.md';
const quickSQLite=quickFile&&/\.(db|sqlite|sqlite3)$/i.test(quickFile);
const profileHandles=new Map();
async function sqliteSnapshot(db,action,table,explicit,includeCaptions=false){
 if(action==='rows'&&!table)throw Error('テーブルを指定してください。');
 const args=[path.join(coreArgs.studioRoot,'components/data_source/read_snapshot.py'),db,action,...(action==='rows'?[table]:[])];
 const {stdout}=await promisify(execFile)(process.env.FRB_DATA_PYTHON||'python',args,{encoding:'utf8',maxBuffer:40*1024*1024,timeout:15000,windowsHide:true});const result=JSON.parse(stdout);
 if(action==='rows'){const profile=await explorerProfile(coreArgs,db,table,result.fields,explicit);if(profile){const id=randomBytes(24).toString('hex');profileHandles.set(id,profile.save);if(profileHandles.size>256)profileHandles.delete(profileHandles.keys().next().value);result.profile={...profile.publicData,id};}if(includeCaptions){const captions=await sqliteFieldCaptions(coreArgs,db,table,result.fields);result.fields=result.fields.map(f=>({...f,caption:captions.get(f.field)||f.caption}));}}return result;
}
let quickForger=false;
const quickBrowser=quickFile?createJSONBrowser([{label:'選択したファイル',path:path.dirname(quickFile)}]):null;
const token=randomBytes(24).toString('hex');
const json=(res,status,body)=>{
  const bytes=Buffer.from(JSON.stringify(body));
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':bytes.length});
  res.end(bytes);
};
const sendError=(res,error)=>json(res,error?.code==='STALE_REVISION'?409:400,{error:error?.code||'ERROR',message:String(error?.message||error)});
// JSON-lines protocol to the Launch host; log metadata only, never credentials or article data.
const treasureTrace=(event,fields={})=>console.log(JSON.stringify({trace:event,...fields}));
// Only bounded, named numeric startup measurements can enter the existing log bridge.
// Never forward arbitrary browser strings, URLs, tokens, paths or document data.
const startupFields={
 summary:new Set(['module_ms','catalog_ms','compose_ms','image_config_ms','field_count','assets_wait_ms','assets_reused','css_count','css_ms','js_count','js_ms','mermaid_loaded','slowest_js_ms','slowest_js_index','registry_ms','fields_build_ms','markdown_field_ms','markdown_fields','markdown_chars','markdown_lines','markdown_mount_ms','markdown_bind_ms','markdown_mode_ms','markdown_parse_ms','markdown_paint_count','markdown_paint_ms','finalize_ms','success','ready_ms','finished_ms','visible_at_ready']),
 frame:new Set(['frame_ms','visible'])
};
const startupReported=new Set();
const server=http.createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob: https: http:; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'");
  try {
    const u=new URL(req.url,'http://localhost');
    // Host checks protect against DNS rebinding; a per-session token protects
    // every JSON API against local cross-origin websites and other processes.
    const host=String(req.headers.host||'').split(':')[0].toLowerCase();
    if (!['127.0.0.1','localhost'].includes(host)) return json(res,403,{error:'HOST_DENIED'});
    if (req.method==='GET' && staticFiles.has(u.pathname)) {
      const asset=staticFiles.get(u.pathname);
      const name=path.basename(asset);
      const content=await readFile(asset);
      const kind=(/\.m?js$/.test(name))?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.json')?'application/json':'text/html';
      res.writeHead(200,{'Content-Type':kind+'; charset=utf-8','Cache-Control':'no-store'});res.end(content);return;
    }
    if (req.headers['x-frb-option-token']!==token) return json(res,403,{error:'TOKEN_DENIED'});
    if (req.headers.origin && req.headers.origin!==`http://${req.headers.host}`) return json(res,403,{error:'ORIGIN_DENIED'});
    if(req.method==='POST'&&u.pathname==='/api/diagnostics/startup'&&documentArgs){
      if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});
      const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>4096)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}
      let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return json(res,400,{error:'INVALID_STARTUP_METRICS'});}
      const kind=body?.kind,metrics=body?.metrics,allowed=typeof kind==='string'&&Object.hasOwn(startupFields,kind)?startupFields[kind]:null;
      if(!allowed||!metrics||typeof metrics!=='object'||Array.isArray(metrics)||
        Object.entries(metrics).some(([k,v])=>!allowed.has(k)||!Number.isFinite(v)||v<0||v>1e9)||
        (kind==='summary'&&(![0,1].includes(metrics.success)||!Number.isFinite(metrics.finished_ms)||![0,1].includes(metrics.visible_at_ready)||(metrics.success===1&&(!Number.isFinite(metrics.ready_ms)||metrics.ready_ms>metrics.finished_ms))))||
        (kind==='frame'&&(!Number.isFinite(metrics.frame_ms)||![0,1].includes(metrics.visible))))return json(res,400,{error:'INVALID_STARTUP_METRICS'});
      if(!startupReported.has(kind)){
        startupReported.add(kind);
        const rounded=Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,Math.round(v*1000)/1000]));
        const slowest=kind==='summary'&&Number.isInteger(metrics.slowest_js_index)?markdownScripts[metrics.slowest_js_index]:null;
        treasureTrace('web.startup.'+kind,{metrics:rounded,...(slowest?{slowest_js:slowest}:{})});
      }
      return json(res,200,{ok:true});
    }
    if(req.method==='POST'&&u.pathname==='/api/data/explorer/outputs'){
      if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});
      const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>128*1024)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const outputs=await new Promise((resolve,reject)=>{
        const child=spawn(process.env.FRB_DATA_PYTHON||'python',['-m','components.data_explorer.output_cv'],{cwd:coreArgs.studioRoot,windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'}});
        const stdout=[],stderr=[];let bytes=0;const timer=setTimeout(()=>{child.kill();reject(Error('Output CV timeout'));},15000);
        child.on('error',e=>{clearTimeout(timer);reject(e);});child.stdin.on('error',()=>{});
        child.stdout.on('data',c=>{bytes+=c.length;if(bytes>1024*1024){child.kill();reject(Error('Output CV response too large'));}else stdout.push(c);});child.stderr.on('data',c=>{if(stderr.length<20)stderr.push(c);});
        child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Output CV 実行失敗: '+Buffer.concat(stderr).toString('utf8').slice(0,500)));try{resolve(JSON.parse(Buffer.concat(stdout).toString('utf8')));}catch(e){reject(e);}});
        child.stdin.end(JSON.stringify(input));
      });return json(res,200,outputs);
    }
    if(documentArgs&&u.pathname==='/api/data/explorer/logos-history'&&['GET','POST'].includes(req.method)){
      let body;if(req.method==='POST'){
        if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});
        const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>16*1024)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}body=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!body||typeof body!=='object')throw Error('履歴入力が不正です');
      }
      return json(res,200,await forgerLogosHistory(coreArgs,body));
    }
    if(req.method==='GET'&&u.pathname==='/api/data/explorer/sets'){
      const name=u.searchParams.get('name');
      if(name===null)return json(res,200,await listWagamamaSets(coreArgs));
      if(!documentArgs&&!treasureFolder)return json(res,403,{error:'SET_HOST_UNAVAILABLE'});
      const resolved=await resolveWagamamaSet(coreArgs,name);
      const source=await resolveTreasureSetSource(coreArgs,resolved.scope,resolved.source_ref);
      const {formats,defaults}=await wagamamaDefinitions(coreArgs,resolved.scope);
      return json(res,200,{...resolved,source,formats,defaults});
    }
    if(u.pathname==='/api/data/explorer/definitions'&&['GET','POST'].includes(req.method)){
      let body;if(req.method==='POST'){if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>128*1024)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}body=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!body||typeof body!=='object')throw Error('定義が不正です');}
      return json(res,200,await wagamamaDefinitions(coreArgs,u.searchParams.get('scope'),body));
    }
    if(req.method==='POST'&&u.pathname==='/api/data/explorer/viewdef'){
      const save=profileHandles.get(u.searchParams.get('id'));if(!save)return json(res,403,{error:'VIEWDEF_SCOPE_DENIED'});
      if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});
      const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>128*1024)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}
      return json(res,200,await save(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
    }
    if(quickFile){
      if(req.method==='GET'&&u.pathname==='/api/quick-dive')return json(res,200,{path:quickFile,type:quickMarkdown?'markdown':quickSQLite?'sqlite':'json'});
      if(quickMarkdown&&req.method==='GET'&&u.pathname==='/api/quick-dive/markdown'){
        const st=await stat(quickFile);if(!st.isFile()||st.size>20*1024*1024)throw Error('Markdownファイルを読み込めません（20MB上限）');
        const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await readFile(quickFile));return json(res,200,{raw});
      }
      // Only image bytes in the selected document folder; no general file read or write.
      if((quickMarkdown||quickForger)&&req.method==='GET'&&u.pathname==='/api/images/reference')return json(res,200,await loadImageReference(quickMarkdown?{image_roots:{},zenn_image_root:(await imageConfig(coreArgs,quickFile)).zenn_image_root}:{image_roots:{}},quickFile,u.searchParams.get('path')));
      if(quickSQLite&&req.method==='GET'){
        if(u.pathname==='/api/data/sqlite/resolve'&&u.searchParams.get('path')===quickFile){const item=await quickBrowser.resolveSQLite(quickFile);return json(res,200,{id:item.id,name:item.label,path:quickFile});}
        if(['/api/data/sqlite/tables','/api/data/sqlite/rows'].includes(u.pathname)){const db=await quickBrowser.sqlitePath(u.searchParams.get('source'));if(db!==quickFile)throw Error('選択したDBのみ探索できます');return json(res,200,await sqliteSnapshot(db,u.pathname.endsWith('/tables')?'tables':'rows',u.searchParams.get('table'),undefined,true));}
      }
      if(!quickSQLite&&!quickMarkdown&&req.method==='GET'&&u.pathname==='/api/data/json/resolve'&&u.searchParams.get('path')===quickFile){
        const result=await quickBrowser.resolve(quickFile),root=result.root;
        const def=root?.view_def_id!==undefined?(root.view_defs&&Object.hasOwn(root.view_defs,root.view_def_id)?root.view_defs[root.view_def_id]:null):root?.view_def;
        quickForger=def?.editor==='generic_editor';return json(res,200,result);
      }
      return json(res,403,{error:'QUICK_DIVE_READ_ONLY'});
    }
    if(treasureFolder&&req.method==='GET'&&u.pathname==='/api/treasure-context'){if(!(await stat(treasureFolder)).isDirectory())throw Error('フォルダーを指定してください');return json(res,200,{folder:treasureFolder});}
    if(req.method==='GET' && u.pathname==='/api/data/treasure/sources' && (documentArgs||treasureFolder))return json(res,200,await treasureSources(coreArgs,treasureTrace));
    if(req.method==='GET' && ['/api/data/treasure/rows','/api/data/treasure/tables'].includes(u.pathname) && (documentArgs||treasureFolder)){
      const sources=await treasureSources(coreArgs,treasureTrace),refParam=u.searchParams.get('source_ref');
      let source;
      if(refParam!==null){
        const ref=normalizeTreasureSourceRef(JSON.parse(refParam));
        const matches=sources.filter(s=>s.url===u.searchParams.get('url')&&sameTreasureSourceRef(s.registration_ref,ref));
        if(matches.length!==1)throw Error(matches.length?'同一名称のデータソースが複数登録されています。':'未登録のデータソースです');
        source=matches[0];
      }else source=sources.find(s=>s.id===u.searchParams.get('id')&&s.url===u.searchParams.get('url'));
      if(!source)throw Error('未登録のデータソースです');
      if(source.type==='sqlite_table'){
        if(!path.isAbsolute(source.url))throw Error('DBのフルパスを指定してください。');
        const browser=createJSONBrowser([{label:'宝箱登録済みDB',path:path.dirname(source.url)}]);const item=await browser.resolveSQLite(source.url),db=await browser.sqlitePath(item.id);
        const tables=u.pathname.endsWith('/tables');if(tables&&source.table)throw Error('指定済みテーブルのみ探索できます');
        const requested=u.searchParams.get('table');if(source.table&&requested&&source.table!==requested)throw Error('指定済みテーブルのみ探索できます');
        return json(res,200,await sqliteSnapshot(db,tables?'tables':'rows',source.table||requested,source.table?source.explorer_view_def_id:undefined));
      }
      if(u.pathname.endsWith('/tables')||source.type!=='qiita_articles')throw Error('未対応のデータソースです');
      try{return json(res,200,await qiitaArticles(source,{token:await qiitaReadToken(coreArgs),trace:treasureTrace}));}
      catch(error){treasureTrace('treasure.qiita.error',{kind:error?.name||'Error'});throw error;}
    }
    if(treasureFolder)return json(res,403,{error:'TREASURE_READ_ONLY'});
    if(req.method==='GET' && u.pathname==='/api/data/json/browse')return json(res,200,await jsonBrowser.browse(u.searchParams.get('id')));
    if(req.method==='GET' && u.pathname==='/api/data/json/path')return json(res,200,await jsonBrowser.selectedPath(u.searchParams.get('id')));
    if(req.method==='GET' && u.pathname==='/api/data/json/resolve')return json(res,200,await jsonBrowser.resolve(u.searchParams.get('path')));
    if(req.method==='GET' && u.pathname==='/api/data/json/read')return json(res,200,await jsonBrowser.read(u.searchParams.get('id')));
    if(req.method==='GET' && u.pathname==='/api/data/sqlite/resolve'){
      const value=u.searchParams.get('path');
      if(opts.datasourcedb&&path.resolve(value||'')===opts.datasourcedb)return json(res,200,{id:'launch_index_direct',name:path.basename(opts.datasourcedb),path:opts.datasourcedb});
      const item=await jsonBrowser.resolveSQLite(value);return json(res,200,{id:item.id,name:item.label,path:await jsonBrowser.sqlitePath(item.id)});
    }
    if(req.method==='GET' && ['/api/data/sqlite/tables','/api/data/sqlite/rows'].includes(u.pathname)){
      const id=u.searchParams.get('source'),db=id==='launch_index_direct'&&opts.datasourcedb?opts.datasourcedb:await jsonBrowser.sqlitePath(id);
      return json(res,200,await sqliteSnapshot(db,u.pathname.endsWith('/tables')?'tables':'rows',u.searchParams.get('table'),undefined,true));
    }
    if (req.method==='GET' && u.pathname.startsWith('/api/data/')) {
      if(!opts.datasourcedb)return json(res,400,{error:'データ探索は実験ホストで登録したDBのみ利用できます。'});
      if(u.pathname==='/api/data/sources')return json(res,200,[{id:'launch_index',name:'Launch Index',type:'sqlite',path:opts.datasourcedb}]);
      if(u.searchParams.get('source')!=='launch_index')return json(res,400,{error:'未登録のデータソース'});
      if(u.pathname==='/api/data/tables')return json(res,200,[{id:'files',label:'files'}]);
      if(u.pathname==='/api/data/rows'&&u.searchParams.get('table')==='files'){
        const {stdout}=await promisify(execFile)(process.env.FRB_DATA_PYTHON||'python',[path.join(coreArgs.studioRoot,'components/data_source/read_snapshot.py'),opts.datasourcedb],{encoding:'utf8',maxBuffer:40*1024*1024,timeout:15000,windowsHide:true});
        return json(res,200,JSON.parse(stdout));
      }
      return json(res,400,{error:'未登録のテーブルまたは操作'});
    }
    if(req.method==='POST' && u.pathname==='/api/files/path-picker' && documentArgs){
      if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'CONTENT_TYPE'});
      const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>16*1024)return json(res,413,{error:'TOO_LARGE'});chunks.push(chunk);}
      const request=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!['start','browse','choose'].includes(request?.action))throw Error('未登録の探索操作です。');
      return json(res,200,await pathBrowser[request.action](request));
    }
    if(req.method==='GET' && u.pathname==='/api/images/config' && documentArgs)return json(res,200,await imageConfig(coreArgs,documentArgs.documentFile));
    if(req.method==='GET' && u.pathname==='/api/images/reference' && documentArgs)return json(res,200,await loadImageReference(await imageConfig(coreArgs,documentArgs.documentFile),documentArgs.documentFile,u.searchParams.get('path')));
    if(req.method==='GET' && u.pathname==='/api/images/read' && documentArgs)return json(res,200,await loadImage(await imageConfig(coreArgs),Object.fromEntries(u.searchParams)));
    if (req.method==='GET' && u.pathname==='/api/options') return json(res,200,documentArgs?[{id:'document',caption:path.basename(opts.document)}]:await optionsCatalog(coreArgs));
    if (req.method==='GET' && u.pathname==='/api/compose') {
      if(documentArgs)return json(res,200,await composeDocument(documentArgs));
      const {id,caption,viewDef,edited,revision}=await composeOptions({...coreArgs,id:u.searchParams.get('id')});
      return json(res,200,{id,caption,viewDef,edited,revision});
    }
    if (req.method==='POST' && (u.pathname==='/api/save'||u.pathname==='/api/action'||u.pathname==='/api/images/store')) {
      if (!String(req.headers['content-type']||'').startsWith('application/json')) return json(res,415,{error:'CONTENT_TYPE'});
      const chunks=[];let total=0;
      for await (const chunk of req) {
        chunks.push(chunk);total+=chunk.length;
        if (total>(documentArgs?(u.pathname==='/api/images/store'?29:8)*1024*1024:256*1024)) return json(res,413,{error:'TOO_LARGE'});
      }
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(u.pathname==='/api/images/store'){if(!documentArgs)return json(res,403,{error:'DOCUMENT_REQUIRED'});return json(res,200,await storeImage(await imageConfig(coreArgs,documentArgs.documentFile),body));}
      if(u.pathname==='/api/action'){if(!documentArgs)return json(res,403,{error:'DOCUMENT_REQUIRED'});return json(res,200,await prepareDocumentAction(documentArgs,body));}
      if(documentArgs){const before=documentArgs.documentFile;const doc=await saveDocument(documentArgs,body);if(before!==documentArgs.documentFile)treasureTrace('document.import.saved',{path:documentArgs.documentFile});return json(res,200,doc);}
      const {id,caption,viewDef,edited,revision}=await saveOptions({...coreArgs,id:u.searchParams.get('id')},body);
      return json(res,200,{id,caption,viewDef,edited,revision});
    }
    json(res,404,{error:'NOT_FOUND'});
  }catch(err){sendError(res,err);}
});
server.listen(0,'127.0.0.1',()=>{
  process.stdout.write(JSON.stringify({port:server.address().port,token})+'\n');
});
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>process.exit(0)));
