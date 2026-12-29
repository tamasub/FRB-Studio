(function(g){'use strict';
// MultiSelect: multiple-choice input control wrapping FRBChoiceCombo.
// The popup style and candidate operation belong to choice_combo (the
// unified combo style); this component owns only the input-control
// contract: mount / getValue / spec / validation port / layout / gear.
// Candidates are CD + name pairs by default (tamasub, 2026-12-29,
// aligned with combobox): options: [{cd:'qiita', name:'Qiita'}, ...]
// The name is shown in the candidate list and in the closed control;
// the CDs are what is saved to JSON (the value is a string array).
// Which keys play the CD / name roles is selectable by parameter:
//   valueField (default 'cd')   : key saved to JSON
//   labelField (default 'name') : key shown as the choice
// Legacy shapes keep working as fallbacks: plain strings (CD = name),
// {value,label}, {id,name}. Enum items already are cd/name pairs, so
// enumRef candidates need no conversion. The normalization lives here,
// inside multi_select; choice_combo keeps its {label,value,detail}
// item shape untouched (Smart Search depends on it directly).
// Candidates come from the spec, in two ways that may coexist:
//   options : written inline in the fence / field definition
//   enumRef : a named choice set (studio.enum.XXXX, legacy ids kept)
// When both are present and the enum resolves, enumRef is the authority
// and options is a compatibility snapshot. The enum asset itself is
// supplied by the host through mount (enumDefinitions); this component
// never reads files (憲法20条) and never branches on where it is placed.
// The value is an array of strings (valueKind 'stringArray').
const valueFieldOf=spec=>spec?.valueField||'cd';
const labelFieldOf=spec=>spec?.labelField||'name';
const normalizeOptions=(options,spec)=>(Array.isArray(options)?options:[]).map(o=>{
 if(typeof o==='string')return{label:o,value:o};
 if(o&&typeof o==='object'){
  const value=String(o[valueFieldOf(spec)]??o.value??o.cd??o.id??'');
  const label=String(o[labelFieldOf(spec)]??o.label??o.name??value);
  // Detail (right column of the candidate row): description if present,
  // otherwise the CD itself when it differs from the shown name, so the
  // saved code stays visible while choosing.
  const detail=o.detail??(o.description?String(o.description):(value!==label?value:undefined));
  return{label,value,detail};
 }
 return{label:String(o??''),value:String(o??'')};
}).filter(o=>o.value!=='');
// Resolve enumRef against the host-supplied enum asset table.
// Accepts the asset id (studio.enum.lifecycle_status), its legacy id
// (studio.lifecycle_status), and a bare suffix match on legacy_id.
function enumItems(enumRef,enumDefinitions,spec){
 const enums=enumDefinitions?.enums;
 if(!enumRef||!enums||typeof enums!=='object')return null;
 const hit=enums[enumRef]||Object.values(enums).find(e=>e&&(e.id===enumRef||e.legacy_id===enumRef));
 if(!hit||!Array.isArray(hit.items))return null;
 return normalizeOptions(hit.items.filter(i=>!i.deprecated),spec);
}
// enumRef wins when it resolves; otherwise the inline options snapshot.
function resolveOptions(spec,enumDefinitions){
 const fromEnum=enumItems(spec?.enumRef,enumDefinitions,spec);
 if(fromEnum)return{options:fromEnum,source:'enumRef'};
 return{options:normalizeOptions(spec?.options,spec),source:'options'};
}
const valueError=value=>{
 if(!Array.isArray(value)||!value.every(v=>typeof v==='string'))return'文字列配列を指定してください';
 if(new Set(value).size!==value.length)return'選択値が重複しています';
 return null;
};
function validateValue(value,spec,enumDefinitions){
 const error=valueError(value);if(error)throw Error(error);
 // Membership is judged only when the candidate set is known here:
 // inline options, or an enum the host supplied. When enumRef is set
 // but unresolved here (the registry validateValue path receives no
 // enumDefinitions), the inline options snapshot must not judge: the
 // defaults left in the spec after setting enumRef would reject the
 // enum's own CDs. enumRef is the authority; same rule as options_core
 // and combobox. Deleting the default options is not required.
 const {options,source}=resolveOptions(spec??{},enumDefinitions);
 if((source==='enumRef'||!spec?.enumRef)&&options.length){
  const allowed=new Set(options.map(o=>o.value));
  const unknown=value.filter(v=>!allowed.has(v));
  if(unknown.length)throw Error('許可されていない選択値です: '+unknown.join(', '));
 }
 return value;
}
const keyName=/^[A-Za-z_][\w]*$/;
function validateConfig(spec){
 for(const key of ['valueField','labelField'])
  if(spec[key]!==undefined&&spec[key]!==''&&(typeof spec[key]!=='string'||!keyName.test(spec[key])))
   throw Error(key+' は候補オブジェクトのキー名です');
 if(spec.options!==undefined){
  if(!Array.isArray(spec.options))throw Error('options は配列です');
  const vf=valueFieldOf(spec),seen=new Set();
  for(const o of spec.options){
   const ok=typeof o==='string'||(o&&typeof o==='object'&&!Array.isArray(o)&&(o[vf]!==undefined||o.value!==undefined||o.cd!==undefined||o.id!==undefined));
   if(!ok)throw Error('options の各項目は文字列か '+vf+'（CD）を持つオブジェクトです');
   const cd=typeof o==='string'?o:String(o[vf]??o.value??o.cd??o.id??'');
   if(seen.has(cd))throw Error('options のCDが重複しています: '+cd);
   seen.add(cd);
  }
 }
 if(spec.enumRef!==undefined&&spec.enumRef!==''&&(typeof spec.enumRef!=='string'||!/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(spec.enumRef)))
  throw Error('enumRef は選択肢セットのIDです');
 if(!spec.enumRef&&!(Array.isArray(spec.options)&&spec.options.length))
  throw Error('multi_select には options か enumRef が必要です');
 return spec;
}
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,enumDefinitions,onCaptionEdit}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-multi-select-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('span');label.className='frb-multi-select-label';
 const row=make('div');row.className='frb-multi-select-row';row.setAttribute('data-frb-flow-value-anchor','true');
 const input=make('input');input.type='text';input.readOnly=true;
 input.className='frb-multi-select-input';input.placeholder='選択してください';
 input.setAttribute('aria-haspopup','listbox');
 if(id)input.id=id;
 row.append(input);host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly),combo=null;
 let draft=Array.isArray(value)?[...value]:[];
 const resolved=()=>resolveOptions(current,enumDefinitions);
 const labelOf=v=>resolved().options.find(o=>o.value===v)?.label??v;
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  input.value=draft.map(labelOf).join(', ');
  input.title=input.value;
  input.disabled=isReadOnly;
  input.setAttribute('aria-label',label.textContent);
 }
 const commit=candidate=>{
  if(isReadOnly||dead)return;
  // Keep the candidate order, not the click order: the saved value is
  // the same set however it was picked.
  const order=resolved().options.map(o=>o.value);
  const next=[...candidate].sort((a,b)=>order.indexOf(a)-order.indexOf(b));
  const error=valueError(next);
  if(error){onError?.(error);render();return;}
  if(rejected(next)){onError?.('入力できない値です');render();return;}
  draft=next;render();onChange?.([...draft]);
 };
 const open=()=>{
  if(isReadOnly||dead)return;
  if(!g.FRBChoiceCombo){onError?.('choice_combo が読み込まれていません');return;}
  const {options}=resolved();
  if(!options.length){onError?.('候補が解決できません: '+(current.enumRef||'options'));return;}
  combo??=g.FRBChoiceCombo.setupChoices({
   input,section:host,multiple:true,
   getChoices:()=>resolved().options,
   getSelectedValues:()=>[...draft],
   onChoose:values=>{commit(values);input.focus({preventScroll:true});}
  });
  combo.showChoices();
 };
 input.addEventListener('click',e=>{e.stopPropagation();open();});
 input.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(combo?.isOpen())return; // choice_combo owns keys while open
  if(['Enter',' ','ArrowDown'].includes(e.key)){e.preventDefault();open();}
 });
 const updateSpec=next=>{current=next;render();};
 const setReadOnly=v=>{isReadOnly=Boolean(v);if(isReadOnly)combo?.close();render();};
 const controlsHost=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='MultiSelect — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controlsHost.append(gear);controlsHost.childElementCount&&host.append(controlsHost);
 render();
 // Caption direct-edit port, same contract as string_field: hand the
 // host the label element, the spec caption ('' when unspecified), and
 // a render restoring the displayed caption. The host owns editing UI
 // and persistence; no port means property-screen editing only.
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render});
 return {controls:controlsHost,updateSpec,setReadOnly,
  getValue:()=>[...draft],
  setValue:v=>{draft=Array.isArray(v)?[...v]:[];render();},
  checkValidity:()=>!valueError(draft)&&(typeof checkValue!=='function'||(checkValue.final??checkValue)(draft)?.outcome!=='REJECT'),
  focus:()=>input.focus(),commit:()=>{},
  destroy:()=>{dead=true;combo?.destroy();dialog?.open&&dialog.close();}};
}
g.FRBMultiSelect={mount,normalizeOptions,resolveOptions,validateValue,validateConfig};
g.FRBFieldRegistry.register({
 type:'multi_select',fence:'multi-select',label:'MultiSelect',defaultField:'multi_select_value',
 defaults:{caption:'複数選択',options:[{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]},
 layout:{lineMode:'single_line',defaultSize:'M',resizable:{width:true,height:false}},
 emptyValue:[],valueKind:'stringArray',
 configKeys:['options','enumRef','validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'enumRef',label:'選択肢セット (enumRef)',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'valueField',label:'保存キー (CD)',type:'text',defaultValue:'cd',validation_type:'studio.string.single_line'},
  {key:'labelField',label:'表示キー (名称)',type:'text',defaultValue:'name',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 validateConfig,
 validateValue:(value,spec)=>validateValue(value,spec),
 mount
});
})(globalThis);
