// Named reusable intent, stored separately from source data and ViewDef.
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile,rename,unlink} from 'node:fs/promises';
const hash=value=>createHash('sha256').update(value).digest('hex');
const read=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
const str=(x,max)=>typeof x==='string'&&x.length<=max&&x.length>0;
function normalize(kind,d){
 if(!d||!str(d.name,120)||!d.name.trim())throw Error('定義名称が不正です');
 const name=d.name.trim();
 if(kind==='search'){if(!str(d.query,8192)||!d.query.trim())throw Error('検索条件が不正です');return {name,query:d.query};}
 if(kind!=='aggregate'||!Array.isArray(d.dimensions)||d.dimensions.length>64||d.dimensions.some(x=>!str(x,512))||new Set(d.dimensions).size!==d.dimensions.length||!Array.isArray(d.metrics)||!d.metrics.length||d.metrics.length>65)throw Error('集計定義が不正です');
 const seen=new Set(),outputs=new Set();const metrics=d.metrics.map(m=>{if(!m||!['count','sum'].includes(m.operator)||!str(m.as,512)||outputs.has(m.as)||m.operator==='sum'&&!str(m.field,512))throw Error('集計対象が不正です');const key=m.operator==='count'?null:m.field;if(seen.has(key))throw Error('集計対象が重複しています');seen.add(key);outputs.add(m.as);return {operator:m.operator,...(key===null?{}:{field:key}),as:m.as};});
 if(!d.formats||typeof d.formats!=='object'||Array.isArray(d.formats)||Object.keys(d.formats).length>129)throw Error('表示形式が不正です');
 const columns=new Set([...d.dimensions,...outputs]);const formats=Object.fromEntries(Object.entries(d.formats).map(([k,v])=>{if(!columns.has(k)||!str(v,120))throw Error('表示形式が不正です');return [k,v];}));
 if(d.show_total!==undefined&&typeof d.show_total!=='boolean')throw Error('合計行の指定が不正です');
 return {name,dimensions:d.dimensions,metrics,formats,...(d.show_total?{show_total:true}:{})};
}
export async function wagamamaDefinitions({userRoot,systemRoot},scope,body){
 if(!str(scope,16384))throw Error('定義の対象が不正です');
 const root=path.join(path.dirname(userRoot),'UserData','WagamamaListSet',hash(scope));
 if(body!==undefined){const {kind,definition,action='save',name}=body||{};if(!['search','aggregate'].includes(kind))throw Error('定義種別が不正です');
  if(action==='delete'){if(!str(name,120)||!name.trim())throw Error('定義名称が不正です');await unlink(path.join(root,kind,hash(name.trim())+'.json')).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  else if(action==='save'){const value=normalize(kind,definition),dir=path.join(root,kind);await mkdir(dir,{recursive:true});const file=path.join(dir,hash(value.name)+'.json'),temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';try{await writeFile(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});await rename(temp,file);}finally{await unlink(temp).catch(()=>{});}}else throw Error('定義操作が不正です');}
 async function list(kind){const dir=path.join(root,kind);let names;try{names=await readdir(dir);}catch(e){if(e.code==='ENOENT')return [];throw e;}const items=await Promise.all(names.filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(n=>read(path.join(dir,n))));return items.map(d=>normalize(kind,d)).sort((a,b)=>a.name.localeCompare(b.name,'ja'));}
 const [search,aggregate]=await Promise.all([list('search'),list('aggregate')]);let formats,defaults;
 try{[formats,defaults]=await Promise.all([read(path.join(systemRoot,'format_def.json')),read(path.join(systemRoot,'view_def_defaults.json'))]);}catch(e){if(e.code!=='ENOENT')throw e;}
 return {search,aggregate,formats,defaults};
}
