// Transport adapter only. The existing Logos CommandHistory owns validation,
// history/favorite semantics and atomic writes. Document commands are never run.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const queues=new Map();
const bridge=[
 'import json,sys',
 'from container.logos.engine.command_history import CommandHistory',
 'store=CommandHistory(sys.argv[1])',
 'data=json.load(sys.stdin)',
 'action=data.get("action") if isinstance(data,dict) else None',
 'result=store.read() if data is None else store.add(data["kind"],data["command"]) if action=="add" else store.delete(data["command"]) if action=="delete" else None',
 'if result is None: raise ValueError("Logos履歴の入力が不正です")',
 'print(json.dumps(result,ensure_ascii=False))'
].join('\n');
export async function forgerLogosHistory({userRoot,studioRoot=fileURLToPath(new URL('../..',import.meta.url))},body){
 const file=path.join(userRoot,'forger_logos_history.json');
 const job=(queues.get(file)||Promise.resolve()).catch(()=>{}).then(()=>new Promise((resolve,reject)=>{
  const child=spawn(process.env.FRB_DATA_PYTHON||'python',['-c',bridge,file],{cwd:studioRoot,windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'}});
  const stdout=[],stderr=[];let bytes=0;const timer=setTimeout(()=>{child.kill();reject(Error('Logos履歴の取得がタイムアウトしました'));},10000);
  child.on('error',e=>{clearTimeout(timer);reject(e);});child.stdin.on('error',()=>{});
  child.stdout.on('data',c=>{bytes+=c.length;if(bytes>2*1024*1024){child.kill();reject(Error('Logos履歴が大きすぎます'));}else stdout.push(c);});child.stderr.on('data',c=>{if(stderr.length<12)stderr.push(c);});
  child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Logos履歴の処理に失敗しました: '+Buffer.concat(stderr).toString('utf8').trim().split('\n').at(-1)));try{resolve(JSON.parse(Buffer.concat(stdout).toString('utf8')));}catch(e){reject(e);}});
  child.stdin.end(JSON.stringify(body??null));
 }));queues.set(file,job);try{return await job;}finally{if(queues.get(file)===job)queues.delete(file);}
}
