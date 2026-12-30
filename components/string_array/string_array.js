(function(g){'use strict';
// StringArray: a string-array input control (one item per line).
// The stored value is an array of strings (valueKind 'stringArray'),
// matching the existing ViewDef type:'stringArray' contract used by
// the Launch option settings (file-search folders, extensions, ...).
// The array <-> newline-text conversion lives inside this component:
//   text  = value.join('\n')
//   value = text.split(/\r?\n/).map(trim).filter(non-empty)
// which is exactly the conversion the legacy editor.js branch plus
// gather() used to split between them. getValue() returns the typed
// array, so the host never converts. While editing, the textarea
// text is left untouched (blank lines and spaces survive until the
// value is read); normalization happens only in the parsed value.
// This is NOT textarea: textarea always becomes the Markdown editor
// (tamasub, 2026-12-28); StringArray is the plain multi-line list.
// The component owns only the input-control contract: mount /
// getValue / spec / validation port / layout / gear / caption port,
// so the same field behaves the same in Form (option settings) and
// Markdown (憲法19条). Constraints belong to the item definition and
// its Validation Type; candidates go through the injected checkValue
// port (憲法21条) and the check content is never known here.
const parseText=text=>String(text??'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
const toText=value=>(Array.isArray(value)?value.filter(v=>typeof v==='string'):[]).join('\n');
const valueError=value=>(Array.isArray(value)&&value.every(v=>typeof v==='string'))
 ?null:'文字列配列を指定してください';
function validateValue(value){
 const error=valueError(value);if(error)throw Error(error);
 return value;
}
function validateConfig(spec){
 if(spec.rows!==undefined&&spec.rows!==''&&spec.rows!==null){
  const rows=Number(spec.rows);
  if(!Number.isInteger(rows)||rows<1||rows>50)throw Error('rows は 1〜50 の整数です');
 }
 if(spec.placeholder!==undefined&&typeof spec.placeholder!=='string')
  throw Error('placeholder は文字列です');
 return spec;
}
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,onCaptionEdit}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-string-array-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('label');label.className='frb-string-array-label';
 const row=make('div');row.className='frb-string-array-row';row.setAttribute('data-frb-flow-value-anchor','true');
 const input=make('textarea');input.className='frb-string-array-input';
 input.autocomplete='off';input.spellcheck=false;
 label.htmlFor=input.id=id??'';
 row.append(input);host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly);
 let draft=parseText(toText(value));
 input.value=toText(value);
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  input.setAttribute('aria-label',label.textContent);
  input.placeholder=current.placeholder||'1行に1つ';
  const rows=Number(current.rows);
  input.rows=Number.isInteger(rows)&&rows>=1?rows:Math.min(10,Math.max(3,draft.length));
  input.readOnly=isReadOnly;
  if(current.edit?.required===true)input.required=true;
 }
 // Emit the parsed array. A REJECT from the single-item check keeps
 // the typed text (the user is mid-edit) but does not emit; the
 // error surfaces on commit (blur / host gather), not per keystroke.
 const emit=(report)=>{
  if(isReadOnly||dead)return false;
  const candidate=parseText(input.value);
  if(rejected(candidate)){if(report)onError?.('入力できない値です');return false;}
  draft=candidate;onChange?.([...draft]);return true;
 };
 input.addEventListener('input',()=>emit(false));
 input.addEventListener('change',()=>emit(true));
 // Enter inserts a newline here: this is a multi-line list, unlike
 // the single-line controls where Enter confirms only. Keep the key
 // inside the component so layout break / boundary handling and the
 // Markdown host never see it.
 input.addEventListener('keydown',e=>e.stopPropagation());
 const updateSpec=next=>{current=next;render();};
 const setReadOnly=v=>{isReadOnly=Boolean(v);render();};
 const controls=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='StringArray — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);
 render();
 // Caption direct-edit port, same contract as string_field /
 // multi_select / date_box: hand the host the label element, the
 // spec caption ('' when unspecified, so editing starts empty), and
 // a render restoring the displayed caption. The host owns editing
 // UI and persistence; no port means property-screen editing only.
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render});
 return {input,controls,updateSpec,setReadOnly,
  getValue:()=>parseText(input.value),
  setValue:v=>{draft=parseText(toText(v));input.value=toText(v);render();},
  checkValidity:()=>{
   const candidate=parseText(input.value);
   if(current.edit?.required===true&&!candidate.length)return false;
   return typeof checkValue!=='function'||(checkValue.final??checkValue)(candidate)?.outcome!=='REJECT';
  },
  focus:()=>input.focus(),
  commit:()=>{emit(true);},
  destroy:()=>{dead=true;dialog?.open&&dialog.close();}};
}
g.FRBStringArray={mount,parseText,toText,validateValue,validateConfig};
g.FRBFieldRegistry.register({
 type:'stringArray',fence:'string-array',label:'StringArray',defaultField:'string_array_value',
 defaults:{caption:'文字列リスト'},
 layout:{lineMode:'multi_line',defaultSize:'M',resizable:{width:true,height:true}},
 emptyValue:[],valueKind:'stringArray',
 configKeys:['validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'rows',label:'表示行数',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'placeholder',label:'プレースホルダー',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 validateConfig,
 validateValue,
 mount
});
})(globalThis);
