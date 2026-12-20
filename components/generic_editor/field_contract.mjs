import '../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js';
// Shared declaration contract for Option Composer and Generic Editor.
// Object paths only; no array indexes, evaluation, or prototype traversal.
export function pathParts(field) {
  const s=String(field??'');
  if (!/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(s) ||
      s.split('.').some(p=>['__proto__','prototype','constructor'].includes(p))) {
    throw new Error(`対応していないViewDef Field: ${s}`);
  }
  return s.split('.');
}
export function fieldsFromViewDef(viewDef) {
  if (!Array.isArray(viewDef?.views) || viewDef.views.length!==1) throw new Error('ViewDefは単一Viewで指定してください');
  const forms=(viewDef.views[0].sections??[]).filter(s=>s.type==='form');
  if (!forms.length) throw new Error('FormのViewDefが必要です');
  return forms.flatMap(s=>{
    const base=s.dataPath;
    if (typeof base!=='string' || (base!=='$' && !base.startsWith('$.'))) throw new Error(`対応していないForm dataPath: ${base}`);
    const prefix=base==='$'?'':pathParts(base.slice(2)).join('.')+'.';
    return (s.fields??[]).filter(f=>f?.edit?.visible!==false).map(f=>({...f,field:prefix+pathParts(f.field).join('.')}));
  });
}
// Conditions always reference root-relative paths. Existing single-condition
// declarations (field/equals, in, aliases) remain compatible.
export function matchesVisibility(condition, read) {
  if (condition==null) return true;
  if (typeof condition!=='object' || Array.isArray(condition)) return false;
  if (Object.hasOwn(condition,'all')) {
    return Array.isArray(condition.all) && condition.all.length>0 && condition.all.every(c=>matchesVisibility(c,read));
  }
  const source=condition.property??condition.field??condition.sourceField??condition.source_field;
  if (typeof source!=='string' || !source.trim()) return false;
  let key;
  try { key=pathParts(source.startsWith('$.')?source.slice(2):source).join('.'); } catch { return false; }
  const actual=read(key);
  const empty=actual==null||(typeof actual==='string'&&!actual.trim())||(Array.isArray(actual)&&actual.length===0);
  if(condition.condition==='empty')return empty;
  if(condition.condition==='not_empty')return !empty;
  if (actual===undefined) return false;
  // The named vocabulary is shared by visibility, caption_rules and action_rules.
  // Keep the old field/equals and in/values declaration shapes below.
  if(condition.condition!==undefined){
    const value=condition.value;
    if(['in','not_in'].includes(condition.condition)){
      if(!Array.isArray(value)||!value.length||!value.every(isConditionScalar))return false;
      const matched=value.some(v=>String(v)===String(actual??''));
      return condition.condition==='in'?matched:!matched;
    }
    if(['equals','not_equals'].includes(condition.condition)){
      if(!isConditionScalar(value))return false;
      const matched=String(actual??'')===String(value);
      return condition.condition==='equals'?matched:!matched;
    }
    return false;
  }
  if (Array.isArray(condition.in)) return condition.in.map(String).includes(String(actual??''));
  if (Array.isArray(condition.values)) return condition.values.map(String).includes(String(actual??''));
  if (condition.equals!=null) return String(actual??'')===String(condition.equals);
  if (condition.value!=null) return String(actual??'')===String(condition.value);
  return false;
}


function isConditionScalar(value){return typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value));}
function validRule(rule,resultKey){
  if(!rule||typeof rule.property!=='string'||typeof rule[resultKey]!=='string'||(resultKey==='action_id'&&!rule[resultKey].trim()))return false;
  try{pathParts(rule.property.startsWith('$.')?rule.property.slice(2):rule.property);}catch{return false;}
  if(['empty','not_empty'].includes(rule.condition))return true;
  if(['equals','not_equals'].includes(rule.condition))return isConditionScalar(rule.value);
  if(['in','not_in'].includes(rule.condition))return Array.isArray(rule.value)&&rule.value.length>0&&rule.value.every(isConditionScalar);
  return false;
}
function matchingRule(rules,read,resultKey){return Array.isArray(rules)?rules.find(r=>validRule(r,resultKey)&&matchesVisibility(r,read)):undefined;}
// The definition is immutable; first matching rule wins, otherwise use the declared default.
// Read only own root-relative record properties, including hidden grid columns.
export function resolveRowAction(action,row){
  const read=key=>key.split('.').reduce((v,k)=>v!=null&&Object.hasOwn(v,k)?v[k]:undefined,row);
  const rule=matchingRule(action.action_rules,read,'action_id');
  return rule?{...action,action_id:rule.action_id}:action;
}

