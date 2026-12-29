(function(g){'use strict';
// ComboBox: single-choice input control wrapping FRBChoiceCombo
// (multiple:false). The popup style and candidate operation belong to
// choice_combo (the unified combo style); this component owns only the
// input-control contract: mount / getValue / spec / validation port /
// layout / gear / caption port.
//
// Candidates are CD + name pairs by default (tamasub, 2026-12-29):
//   options: [{cd:'draft', name:'ドラフト'}, ...]
// The name is shown in the candidate list and in the closed control;
// the CD is what is saved to JSON (the value is a string). Which keys
// play the CD / name roles is selectable by parameter:
//   valueField (default 'cd')   : key saved to JSON
//   labelField (default 'name') : key shown as the choice
// Legacy shapes keep working as fallbacks: plain strings (CD = name),
// {value,label}, {id,name}. Enum items already are cd/name pairs, so
// enumRef candidates need no conversion.
//   options : written inline in the fence / field definition
//   enumRef : a named choice set (studio.enum.XXXX, legacy ids kept)
// When both are present and the enum resolves, enumRef is the authority
// and options is a compatibility snapshot. The enum asset itself is
// supplied by the host through mount (enumDefinitions); this component
// never reads files (憲法20条) and never branches on where it is placed.
//
// Guidance: when spec.guidance (Markdown) has a value, a "?" help
// button appears at the right of the combo. Placement is ComboBox's
// responsibility; the button + popup behaviour belongs to the
// encapsulated HelpButton component (components/help_button), hover
// to open, mouse away from button and popup to close, no
// click-pinning by default (tamasub, 2026-12-29).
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
const valueError=value=>typeof value==='string'?null:'選択値（CD）を指定してください';
function validateValue(value,spec,enumDefinitions){
 const error=valueError(value);if(error)throw Error(error);
 if(value==='')return value; // unset is a value; required is item-definition side
 // Membership is judged only when the candidate set is known here:
 // inline options, or an enum the host supplied. When enumRef is set
 // but unresolved here (the registry validateValue path receives no
 // enumDefinitions), the inline options snapshot must not judge: the
 // defaults left in the spec after setting enumRef (選択肢1/2) would
 // reject the enum's own CDs (boolean_onoff 'false'). enumRef is the
 // authority; same rule as options_core. Deleting the default options
 // is not required.
 const {options,source}=resolveOptions(spec??{},enumDefinitions);
 if((source==='enumRef'||!spec?.enumRef)&&options.length&&!options.some(o=>o.value===value))
  throw Error('許可されていない選択値です: '+value);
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
 if(spec.guidance!==undefined&&typeof spec.guidance!=='string')
  throw Error('guidance はMarkdown文字列です');
 if(spec.enumRef!==undefined&&spec.enumRef!==''&&(typeof spec.enumRef!=='string'||!/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(spec.enumRef)))
  throw Error('enumRef は選択肢セットのIDです');
 if(!spec.enumRef&&!(Array.isArray(spec.options)&&spec.options.length))
  throw Error('combobox には options か enumRef が必要です');
 return spec;
}
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,enumDefinitions,onCaptionEdit,hideCaption=false}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-combo-box-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('span');label.className='frb-combo-box-label';
 const row=make('div');row.className='frb-combo-box-row';row.setAttribute('data-frb-flow-value-anchor','true');
 const input=make('input');input.type='text';input.readOnly=true;
 input.className='frb-combo-box-input';input.placeholder='選択してください';
 input.setAttribute('aria-haspopup','listbox');
 if(id)input.id=id;
 const helpHost=make('span');helpHost.className='frb-combo-box-help';
 row.append(input,helpHost);
 // hideCaption is for composition: a parent component (BooleanBox's
 // combobox presentation) already owns the one caption element, so
 // this inner control must not render a second one. It is a mount
 // option, never persisted in spec. Hiding by CSS from the parent
 // lost to this file's own label rule (equal specificity, later
 // stylesheet), which duplicated every boolean caption on the
 // option-settings screen (2026-12-29). The label element still
 // carries the caption text for the input's aria-label.
 if(hideCaption)host.append(row);else host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly),combo=null,help=null;
 const guidanceTitle=()=>(current.caption||itemDefinition?.caption||current.field||'ヘルプ')+'について';
 function syncHelp(){
  const guidance=typeof current.guidance==='string'?current.guidance:'';
  helpHost.hidden=!guidance.trim();
  if(!guidance.trim()){help?.update({guidance:'',title:guidanceTitle()});return;}
  if(!help){
   if(!g.FRBHelpButton){onError?.('help_button が読み込まれていません');return;}
   help=g.FRBHelpButton.mount(helpHost,{guidance,title:guidanceTitle()});
  }else help.update({guidance,title:guidanceTitle()});
 }
 let draft=typeof value==='string'?value:'';
 const resolved=()=>resolveOptions(current,enumDefinitions);
 // Closed control shows the name; the CD stays in the value / title.
 const labelOf=v=>resolved().options.find(o=>o.value===v)?.label??v;
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  input.value=draft?labelOf(draft):'';
  input.title=draft;
  input.disabled=isReadOnly;
  input.setAttribute('aria-label',label.textContent);
 }
 const commit=candidate=>{
  if(isReadOnly||dead)return;
  const next=typeof candidate==='string'?candidate:'';
  const error=valueError(next);
  if(error){onError?.(error);render();return;}
  if(rejected(next)){onError?.('入力できない値です');render();return;}
  draft=next;render();onChange?.(draft);
 };
 const open=()=>{
  if(isReadOnly||dead)return;
  if(!g.FRBChoiceCombo){onError?.('choice_combo が読み込まれていません');return;}
  const {options}=resolved();
  if(!options.length){onError?.('候補が解決できません: '+(current.enumRef||'options'));return;}
  combo??=g.FRBChoiceCombo.setupChoices({
   input,section:host,multiple:false,
   getChoices:()=>resolved().options,
   getSelectedValues:()=>[draft],
   onChoose:chosen=>{commit(chosen);input.focus({preventScroll:true});}
  });
  combo.showChoices();
 };
 input.addEventListener('click',e=>{e.stopPropagation();open();});
 input.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(combo?.isOpen())return; // choice_combo owns keys while open
  if(['Enter',' ','ArrowDown'].includes(e.key)){e.preventDefault();open();}
  else if(['Delete','Backspace'].includes(e.key)&&draft){e.preventDefault();commit('');}
 });
 const updateSpec=next=>{current=next;render();syncHelp();};
 const setReadOnly=v=>{isReadOnly=Boolean(v);if(isReadOnly)combo?.close();render();};
 const controlsHost=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='ComboBox — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controlsHost.append(gear);controlsHost.childElementCount&&host.append(controlsHost);
 render();syncHelp();
 // Caption direct-edit port, same contract as string_field/multi_select:
 // label element, spec caption ('' when unspecified), render restoring
 // the displayed caption. The host owns editing UI and persistence.
 if(!hideCaption)onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render});
 return {controls:controlsHost,updateSpec,setReadOnly,
  getValue:()=>draft,
  setValue:v=>{draft=typeof v==='string'?v:'';render();},
  checkValidity:()=>!valueError(draft)&&(typeof checkValue!=='function'||(checkValue.final??checkValue)(draft)?.outcome!=='REJECT'),
  focus:()=>input.focus(),commit:()=>{},
  destroy:()=>{dead=true;combo?.destroy();help?.destroy();dialog?.open&&dialog.close();}};
}
g.FRBComboBox={mount,normalizeOptions,resolveOptions,validateValue,validateConfig};
g.FRBFieldRegistry.register({
 type:'combobox',fence:'combo-box',label:'ComboBox',defaultField:'combo_value',
 defaults:{caption:'選択',options:[{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]},
 layout:{lineMode:'single_line',defaultSize:'M',resizable:{width:true,height:false}},
 emptyValue:'',valueKind:'string',
 configKeys:['options','validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'enumRef',label:'選択肢セット (enumRef)',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'valueField',label:'保存キー (CD)',type:'text',defaultValue:'cd',validation_type:'studio.string.single_line'},
  {key:'labelField',label:'表示キー (名称)',type:'text',defaultValue:'name',validation_type:'studio.string.single_line'},
  {key:'guidance',label:'ガイダンス (Markdown、値があると？ボタン表示)',type:'text',defaultValue:'',validation_type:'studio.string.multi_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 validateConfig,
 validateValue:(value,spec)=>validateValue(value,spec),
 mount
});
})(globalThis);
