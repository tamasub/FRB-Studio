(function(g){'use strict';
// Registered field strategies are code assets; definitions contain only data.
// No strategy selection branches: type and fence both resolve by registry key.
const byType=new Map(),byFence=new Map();
const fail=message=>{throw Error(message);};
const requireThat=(condition,message)=>condition||fail(message);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const parts=s=>typeof s==='string'&&/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(s)&&!s.split('.').some(k=>['__proto__','constructor','prototype'].includes(k));
const reserved=['view_def','view_def_id','view_defs','body','document_layout','item_definitions'];
const overlaps=(a,b)=>a===b||a.startsWith(b+'.')||b.startsWith(a+'.');
const get=type=>byType.get(type);
const requireType=type=>get(type)||fail('未登録のコンポーネント: '+type);
const fence=name=>byFence.get(name);
const list=()=>Array.from(byType.values());
const identity=v=>v;
const noOp=()=>{};
// Single-item checks belong to the Logos routine (single_item_check.js),
// which delegates to the Studio common routine. No check content lives here.
// The Registry asset is supplied by the host (globalThis.FRBValidationTypeRegistry
// for these legacy call sites; mount-time checkValue ports receive it explicitly).
const assertItemValue=(validationType,value,overrides)=>g.FRBLogosSingleItemCheck.assertValue({
 itemDefinition:{field_path:'value',validation_type:validationType,constraint_overrides:overrides??{}},
 registry:g.FRBValidationTypeRegistry??null,value});
// Resolve the item definition referenced by the property definition values
// (プロパティ定義値の item_definition) and judge through the same routine.
// Document-local definitions live in the document JSON item_definitions;
// common-side ids (common./studio. namespace) need host-supplied common
// definitions, which do not exist yet: unknown ids fail loudly at save time
// instead of silently passing unchecked.
function validateItemValue(spec,value,documentItemDefinitions,defaultValidationType,defaultConstraintOverrides){
 const {resolved,definition}=g.FRBLogosSingleItemCheck.itemDefinitionFor({spec,documentItemDefinitions,defaultValidationType,defaultConstraintOverrides});
 if(!definition)fail('項目定義が解決できません: '+resolved.id+' ('+resolved.status+')');
 if(!definition.validation_type)return value;
 return g.FRBLogosSingleItemCheck.assertValue({itemDefinition:definition,registry:g.FRBValidationTypeRegistry??null,value});
}
/* Width size and break-after are layout operations (drag, Enter/Delete on
 * the Component Layout Manager handle), not property-grid rows: showing
 * them here only confused which place owns the operation. Saved size /
 * break_after values stay in the spec untouched -- commonConfigKeys below
 * still carries them as persistence keys, and settings() never strips a
 * key it did not present. */
const commonProperties=spec=>[{key:'caption',label:'ラベル',value:spec.caption??''}];
/* text_after is layout relation text typed behind the component
 * cursor; like size/break_after it persists but has no property row. */
const commonConfigKeys=['caption','size','break_after','text_after'];
function register(def){
 requireThat(parts(def.type.replaceAll('-','_'))&&/^[a-z][a-z0-9-]*$/.test(def.fence),'コンポーネント識別子が不正です');
 requireThat(!byType.has(def.type)&&!byFence.has(def.fence),'コンポーネント識別子が重複しています');
 // One declaration per ordinary property: grid row, allowed patch key, validation
 // and application are derived from it. Complex legacy properties supply a strategy.
 const schema=def.propertyDefinitions||[];
 const properties=spec=>schema.map(p=>({key:p.key,label:p.label,type:p.type,value:spec[p.key]??p.defaultValue}));
 const applyProperties=(spec,values,changed)=>({...spec,...Object.fromEntries(schema.filter(p=>changed(p.key)).map(p=>[p.key,values[p.key]]))});
 const validateConfig=spec=>schema.filter(p=>Object.hasOwn(spec,p.key)).forEach(p=>p.validate?p.validate(spec[p.key]):p.validation_type&&assertItemValue(p.validation_type,spec[p.key]));
 // Legacy validateValue call sites keep working through the same routine.
// Strategies without a declared Validation Type fall back to the plain
// string asset, matching the previous string-only default check.
 const derivedValidateValue=v=>assertItemValue(def.defaultValidationType??'studio.string.multi_line',v,def.defaultConstraintOverrides);
 const strategy=Object.freeze({valuePolicy:'literal',emptyValue:'',validateValue:derivedValidateValue,properties,applyProperties,validateConfig,...def,configKeys:Object.freeze([...commonConfigKeys,...schema.map(p=>p.key),...(def.configKeys||[])])});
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
 requireThat(spec.validation_type===undefined||(typeof spec.validation_type==='string'&&spec.validation_type.length>0),'validation_type は項目定義資産のIDです');
 requireThat(spec.item_definition===undefined||spec.item_definition===''||(typeof spec.item_definition==='string'&&parts(spec.item_definition)),'item_definition は項目定義のIDです');
 requireThat(spec.control===undefined||(typeof spec.control==='string'&&spec.control.length>0),'control は見せ方の名前です');
 requireThat(spec.size===undefined||spec.size===''||['XS','S','M','L','FULL'].includes(spec.size),'size は XS/S/M/L/FULL のいずれかです');
 requireThat(spec.break_after===undefined||typeof spec.break_after==='boolean','break_after は真偽値です');
 requireThat(spec.text_after===undefined||typeof spec.text_after==='string','text_after は文字列です');
 requireThat(spec.constraint_overrides===undefined||object(spec.constraint_overrides),'constraint_overrides はオブジェクトです');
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
// Path-binding catalog: string, Boolean and number leaves. Each registered
// strategy declares its valueKind; a path may only be bound by a component
// of the same kind, so a TextBox can never write into a Boolean leaf and
// a NumberBox can never write into a string leaf.
function catalog(data,owned){
 const values=Object.create(null),kinds=Object.create(null),objects=[],blocked=[...reserved,...owned];
 const walk=(v,p)=>{
  if(!parts(p)||blocked.some(b=>b===p||p.startsWith(b+'.')))return;
  if(object(v)){objects.push(p);for(const [k,x] of Object.entries(v)){if(parts(k)&&!k.includes('.'))walk(x,p+'.'+k);}}
  else if(typeof v==='string'){values[p]=v;kinds[p]='string';}
  else if(typeof v==='boolean'){values[p]=v;kinds[p]='boolean';}
  else if(typeof v==='number'&&Number.isFinite(v)){values[p]=v;kinds[p]='number';}
  else blocked.push(p);
 };
 for(const [k,v] of Object.entries(data))if(parts(k)&&!k.includes('.'))walk(v,k);
 return {values,kinds,objects,blocked};
}
function assertTarget(meta,path,kind){
 requireThat(parts(path)&&meta&&!meta.blocked.some(p=>overlaps(path,p))&&!meta.objects.includes(path)&&!Object.keys(meta.values).some(p=>p!==path&&overlaps(path,p)),'データソースとして接続できません: '+path);
 requireThat(!kind||!Object.hasOwn(meta.values,path)||meta.kinds?.[path]===kind,'値の種類が違うデータソースには接続できません: '+path);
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
function settings(spec,{scope,form=false,path,readOnly=false,apply,onError,itemDefinitions}={}){
 const strategy=requireType(spec.type),mode=scope??scopeFromLegacy.get(form);
 const fields=[...bindingFields[mode](spec,path),...commonProperties(spec),...strategy.properties(spec).map(f=>f.key==='item_definition'&&Array.isArray(itemDefinitions)?{...f,editor:'combo',allowCustom:true,choices:['',...itemDefinitions]}:f)];
 const original=Object.fromEntries(fields.map(f=>[f.key,f.value]));
 const publish=v=>{try{
  const changed=key=>!Object.is(v[key],original[key]);
  const draft=applyBinding[mode]({...spec,...Object.fromEntries(commonConfigKeys.filter(changed).map(k=>[k,v[k]]))},v);
  if(!draft.size)delete draft.size; if(!draft.break_after)delete draft.break_after; if(!draft.text_after)delete draft.text_after;
  const next=strategy.applyProperties(draft,v,changed);
  checkBinding[mode](next);validateConfig(next);
  JSON.stringify(next)!==JSON.stringify(spec)&&apply(next);
 }catch(e){onError?.(e.message);}};
 return g.FRBPropertyGrid.dialog(strategy.label+' — プロパティ'+(readOnly?'（参照のみ）':''),fields,readOnly?noOp:publish,{canAdd:false,readOnly});
}
const mount=(host,options)=>requireType(options.spec.type).mount(host,options);
g.FRBFieldRegistry={register,get,requireType,fence,list,validateConfig,binding,parse,source,scan,catalog,assertTarget,overlaps,declarations,settings,mount,requireThat,validateItemValue};
})(globalThis);
