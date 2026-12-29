(function(g){'use strict';
// BooleanBox: one component folder for every Boolean presentation.
// The value and the item definition (項目定義資産) stay the same; only the
// ViewDef-side control changes the UI: toggle / checkbox / radio / combobox.
//   toggle, checkbox : no unselected state. Initial value comes from the
//                      item definition (default_value), else false.
//   radio            : unselected (null) exists, so a required definition
//                      (required + nullable:false) has something to judge.
//   combobox         : the boolean_onoff choice set (有効/無効) shown with
//                      the unified combo style. Candidates come from the
//                      named enum asset studio.enum.boolean_onoff through
//                      ComboBox's enumRef; the inline options below are
//                      only the compatibility snapshot for when the host
//                      could not supply the enum table. The CD strings
//                      'true'/'false' never reach JSON: this component
//                      converts at its border and the saved value stays a
//                      JSON boolean, exactly as the legacy 有効/無効 select
//                      in editor.js saved it. No unselected state.
// A boolean field with no control declared is the combobox presentation:
// that is what replaces the legacy editor.js select branch, so existing
// screens keep their value and save shape and only gain the unified
// combo appearance. An unknown control name is refused by handlesField
// below and the host raises a loud error (the legacy editor.js branch
// was deleted 2026-12-29), so a typo does not silently change a
// screen's presentation.
// Display names (true_label / false_label) belong to the item definition,
// supplied by the host through the mount interface; property definition
// values (プロパティ定義値) may override them per placement.
// The check content is never known here: candidates go through the injected
// checkValue port (Logos single-item check routine, 憲法21条).
const controls=['toggle','checkbox','radio','combobox'];
const BOOLEAN_ONOFF_ENUM_REF='studio.enum.boolean_onoff';
const BOOLEAN_ONOFF_OPTIONS=[{cd:'true',name:'有効'},{cd:'false',name:'無効'}];
const controlOf=spec=>controls.includes(spec?.control)?spec.control
 :(spec?.control===undefined||spec?.control===null||spec?.control==='')?'combobox':'toggle';
function mount(host,{spec,value,readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,itemDefinition,enumDefinitions,onCaptionEdit}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-boolean-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('span');label.className='frb-boolean-label';
 const row=make('div');row.className='frb-boolean-row';row.setAttribute('data-frb-flow-value-anchor','true');
 host.append(label,row);
 let current=spec,dialog=null,dead=false,isReadOnly=Boolean(readOnly);
 let comboHost=null,comboAdapter=null;
 const initial=()=>{
  if(value===true||value===false)return value;
  if(controlOf(current)==='radio')return null;
  if(controlOf(current)==='combobox'){
   // Legacy select coercion, kept so existing screens do not change
   // value by gaining the combobox: 'true'/'false' strings parse, and a
   // missing value on a control-less field showed 有効 (first option)
   // and saved true. An explicit combobox with no value uses the item
   // definition default, else false, like toggle/checkbox.
   if(value==='true')return true;
   if(value==='false')return false;
   const fallback=itemDefinition?.default_value??current.default_value;
   if(typeof fallback==='boolean')return fallback;
   return value===undefined&&(current.control===undefined||current.control===null||current.control==='');
  }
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
 // Inner ComboBox for the combobox presentation. It owns the candidate
 // popup (choice_combo style) and the enumRef resolution; this component
 // owns the boolean border: CD string in, JSON boolean out, and the
 // checkValue port always judges a boolean, never the CD string.
 const comboSpec=()=>({...current,type:'combobox',control:undefined,
  caption:current.caption||itemDefinition?.caption||current.field,
  enumRef:BOOLEAN_ONOFF_ENUM_REF,options:BOOLEAN_ONOFF_OPTIONS,
  valueField:'cd',labelField:'name'});
 const booleanCheck=candidate=>typeof checkValue==='function'
  ?checkValue(candidate==='true'?true:candidate==='false'?false:candidate):undefined;
 if(typeof checkValue==='function'&&checkValue.final)
  booleanCheck.final=candidate=>checkValue.final(candidate==='true'?true:candidate==='false'?false:candidate);
 function renderCombobox(){
  if(!g.FRBComboBox){
   // Host loaded BooleanBox without ComboBox: keep the exact legacy
   // select so the screen still works instead of going blank.
   comboAdapter?.destroy();comboAdapter=null;comboHost=null;
   const select=make('select');select.className='frb-boolean-legacy-select';
   for(const option of BOOLEAN_ONOFF_OPTIONS){
    const item=make('option');item.value=option.cd;item.textContent=option.name;select.append(item);
   }
   select.value=String(draft===true);select.disabled=isReadOnly;if(id)select.id=id;
   select.setAttribute('aria-label',label.textContent);
   select.onchange=()=>commit(select.value==='true');
   select.onkeydown=e=>e.stopPropagation();
   row.replaceChildren?row.replaceChildren(select):(row.textContent='',row.append(select));
   return;
  }
  if(!comboAdapter){
   // make() already creates the host in the right document; do not
   // assign ownerDocument (getter-only on real DOM nodes, throws in
   // strict mode and kills the rest of the form render).
   comboHost=make('div');comboHost.className='frb-boolean-combo-host';
   comboAdapter=g.FRBComboBox.mount(comboHost,{spec:comboSpec(),
    value:String(draft===true),readOnly:isReadOnly,id,hideCaption:true,
    enumDefinitions:enumDefinitions??null,itemDefinition,
    checkValue:typeof checkValue==='function'?booleanCheck:undefined,
    onError,
    onChange:candidate=>{
     // boolean_onoff has no unselected state: clearing (Delete) is
     // restored to the current value instead of saving an empty CD.
     if(candidate!=='true'&&candidate!=='false'){render();return;}
     commit(candidate==='true');
    }});
  }else{
   comboAdapter.updateSpec(comboSpec());
   comboAdapter.setValue(String(draft===true));
   comboAdapter.setReadOnly(isReadOnly);
  }
  if(row.children?.[0]!==comboHost)
   row.replaceChildren?row.replaceChildren(comboHost):(row.textContent='',row.append(comboHost));
 }
 function render(){
  label.textContent=current.caption||itemDefinition?.caption||current.field;
  const control=controlOf(current);
  if(control==='combobox'){renderCombobox();return;}
  comboAdapter?.destroy();comboAdapter=null;comboHost=null;
  row.replaceChildren?row.replaceChildren():row.textContent='';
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
 // Caption direct-edit port, same contract as string_field/multi_select:
 // hand the host the caption span (the top label, not the inner
 // true/false display names), the spec caption ('' when unspecified,
 // so editing starts empty instead of from the fallback display), and
 // a render restoring the displayed caption. One mount serves
 // toggle / checkbox / radio / combobox, so every presentation gets it.
 // In the combobox presentation the inner ComboBox is mounted with
 // hideCaption, so this outer label stays the one caption element.
 // The host owns the editing UI and persistence; no port (the Form
 // host) means property-screen editing only.
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render});
 return {controls:controlsHost,updateSpec,setReadOnly,
  getValue:()=>draft,
  setValue:v=>{draft=(v===true||v===false)?v:(controlOf(current)==='radio'?null:initial());render();},
  checkValidity:()=>typeof checkValue!=='function'||(checkValue.final??checkValue)(draft)?.outcome!=='REJECT',
  focus:()=>comboAdapter?comboAdapter.focus():row.querySelector?.('button,input,select')?.focus(),commit:()=>{},
  destroy:()=>{dead=true;comboAdapter?.destroy();comboAdapter=null;dialog?.open&&dialog.close();}};
}
g.FRBBooleanBox={mount,controls,BOOLEAN_ONOFF_ENUM_REF,BOOLEAN_ONOFF_OPTIONS};
g.FRBFieldRegistry.register({
 type:'boolean',fence:'boolean-box',label:'BooleanBox',defaultField:'boolean_value',
 defaults:{caption:'真偽値',control:'toggle'},
 layout:{lineMode:'single_line',defaultSize:'S',resizable:{width:true,height:false}},
 defaultValidationType:'studio.boolean.standard',
 // required alone leaves nullable unresolved in the Studio routine;
 // a Boolean value is never null unless radio is still unselected.
 defaultConstraintOverrides:{nullable:false},
 emptyValue:false,valueKind:'boolean',
 // Boolean fields without a control are the combobox presentation
 // (boolean_onoff choice set), replacing the legacy editor.js 有効/無効
 // select. Declaring control: toggle / checkbox / radio / combobox picks
 // another presentation of the same boolean value. An unknown control
 // name is not handled here and keeps the legacy fallback.
 handlesField:field=>!!field&&(field.control===undefined||field.control===null||field.control===''||controls.includes(field.control)),
 configKeys:['validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[
  {key:'control',label:'見せ方 (control)',type:'text',editor:'combo',allowCustom:false,
   choices:controls,defaultValue:'combobox',
   validate:v=>{if(!controls.includes(v))throw Error('control は toggle / checkbox / radio / combobox のいずれかです');}},
  {key:'true_label',label:'trueの表示名',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'false_label',label:'falseの表示名',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},
  {key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 mount
});
})(globalThis);
