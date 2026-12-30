(function(g){'use strict';
// NumberBox: numeric input as a registered editor_contract component.
// The stored value is a JSON number, matching the existing ViewDef
// type:'number' contract (options_core requires a finite number; the
// Registry coercion policy forbids implicit string<->number conversion).
// Constraints (integer/decimal, minimum/maximum) belong to the item
// definition (項目定義資産) and its Validation Type asset, e.g.
// studio.integer.non_negative for age, studio.number.standard by default.
// The check content is never known here: parsed candidates go through the
// injected checkValue port (Logos single-item check routine, 憲法21条).
//
// Typing states: the input holds text while editing, the value exposed to
// the host is number|null. '', '-', '-.', '.' are incomplete (no value
// yet); '1.' already has value 1. Incomplete text is allowed to enter so
// the first character is never trapped; final judgement (checkValidity /
// save) rejects a missing value. Characters other than digits, a leading
// '-', and one '.' never enter. A parsed candidate the port REJECTs (over
// maximum, decimal into an integer definition, negative into a
// non-negative definition, ...) also never enters. A candidate that is
// only below the minimum is INCOMPLETE at input time (appending digits
// can still reach the minimum) and REJECT at final judgement.
// Full-width digits / minus / period from IME or paste are normalised to
// half-width; IME composition itself is never blocked mid-conversion.
//
// Display format (カンマ編集など) is a format definition asset referenced
// by the item definition (format:'studio.format.integer'). The host hands
// over the resolved asset table (formatDefinitions); this component never
// looks anything up itself (憲法20条). While editing the input holds the
// raw digits; on display/commit it shows the formatted text. The stored
// value stays a JSON number either way. A format suffix and the unit span
// would double up, so when the format definition carries a suffix the unit
// span is hidden (unit/suffix 一本化は表示形式資産側へ寄せる).
const incompleteText=text=>['','-','-.','.'].includes(text);
const numberText=/^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
const parseText=text=>{const raw=String(text??'').replace(/,/g,'');return numberText.test(raw)?Number(raw):null;};
const normalizeText=text=>String(text??'').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).replace(/[－−]/g,'-').replace(/．/g,'.').replace(/，/g,',');
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,formatDefinitions,onCaptionEdit}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-string-field','frb-number-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('label'),row=make('div'),input=make('input'),unit=make('span');
 row.className='frb-string-field-row';row.setAttribute('data-frb-flow-value-anchor','true');unit.className='frb-number-unit';
 input.type='text';input.inputMode='decimal';input.autocomplete='off';input.spellcheck=false;
 label.htmlFor=input.id=id??'';
 row.append(input,unit);host.append(label,row);
 let current=spec,dialog=null,dead=false,composing=false;
 const initial=()=>{
  if(typeof value==='number'&&Number.isFinite(value))return value;
  const fallback=itemDefinition?.default_value??current.default_value;
  return typeof fallback==='number'&&Number.isFinite(fallback)?fallback:null;
 };
 let draftText=initial()===null?'':String(initial());
 const formatDefinition=()=>{
  const formatId=current.format||itemDefinition?.format;
  if(!formatId||!formatDefinitions||!g.FRBValueFormatter)return null;
  const resolved=g.FRBValueFormatter.resolveInLayers(
   [formatDefinitions.document,formatDefinitions.app,formatDefinitions.common??formatDefinitions],
   {explicit:formatId});
  return resolved.definition?.kind==='number'?resolved.definition:null;
 };
 const displayText=()=>{
  const parsed=parseText(draftText),def=formatDefinition();
  return parsed!==null&&def?g.FRBValueFormatter.format(parsed,def):draftText;
 };
 const showDisplay=()=>{input.value=displayText();};
 const showRaw=()=>{input.value=draftText;};
 showDisplay();
 const candidateAllowed=text=>{
  text=String(text).replace(/,/g,'');
  if(incompleteText(text))return true;
  const parsed=parseText(text);
  if(parsed===null||!Number.isFinite(parsed))return false;
  return typeof checkValue!=='function'||checkValue(parsed)?.outcome!=='REJECT';
 };
 const notify=()=>{draftText=input.value.replace(/,/g,'');onChange?.(parseText(draftText));};
 const updateSpec=next=>{
  current=next;
  label.textContent=next.caption||itemDefinition?.caption||next.field;
  input.setAttribute('aria-label',label.textContent);
  input.placeholder=next.placeholder??itemDefinition?.placeholder??'';
  const def=formatDefinition();
  unit.textContent=def?.suffix?'':(next.unit||itemDefinition?.unit||'');
  unit.hidden=!unit.textContent;
  if(d.activeElement!==input)showDisplay();
 };
 const setReadOnly=v=>{input.readOnly=Boolean(v);};
 input.addEventListener('compositionstart',()=>{composing=true;});
 input.addEventListener('compositionend',()=>{
  composing=false;
  const normalized=normalizeText(input.value);
  if(candidateAllowed(normalized)){input.value=normalized;notify();}
  else{input.value=draftText;onError?.('入力できない値です');}
 });
 input.addEventListener('beforeinput',e=>{
  if(composing||e.isComposing)return;
  if(typeof e.inputType==='string'&&e.inputType.startsWith('delete'))return;
  const raw=e.data??e.dataTransfer?.getData?.('text/plain')??null;
  if(raw===null)return;
  const data=normalizeText(raw);
  const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
  const base=input.value.replace(/,/g,'');const candidate=base.slice(0,start)+data+base.slice(end);
  if(!candidateAllowed(candidate)){e.preventDefault();onError?.('入力できない値です');return;}
  if(data!==raw){
   // Full-width input: insert the normalised text ourselves.
   e.preventDefault();input.value=candidate;
   const caret=start+data.length;input.setSelectionRange?.(caret,caret);notify();
  }
 });
 input.addEventListener('input',e=>{if(!composing&&!e.isComposing)notify();});
 // Single-line Enter confirms only (2026-12-29, same rule as the
 // TextBox): no layout break, no boundary crossing. Blur is the
 // confirm; the blur handler below commits the formatted display.
 // IME conversion Enter and modified Enter are not confirms.
 input.addEventListener('keydown',e=>{e.stopPropagation();
  if(e.key==='Enter'&&!composing&&!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();input.blur();}});
 input.addEventListener('focus',()=>{showRaw();});
 input.addEventListener('blur',()=>{
  const parsed=parseText(input.value);
  if(parsed!==null)draftText=String(parsed);
  showDisplay();
 });
 const controls=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='NumberBox — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);
 updateSpec(spec);setReadOnly(readOnly);
 // Caption direct-edit port, same contract as string_field/multi_select:
 // hand the host the label element, the spec caption ('' when
 // unspecified, so editing starts empty instead of from the fallback
 // display), and a render restoring the displayed caption. The host
 // owns the editing UI and persistence; no port (the Form host) means
 // property-screen editing only.
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render:()=>updateSpec(current)});
 return {input,controls,updateSpec,setReadOnly,
  getValue:()=>parseText(draftText),
  setValue:v=>{draftText=(typeof v==='number'&&Number.isFinite(v))?String(v):'';if(d.activeElement===input)showRaw();else showDisplay();},
  checkValidity:()=>{
   const parsed=parseText(draftText);
   if(parsed===null)return false;
   return typeof checkValue!=='function'||(checkValue.final??checkValue)(parsed)?.outcome!=='REJECT';
  },
  focus:()=>input.focus(),
  commit:()=>{const parsed=parseText(draftText);if(parsed!==null)draftText=String(parsed);if(d.activeElement!==input)showDisplay();},
  destroy:()=>{dead=true;dialog?.open&&dialog.close();}};
}
g.FRBNumberBox={mount,parseText,incompleteText,normalizeText};
g.FRBFieldRegistry.register({
 type:'number',fence:'number-box',label:'NumberBox',defaultField:'number_value',
 defaults:{caption:'数値'},
 layout:{lineMode:'single_line',defaultSize:'S',resizable:{width:true,height:false}},
 defaultValidationType:'studio.number.standard',
 // Existing type:'number' values are always finite numbers (empty cannot
 // be persisted), so the default definition requires a value. An item
 // definition may still override required/nullable explicitly.
 defaultConstraintOverrides:{required:true,nullable:false},
 emptyValue:0,valueKind:'number',
 configKeys:['validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'placeholder',label:'プレースホルダー',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'unit',label:'表示単位',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'format',label:'表示形式',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 mount
});
})(globalThis);
