(function(g){'use strict';
// BooleanBox: one component folder for every Boolean presentation.
// The value and the item definition (項目定義資産) stay the same; only the
// ViewDef-side control changes the UI: toggle / checkbox / radio.
//   toggle, checkbox : no unselected state. Initial value comes from the
//                      item definition (default_value), else false.
//   radio            : unselected (null) exists, so a required definition
//                      (required + nullable:false) has something to judge.
// Display names (true_label / false_label) belong to the item definition,
// supplied by the host through the mount interface; property definition
// values (プロパティ定義値) may override them per placement.
// The check content is never known here: candidates go through the injected
// checkValue port (Logos single-item check routine, 憲法21条).
const controls=['toggle','checkbox','radio'];
const controlOf=spec=>controls.includes(spec?.control)?spec.control:'toggle';
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-boolean-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('span');label.className='frb-boolean-label';
 const row=make('div');row.className='frb-boolean-row';row.setAttribute('data-frb-flow-value-anchor','true');
 host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly);
 const initial=()=>{
  if(value===true||value===false)return value;
  if(controlOf(current)==='radio')return null;
  const fallback=itemDefinition?.default_value??current.default_value;
  return fallback===true;
 };
 let draft=initial();
 const trueLabel=()=>current.true_label||itemDefinition?.true_label||'はい';
 const falseLabel=()=>current.false_label||itemDefinition?.false_label||'いいえ';
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 const commit=candidate=>{
  if(isReadOnly||dead)return;
  if(rejected(candidate)){onError?.('入力できない値です');render();return;}
  draft=candidate;render();onChange?.(draft);
 };
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  row.textContent='';
  const control=controlOf(current);
  if(control==='toggle'){
   const button=make('button');button.type='button';button.className='frb-boolean-toggle';
   button.setAttribute('role','switch');button.setAttribute('aria-checked',String(draft===true));
   button.setAttribute('aria-label',label.textContent);if(id)button.id=id;
   button.disabled=isReadOnly;
   const knob=make('span');knob.className='frb-boolean-knob';button.append(knob);
   const state=make('span');state.className='frb-boolean-state';
   state.textContent=draft===true?trueLabel():falseLabel();
   button.onclick=e=>{e.stopPropagation();commit(draft!==true);};
   button.onkeydown=e=>e.stopPropagation();
   row.append(button,state);
  }else if(control==='checkbox'){
   const wrap=make('label');wrap.className='frb-boolean-choice';
   const input=make('input');input.type='checkbox';input.checked=draft===true;
   input.disabled=isReadOnly;if(id)input.id=id;
   const text=make('span');text.textContent=trueLabel();
   input.onchange=()=>commit(input.checked);
   input.onkeydown=e=>e.stopPropagation();
   wrap.append(input,text);row.append(wrap);
  }else{
   for(const candidate of [true,false]){
    const wrap=make('label');wrap.className='frb-boolean-choice';
    const input=make('input');input.type='radio';input.checked=draft===candidate;
    input.name=(id||current.field||'boolean')+'-radio';input.disabled=isReadOnly;
    const text=make('span');text.textContent=candidate?trueLabel():falseLabel();
    input.onchange=()=>commit(candidate);
    input.onkeydown=e=>e.stopPropagation();
    wrap.append(input,text);row.append(wrap);
   }
  }
 }
 const updateSpec=next=>{current=next;if(controlOf(current)!=='radio'&&draft===null)draft=initial();render();};
 const setReadOnly=v=>{isReadOnly=Boolean(v);render();};
 const controlsHost=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';
 gear.title='BooleanBox — プロパティ';gear.setAttribute('aria-label',gear.title);
 gear.className='frb-field-settings';
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controlsHost.append(gear);controlsHost.childElementCount&&host.append(controlsHost);
 render();
 return {controls:controlsHost,updateSpec,setReadOnly,
  getValue:()=>draft,
  setValue:v=>{draft=(v===true||v===false)?v:(controlOf(current)==='radio'?null:initial());render();},
  checkValidity:()=>typeof checkValue!=='function'||(checkValue.final??checkValue)(draft)?.outcome!=='REJECT',
  focus:()=>row.querySelector('button,input')?.focus(),commit:()=>{},
  destroy:()=>{dead=true;dialog?.open&&dialog.close();}};
}
g.FRBBooleanBox={mount,controls};
g.FRBFieldRegistry.register({
 type:'boolean',fence:'boolean-box',label:'BooleanBox',defaultField:'boolean_value',
 defaults:{caption:'真偽値',control:'toggle'},
 layout:{lineMode:'single_line',defaultSize:'S',resizable:{width:true,height:false}},
 defaultValidationType:'studio.boolean.standard',
 // required alone leaves nullable unresolved in the Studio routine;
 // a Boolean value is never null unless radio is still unselected.
 defaultConstraintOverrides:{nullable:false},
 emptyValue:false,valueKind:'boolean',
 // Legacy boolean fields without a control keep the existing select UI.
 // Declaring control: toggle / checkbox / radio opts into this component.
 handlesField:field=>controls.includes(field?.control),
 configKeys:['validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'control',label:'見せ方 (control)',type:'text',editor:'combo',allowCustom:false,
   choices:controls,defaultValue:'toggle',
   validate:v=>{if(!controls.includes(v))throw Error('control は toggle / checkbox / radio のいずれかです');}},
  {key:'true_label',label:'trueの表示名',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'false_label',label:'falseの表示名',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 mount
});
})(globalThis);
