(function(g){'use strict';
// Registered field strategies are code assets; definitions contain only data.
// No strategy selection branches: type and component name both resolve by
// registry key. Component identification (2026-12-30): a field component
// in a document is a comment-marker block '<!--textbox\n{JSON spec}\n-->'
// (the name right after <!--, no space). A real comment is '<!-- text -->'
// with a space and is never a component. The old ```textbox fence form is
// no longer read (past JSON is ignored by policy); it stays ordinary code.
const byType=new Map(),byName=new Map();
const fail=message=>{throw Error(message);};
const requireThat=(condition,message)=>condition||fail(message);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const parts=s=>typeof s==='string'&&/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(s)&&!s.split('.').some(k=>['__proto__','constructor','prototype'].includes(k));
const reserved=['view_def','view_def_id','view_defs','body','document_layout','item_definitions'];
const overlaps=(a,b)=>a===b||a.startsWith(b+'.')||b.startsWith(a+'.');
const get=type=>byType.get(type);
const requireType=type=>get(type)||fail('未登録のコンポーネント: '+type);
const fence=name=>byName.get(name); // legacy lookup name; the key is the component name
const byComponentName=name=>byName.get(name);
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
/* text_after was abolished 2026-12-29; prose is an independent
 * object, never a component attribute. */
const commonConfigKeys=['caption','size','break_after'];
function register(def){
 // The registration key was called 'fence' when identification was a
 // code fence; 'name' is the current word, 'fence' still accepted so
 // existing component registrations keep working unchanged.
 const name=def.name??def.fence;
 requireThat(parts(def.type.replaceAll('-','_'))&&/^[a-z][a-z0-9-]*$/.test(name),'コンポーネント識別子が不正です');
 requireThat(!byType.has(def.type)&&!byName.has(name),'コンポーネント識別子が重複しています');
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
 const strategy=Object.freeze({valuePolicy:'literal',emptyValue:'',validateValue:derivedValidateValue,properties,applyProperties,validateConfig,...def,name,fence:name,configKeys:Object.freeze([...commonConfigKeys,...schema.map(p=>p.key),...(def.configKeys||[])])});
 requireThat(typeof strategy.mount==='function','mount が必要です');
 byType.set(strategy.type,strategy);byName.set(name,strategy);return strategy;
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
 requireThat(spec.constraint_overrides===undefined||object(spec.constraint_overrides),'constraint_overrides はオブジェクトです');
 requireType(spec.type).validateConfig(spec);return spec;
}
const COMPONENT_OPEN=/^<!--([a-z][a-z0-9-]*)(?=[ \t\n]|-->|$)/;
const FLOW_NAME='frb-markdown-flow'; // prose object; owned by the Markdown editor, not a field
function parse(raw){
 const open=COMPONENT_OPEN.exec(raw);
 requireThat(open,'コンポーネントの識別記号を確認してください（<!--部品名 形式）');
 const close=raw.indexOf('-->',open[0].length);
 requireThat(close>=0&&!raw.slice(close+3).trim(),'コンポーネントの終了記号 --> を確認してください');
 const strategy=byName.get(open[1])||fail('未登録のコンポーネント: '+open[1]);
 const spec=JSON.parse(raw.slice(open[0].length,close).trim());
 requireThat(spec?.type===strategy.type,'type は '+strategy.type+' を指定してください');
 binding(spec);return validateConfig(spec);
}
function source(spec){
 // A literal --> inside the JSON (e.g. in a caption) would close the
 // block early; \u003e is the same character to JSON.parse, so the
 // spec round-trips exactly and the source stays one block.
 return '<!--'+requireType(spec.type).name+'\n'+JSON.stringify(spec,null,2).replaceAll('-->','--\\u003e')+'\n-->';
}
// Lines already claimed by another block (real comment, layout, note,
// html, table) are not scanned: a component-looking line inside one of
// those is its content, not a top-level field. The layout frames
// (box / fieldset; row/column abolished 2026-12-31) may hold field
// components: a component whose innermost layout is one of those
// frames is scanned, so binding declarations and save checks see it;
// the Markdown editor mounts it inside the frame preview instead of
// at the top level. Only the frame tag lines (and the fieldset legend
// line) are claimed; children recurse, so a box inside a box works
// the same. Diagram still claims its whole range: its body is
// Mermaid source, never components. Keep this rule identical to
// markdown_editor.js.
const FRAME_KINDS=['box','fieldset'];
function claimedLines(structure){
 const claimed=new Set();
 for(const map of [structure?.comments,structure?.html,structure?.notes,structure?.tables])
  if(map)for(const i of map.keys())claimed.add(i);
 const claimLayout=block=>{
  if(!block||typeof block.start!=='number'||typeof block.end!=='number')return;
  if(!FRAME_KINDS.includes(block.kind)){for(let i=block.start;i<=block.end;i++)claimed.add(i);return;}
  claimed.add(block.start);claimed.add(block.end);
  if(typeof block.legend?.line==='number')claimed.add(block.legend.line);
  for(const child of block.children||[])claimLayout(child);
 };
 for(const block of new Set(structure?.layouts?.values()||[]))claimLayout(block);
 return claimed;
}
function scan(body,structure){
 const text=typeof body==='string'?body:'',lines=text.split('\n');
 // A full document structure knows the claimed ranges; a fences-only
 // argument (legacy callers) is upgraded when the editor is loaded.
 const full=structure?.comments?structure:(g.FRBMarkdownDocumentStructure?g.FRBMarkdownDocumentStructure(lines,{properties:g.FRBDocumentProperties?.parse(text)}):structure);
 const claimed=claimedLines(full),out=[];
 let fenceOpen=null;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  // Ordinary code fences claim their content: a component marker inside
  // a code block is example text, never a field.
  const fenceMark=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if(fenceOpen){
   if(fenceMark&&fenceMark[1][0]===fenceOpen.char&&fenceMark[1].length>=fenceOpen.length&&!fenceMark[2].trim())fenceOpen=null;
   continue;
  }
  if(claimed.has(i))continue;
  if(fenceMark&&!(fenceMark[1][0]==='`'&&fenceMark[2].includes('`'))){fenceOpen={char:fenceMark[1][0],length:fenceMark[1].length};continue;}
  // A real comment ('<!-- ' with a space) claims its range too, so a
  // component marker quoted inside a comment is not picked up even
  // when no document structure is available.
  const isComment=line.startsWith('<!-- '),open=isComment?null:COMPONENT_OPEN.exec(line);
  if(!isComment&&!open)continue;
  let end=i;while(end<lines.length&&!lines[end].includes('-->'))end++;
  if(end>=lines.length)break; // unterminated: ordinary text, not a component
  if(!isComment&&open[1]!==FLOW_NAME){
   const block={start:i,end,closed:true,type:'component',name:open[1]},raw=lines.slice(i,end+1).join('\n');
   // Unregistered names and broken JSON are loud error entries, never
   // silently ordinary text: '<!--name' is a component claim.
   try{out.push({block,raw,spec:parse(raw)});}catch(e){out.push({block,raw,error:e.message});}
  }
  i=end;
 }
 return out;
}
// Path-binding catalog: string, Boolean, number and string-array leaves.
// Each registered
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
  else if(Array.isArray(v)&&v.every(x=>typeof x==='string')){values[p]=v;kinds[p]='stringArray';}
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
  if(!draft.size)delete draft.size; if(!draft.break_after)delete draft.break_after; delete draft.text_after;
  const next=strategy.applyProperties(draft,v,changed);
  checkBinding[mode](next);validateConfig(next);
  JSON.stringify(next)!==JSON.stringify(spec)&&apply(next);
 }catch(e){onError?.(e.message);}};
 return g.FRBPropertyGrid.dialog(strategy.label+' — プロパティ'+(readOnly?'（参照のみ）':''),fields,readOnly?noOp:publish,{canAdd:false,readOnly});
}
const mount=(host,options)=>requireType(options.spec.type).mount(host,options);
g.FRBFieldRegistry={register,get,requireType,fence,byComponentName,list,validateConfig,binding,parse,source,scan,catalog,assertTarget,overlaps,declarations,settings,mount,requireThat,validateItemValue};
})(globalThis);
