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
  const source=condition.field??condition.sourceField??condition.source_field;
  if (typeof source!=='string' || !source.trim()) return false;
  let key;
  try { key=pathParts(source.startsWith('$.')?source.slice(2):source).join('.'); } catch { return false; }
  const actual=read(key);
  const empty=actual==null||(typeof actual==='string'&&!actual.trim())||(Array.isArray(actual)&&actual.length===0);
  if(condition.condition==='empty')return empty;
  if(condition.condition==='not_empty')return !empty;
  if (actual===undefined) return false;
  if (Array.isArray(condition.in)) return condition.in.map(String).includes(String(actual??''));
  if (Array.isArray(condition.values)) return condition.values.map(String).includes(String(actual??''));
  if (condition.equals!=null) return String(actual??'')===String(condition.equals);
  if (condition.value!=null) return String(actual??'')===String(condition.value);
  return false;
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
      for(const r of a.caption_rules){if(!r||typeof r.property!=='string'||!r.property.trim()||!['empty','not_empty'].includes(r.condition)||typeof r.caption!=='string')throw Error('caption_rules の定義が不正です');pathParts(r.property);}
    }
    if(a.script!==undefined && typeof a.script!=='string')throw Error('script は文字列です');
    return {...a,enabled:a.enabled!==false&&!!a.script?.trim(),show_progress:a.show_progress!==false,show_completion:a.show_completion!==false};
  });
}

export function actionCaption(action,read){
 return action.caption_rules?.find(r=>matchesVisibility({...r,field:r.property},read))?.caption??action.caption;
}

// A document owns a flat registry; each Object selects its own definition.
// IDs are opaque local keys, never executable names or filesystem paths.
export function resolveReferencedViewDef(data,viewDefs) {
  const id=data?.view_def_id;
  if(typeof id!=='string'||!id.trim()||['__proto__','prototype','constructor'].includes(id))throw Error('view_def_id が不正です');
  if(!viewDefs||typeof viewDefs!=='object'||Array.isArray(viewDefs)||!Object.hasOwn(viewDefs,id))throw Error('未登録のViewDef ID: '+id);
  const def=viewDefs[id];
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
