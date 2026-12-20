(function(g){'use strict';
// Registered field strategies are code assets; definitions contain only data.
// No strategy selection branches: type and fence both resolve by registry key.
const byType=new Map(),byFence=new Map();
const fail=message=>{throw Error(message);};
const requireThat=(condition,message)=>condition||fail(message);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const parts=s=>typeof s==='string'&&/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(s)&&!s.split('.').some(k=>['__proto__','constructor','prototype'].includes(k));
const reserved=['view_def','view_def_id','view_defs','body','document_layout'];
const overlaps=(a,b)=>a===b||a.startsWith(b+'.')||b.startsWith(a+'.');
const get=type=>byType.get(type);
const requireType=type=>get(type)||fail('未登録のコンポーネント: '+type);
const fence=name=>byFence.get(name);
const list=()=>Array.from(byType.values());
const identity=v=>v;
const noOp=()=>{};
const validateString=v=>requireThat(typeof v==='string','文字列を指定してください');
const validateSingleLineString=v=>requireThat(typeof v==='string'&&!/[\r\n]/.test(v),'単一行の文字列を指定してください');
const commonProperties=spec=>[{key:'caption',label:'ラベル',value:spec.caption??''}];
const commonConfigKeys=['caption'];
function register(def){
 requireThat(parts(def.type.replaceAll('-','_'))&&/^[a-z][a-z0-9-]*$/.test(def.fence),'コンポーネント識別子が不正です');
 requireThat(!byType.has(def.type)&&!byFence.has(def.fence),'コンポーネント識別子が重複しています');
 // One declaration per ordinary property: grid row, allowed patch key, validation
 // and application are derived from it. Complex legacy properties supply a strategy.
 const schema=def.propertyDefinitions||[];
 const properties=spec=>schema.map(p=>({key:p.key,label:p.label,type:p.type,value:spec[p.key]??p.defaultValue}));
 const applyProperties=(spec,values,changed)=>({...spec,...Object.fromEntries(schema.filter(p=>changed(p.key)).map(p=>[p.key,values[p.key]]))});
 const validateConfig=spec=>schema.filter(p=>Object.hasOwn(spec,p.key)).forEach(p=>p.validate(spec[p.key]));
 const strategy=Object.freeze({valuePolicy:'literal',emptyValue:'',validateValue:validateString,properties,applyProperties,validateConfig,...def,configKeys:Object.freeze([...commonConfigKeys,...schema.map(p=>p.key),...(def.configKeys||[])])});
 requireThat(typeof strategy.mount==='function','mount が必要です');
 byType.set(strategy.type,strategy);byFence.set(strategy.fence,strategy);return strategy;
}
function binding(spec){
 requireThat(object(spec)&&parts(spec.field)&&(spec.dataPath==='$'||(typeof spec.dataPath==='string'&&spec.dataPath.startsWith('$.')&&parts(spec.dataPath.slice(2)))),'データソースのパスを確認してください');
 const path=(spec.dataPath==='$'?'':spec.dataPath.slice(2)+'.')+spec.field;
 requireThat(!reserved.some(k=>overlaps(k,path)),'予約項目には接続できません: '+path);
 return path;
}
function validateConfig(spec){
 requireThat(object(spec),'コンポーネント定義が不正です');
 requireThat(spec.caption===undefined||typeof spec.caption==='string','caption は文字列です');
 requireType(spec.type).validateConfig(spec);return spec;
}
function parse(raw){
 const lines=raw.split('\n'),open=/^(`{3,})([a-z][a-z0-9-]*)[ \t]*$/.exec(lines[0]);
 requireThat(open&&/^`{3,}[ \t]*$/.test(lines.at(-1))&&lines.at(-1).trim().length>=open[1].length,'コンポーネントのフェンスを確認してください');
 const strategy=fence(open[2])||fail('未登録のコンポーネント: '+open[2]);
 const spec=JSON.parse(lines.slice(1,-1).join('\n'));
 requireThat(spec?.type===strategy.type,'type は '+strategy.type+' を指定してください');
 binding(spec);return validateConfig(spec);
}
function source(spec){return '```'+requireType(spec.type).fence+'\n'+JSON.stringify(spec,null,2)+'\n```';}
function scan(body,structure){
 const text=typeof body==='string'?body:'',lines=text.split('\n'),fences=structure?.fences||g.FRBMarkdownDocumentStructure(lines,{properties:g.FRBDocumentProperties?.parse(text)}).fences;
 return [...fences].filter(([i,f])=>i===f.block.start&&f.block.closed&&!f.block.owner&&!f.block.sourceIndent&&fence(/^`{3,}([a-z][a-z0-9-]*)[ \t]*$/.exec(lines[i])?.[1]))
 .map(([i,f])=>{const block=f.block,raw=lines.slice(i,block.end+1).join('\n');try{return {block,raw,spec:parse(raw)};}catch(e){return {block,raw,error:e.message};}});
}
// Existing path-binding catalog: the first proven contract covers string leaves.
// Other value kinds require their own approved catalog contract before registration.
function catalog(data,owned){
 const values=Object.create(null),objects=[],blocked=[...reserved,...owned];
 const walk=(v,p)=>{
  if(!parts(p)||blocked.some(b=>b===p||p.startsWith(b+'.')))return;
  if(object(v)){objects.push(p);for(const [k,x] of Object.entries(v)){if(parts(k)&&!k.includes('.'))walk(x,p+'.'+k);}}
  else if(typeof v==='string')values[p]=v;else blocked.push(p);
 };
 for(const [k,v] of Object.entries(data))if(parts(k)&&!k.includes('.'))walk(v,k);
 return {values,objects,blocked};
}
function assertTarget(meta,path){
 requireThat(parts(path)&&meta&&!meta.blocked.some(p=>overlaps(path,p))&&!meta.objects.includes(path)&&!Object.keys(meta.values).some(p=>p!==path&&overlaps(path,p)),'文字列のデータソースとして接続できません: '+path);
 return path;
}
// Reject conflicting storage contracts for one path before any write.
function declarations(body){
 const map=new Map();
 for(const {spec} of scan(body).filter(c=>c.spec)){
  const key=binding(spec),strategy=requireType(spec.type),previous=map.get(key);
  requireThat(!previous||previous.type===strategy.type,'同一パスに異なるコンポーネント型が指定されています: '+key);
  map.set(key,{spec,type:strategy.type,strategy});
 }
 return map;
}
const bindingFields={
 form:(spec,path)=>[{key:'binding',label:'データソース',value:'$.'+path,readOnly:true}],
 markdown:spec=>[{key:'dataPath',label:'データソース (dataPath)',value:spec.dataPath,required:true},{key:'field',label:'項目 (field)',value:spec.field,required:true}]
};
const applyBinding={form:identity,markdown:(next,v)=>({...next,dataPath:v.dataPath,field:v.field})};
const scopeFromLegacy=new Map([[true,'form'],[false,'markdown']]);
const checkBinding={form:noOp,markdown:binding};
function settings(spec,{scope,form=false,path,readOnly=false,apply,onError}={}){
 const strategy=requireType(spec.type),mode=scope??scopeFromLegacy.get(form);
 const fields=[...bindingFields[mode](spec,path),...commonProperties(spec),...strategy.properties(spec)];
 const original=Object.fromEntries(fields.map(f=>[f.key,f.value]));
 const publish=v=>{try{
  const changed=key=>!Object.is(v[key],original[key]);
  const draft=applyBinding[mode]({...spec,...Object.fromEntries(commonConfigKeys.filter(changed).map(k=>[k,v[k]]))},v);
  const next=strategy.applyProperties(draft,v,changed);
  checkBinding[mode](next);validateConfig(next);
  JSON.stringify(next)!==JSON.stringify(spec)&&apply(next);
 }catch(e){onError?.(e.message);}};
 return g.FRBPropertyGrid.dialog(strategy.label+' — プロパティ'+(readOnly?'（参照のみ）':''),fields,readOnly?noOp:publish,{canAdd:false,readOnly});
}
const mount=(host,options)=>requireType(options.spec.type).mount(host,options);
g.FRBFieldRegistry={register,get,requireType,fence,list,validateConfig,binding,parse,source,scan,catalog,assertTarget,overlaps,declarations,settings,mount,validateString,validateSingleLineString,requireThat};
})(globalThis);
