(function(g){'use strict';
// Logos single-item check routine (憲法21条: 単項目チェックは共通ルーチンのみ).
// This is the ONLY Logos-side entrance for single-item checks. It delegates to
// the Studio common routine (FieldContractResolver + DefinitionValueValidator).
// When Logos is separated from Studio, replace only the delegation inside this
// file; components and hosts keep the same checkValue(value) port.
//
// The component never knows the check content. The host passes the item
// definition (項目定義資産, Validation Type included) and the Registry asset
// through the interface; nothing here reads external files (憲法20条).
// Resolution happens once when the item definition is received; KEYPRESS-time
// checks only call validate, synchronously. No "rejected afterwards".
function unresolved(reason){return{outcome:'UNRESOLVED',reason_code:reason,violations:[{code:reason,constraint:''}]};}
// Item definition resolution (項目定義資産の解決口). Ideal flow: look in the
// common assets first; if absent and not worth commonising, define it inside
// the document JSON. The namespace in the id says which side to look at:
// 'common.'/'studio.' = common assets, a plain name = this document.
// Common-side storage does not exist yet, so common ids resolve only when the
// host supplies commonItemDefinitions; otherwise UNRESOLVED, never a guess.
const commonNamespaces=['common','studio'];
function resolveItemDefinition({itemDefinitionId,documentItemDefinitions,commonItemDefinitions}={}){
 const id=typeof itemDefinitionId==='string'?itemDefinitionId.trim():'';
 if(!id)return{status:'NONE',id,definition:null};
 const ns=id.includes('.')?id.split('.')[0]:'';
 const common=commonNamespaces.includes(ns);
 const table=common?commonItemDefinitions:documentItemDefinitions;
 const definition=table&&typeof table==='object'?table[id]:undefined;
 if(definition&&typeof definition==='object'&&!Array.isArray(definition))
  return{status:'RESOLVED',id,namespace:common?ns:'document',definition};
 return{status:common?'UNRESOLVED_COMMON':'NOT_FOUND',id,namespace:common?ns:'document',definition:null};
}
// Merge a resolved item definition with the property definition values
// (プロパティ定義値). The definition is the authority; values may only narrow.
function itemDefinitionFor({spec,documentItemDefinitions,commonItemDefinitions,defaultValidationType,defaultConstraintOverrides,fieldPath}={}){
 const resolved=resolveItemDefinition({itemDefinitionId:spec?.item_definition,documentItemDefinitions,commonItemDefinitions});
 if(resolved.status==='NONE')
  return{resolved,definition:{field_path:fieldPath??spec?.field??'value',validation_type:spec?.validation_type??defaultValidationType,constraint_overrides:{...(defaultConstraintOverrides??{}),...(spec?.constraint_overrides??{})}}};
 if(resolved.status!=='RESOLVED')return{resolved,definition:null};
 const d=resolved.definition;
 // Display names and the initial value belong to the item definition;
 // they travel with it so the component never looks anything up itself.
 return{resolved,definition:{field_path:fieldPath??spec?.field??'value',validation_type:d.validation_type,
  caption:d.caption,true_label:d.true_label,false_label:d.false_label,default_value:d.default_value,unit:d.unit,placeholder:d.placeholder,format:d.format,
  constraint_overrides:{...(defaultConstraintOverrides??{}),...(d.constraint_overrides??{}),...(spec?.constraint_overrides??{})}}};
}
function create({itemDefinition,registry,resolver,validator}={}){
 const definition=itemDefinition&&typeof itemDefinition==='object'?itemDefinition:{};
 const fieldDefinition={
  field_path:String(definition.field_path??definition.field??'value'),
  validation_type:definition.validation_type,
  constraint_overrides:definition.constraint_overrides??{}
 };
 const Resolver=resolver??g.FieldContractResolver;
 const Validator=validator??g.DefinitionValueValidator;
 let contract=null,delegateError=null;
 if(!registry||typeof registry!=='object')delegateError='REGISTRY_NOT_SUPPLIED';
 else if(typeof Resolver!=='function'||typeof Validator!=='function')delegateError='STUDIO_VALIDATOR_NOT_AVAILABLE';
 else{
  try{contract=new Resolver(registry).resolve(fieldDefinition);}
  catch{delegateError='FIELD_CONTRACT_RESOLVE_FAILED';}
 }
 const checkFinalValue=value=>{
  // Safe side: without a delegate we never claim ACCEPT.
  if(delegateError||!contract)return unresolved(delegateError||'FIELD_CONTRACT_UNRESOLVED');
  try{return new Validator().validate(contract,{state:'VALUE',value});}
  catch{return unresolved('STUDIO_VALIDATOR_FAILED');}
 };
 // KEYPRESS-time form: a value that is only too short / still empty is
 // INCOMPLETE, not REJECT. Otherwise minimum_length would make the first
 // character untypeable. Final judgement (checkValidity / save) uses
 // checkFinalValue, where 3文字未満 is REJECT. Maximum length and pattern
 // (e.g. leading digit) are REJECT at input time: the character never enters.
 // Likewise a number below its minimum is INCOMPLETE while typing
 // (appending digits can still reach it); over-maximum is REJECT.
 const incompleteCodes=new Set(['MINIMUM_LENGTH_VIOLATION','REQUIRED_MISSING','MINIMUM_BOUNDARY_VIOLATION']);
 const checkValue=value=>{
  const result=checkFinalValue(value);
  if(result.outcome==='REJECT'&&(result.violations||[]).length&&(result.violations||[]).every(v=>incompleteCodes.has(v.code)))
   return{...result,outcome:'INCOMPLETE'};
  return result;
 };
 checkValue.final=checkFinalValue;
 return Object.freeze({checkValue,checkFinalValue,contract,fieldDefinition});
}
// Throwing form for existing validateValue call sites (save / initial check).
// Only REJECT throws. UNRESOLVED means "cannot judge" (Registry not supplied,
// delegate unavailable), not "failed": it must not surface as a red error or
// block editing. The save-time gate runs on the host side where the Registry
// asset is read from disk (document_core), so an unchecked value is still
// judged there before it is persisted.
function assertValue({itemDefinition,registry,value}={}){
 const result=create({itemDefinition,registry}).checkFinalValue(value);
 if(result.outcome==='REJECT'){
  const codes=(result.violations||[]).map(v=>v.code).filter(Boolean).join(', ');
  throw Error('単項目チェックに合格しません: '+(codes||result.reason_code||result.outcome));
 }
 return value;
}
g.FRBLogosSingleItemCheck=Object.freeze({create,assertValue,resolveItemDefinition,itemDefinitionFor});
})(globalThis);
