(function(g){'use strict';
// DateBox: date input as a registered editor_contract component.
// The stored value is a 'YYYY-MM-DD' string ('' when unset), matching
// the existing ViewDef type:'date' contract and the document
// properties created_at/updated_at shape. The calendar popup is the
// native <input type="date"> picker (WebView2); this component owns
// only the input-control contract: mount / getValue / spec /
// validation port / layout / gear / caption port, so the same date
// field behaves the same in Form and Markdown (憲法19条).
// Constraints (required, min/max judgement beyond the native range)
// belong to the item definition and its Validation Type; candidates
// go through the injected checkValue port (憲法21条) and the check
// content is never known here.
const dateText=/^\d{4}-\d{2}-\d{2}$/;
function isDateValue(value){
 if(typeof value!=='string'||!dateText.test(value))return false;
 const [y,m,d]=value.split('-').map(Number);
 const date=new Date(Date.UTC(y,m-1,d));
 return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
}
const valueError=value=>(value===''||isDateValue(value))?null:'日付は YYYY-MM-DD で指定してください';
function validateValue(value,spec){
 const error=valueError(value);if(error)throw Error(error);
 if(value&&spec?.min&&value<spec.min)throw Error('最小日付より前です: '+spec.min);
 if(value&&spec?.max&&value>spec.max)throw Error('最大日付より後です: '+spec.max);
 return value;
}
function validateConfig(spec){
 for(const key of ['min','max']){
  if(spec[key]!==undefined&&spec[key]!==''&&!isDateValue(spec[key]))
   throw Error(key+' は YYYY-MM-DD の日付です');
 }
 if(spec.min&&spec.max&&spec.min>spec.max)throw Error('min は max 以前の日付です');
 return spec;
}
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,onCaptionEdit}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-string-field','frb-date-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('label'),row=make('div'),input=make('input');
 row.className='frb-string-field-row';row.setAttribute('data-frb-flow-value-anchor','true');
 input.type='date';input.autocomplete='off';
 label.htmlFor=input.id=id??'';
 row.append(input);host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly);
 let draft=isDateValue(value)?value:'';
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  input.setAttribute('aria-label',label.textContent);
  if(current.min)input.min=current.min;else input.removeAttribute?.('min');
  if(current.max)input.max=current.max;else input.removeAttribute?.('max');
  input.disabled=isReadOnly;
  if(d.activeElement!==input)input.value=draft;
 }
 const commit=candidate=>{
  if(isReadOnly||dead)return;
  const error=valueError(candidate);
  if(error){onError?.(error);input.value=draft;return;}
  if(rejected(candidate)){onError?.('入力できない値です');input.value=draft;return;}
  draft=candidate;render();onChange?.(draft);
 };
 input.addEventListener('change',()=>commit(input.value));
 // Single-line Enter confirms only (2026-12-29, same rule as the
 // TextBox): no layout break, no boundary crossing.
 input.addEventListener('keydown',e=>{e.stopPropagation();
  if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();commit(input.value);input.blur();}});
 const updateSpec=next=>{current=next;render();};
 const setReadOnly=v=>{isReadOnly=Boolean(v);render();};
 const controls=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='DateBox — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);
 render();
 // Caption direct-edit port, same contract as string_field/multi_select:
 // hand the host the label element, the spec caption ('' when
 // unspecified, so editing starts empty), and a render restoring the
 // displayed caption. The host owns editing UI and persistence.
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render});
 return {input,controls,updateSpec,setReadOnly,
  getValue:()=>draft,
  setValue:v=>{draft=isDateValue(v)?v:'';input.value=draft;render();},
  checkValidity:()=>!valueError(draft)&&(typeof checkValue!=='function'||(checkValue.final??checkValue)(draft)?.outcome!=='REJECT'),
  focus:()=>input.focus(),
  commit:()=>commit(input.value),
  destroy:()=>{dead=true;dialog?.open&&dialog.close();}};
}
g.FRBDateBox={mount,isDateValue,validateValue,validateConfig};
g.FRBFieldRegistry.register({
 type:'date',fence:'date-box',label:'DateBox',defaultField:'date_value',
 defaults:{caption:'日付'},
 layout:{lineMode:'single_line',defaultSize:'S',resizable:{width:true,height:false}},
 emptyValue:'',valueKind:'string',
 configKeys:['min','max','validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'min',label:'最小日付',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'max',label:'最大日付',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 validateConfig,
 validateValue,
 mount
});
})(globalThis);