// Legacy readonly help fields remain presentation-only; editable textarea is Markdown.
export function isInformationField(field) {
  return field.type==='textarea' && field.readonly===true && field.edit?.readonly===true && typeof field.defaultValue==='string';
}
export function isMarkdownField(field) {
  return ['textarea','markdown-editor'].includes(field.type) && !isInformationField(field);
}

// Document UI locks are reversible editing state, not authorization.
export function fieldReadonly(field) { return field.readOnly===true || field.readonly===true || field.edit?.readonly===true; }
export function isLockable(field) { return field.lockable===true && field.edit?.readonly!==true && !isInformationField(field); }
export function documentActions(def) {
  const actions=def.actions??[];
  if(!Array.isArray(actions)) throw Error('actions は配列で指定してください');
  const ids=new Set();
  return actions.map(a=>{
    if(!a || typeof a.id!=='string'||!a.id||ids.has(a.id)||typeof a.caption!=='string') throw Error('Action定義が不正です');
    ids.add(a.id);
    for(const k of ['enabled','show_progress','show_completion']) if(a[k]!==undefined&&typeof a[k]!=='boolean')throw Error(k+' は真偽値です');
    if(a.caption_rules!==undefined){
      if(!Array.isArray(a.caption_rules))throw Error('caption_rules は配列です');
      for(const r of a.caption_rules)if(!validRule(r,'caption'))throw Error('caption_rules の定義が不正です');
    }
    if(a.script!==undefined && typeof a.script!=='string')throw Error('script は文字列です');
    return {...a,enabled:a.enabled!==false&&!!a.script?.trim(),show_progress:a.show_progress!==false,show_completion:a.show_completion!==false};
  });
}

export function actionCaption(action,read){
 return matchingRule(action.caption_rules,read,'caption')?.caption??action.caption;
}

// A document owns a flat registry; each Object selects its own definition.
// IDs are opaque local keys, never executable names or filesystem paths.
export function resolveReferencedViewDef(data,viewDefs) {
  const id=data?.view_def_id;
  if(typeof id!=='string'||!id.trim()||['__proto__','prototype','constructor'].includes(id))throw Error('view_def_id が不正です');
  const table=viewDefs&&typeof viewDefs==='object'&&!Array.isArray(viewDefs)?viewDefs:null;
  const result=globalThis.FRBCommonNamedAssetResolver.resolveFlat(id,table,{accept:v=>v!==undefined});
  if(result.status!=='RESOLVED')throw Error('未登録のViewDef ID: '+id);
  const def=result.definition;
  if(def?.editor!=='generic_editor')throw Error('Generic Editor用ViewDefではありません: '+id);
  return def;
}
// Array fields only project and select objects. Existing inline contracts stay valid.
// With an ID registry, an item can supply its own definition instead.
export function objectArrayDefinition(field,viewDefs) {
  const def=field.item_view_def;
  let itemFields;
  if(def!==undefined){
    if(def?.editor!=='generic_editor')throw Error(field.field+': item_view_def が不正です');
    itemFields=fieldsFromViewDef(def);
    if(!itemFields.length)throw Error(field.field+': 子Fieldが必要です');
  }else if(viewDefs===undefined)throw Error(field.field+': item_view_def が必要です');
  if((def!==undefined||field.new_item!==undefined)&&(!field.new_item||typeof field.new_item!=='object'||Array.isArray(field.new_item)))throw Error(field.field+': new_item が必要です');
  if(!Array.isArray(field.columns)||!field.columns.length)throw Error(field.field+': columns が必要です');
  for(const c of field.columns){pathParts(c?.field);if(c.caption!==undefined&&typeof c.caption!=='string')throw Error('column caption が不正です');}
  return {viewDef:def,fields:itemFields,columns:field.columns,newItem:field.new_item};
}
export function resolveObjectArrayItem(spec,data,viewDefs){
  if(viewDefs!==undefined&&Object.hasOwn(data,'view_def_id')){
    const viewDef=resolveReferencedViewDef(data,viewDefs);
    const fields=fieldsFromViewDef(viewDef);
    if(!fields.length)throw Error('子Fieldが必要です');
    return {viewDef,fields,referenced:true};
  }
  if(!spec.viewDef)throw Error('Objectに view_def_id が必要です');
  return {viewDef:spec.viewDef,fields:spec.fields,referenced:false};
}
