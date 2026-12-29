(function(g){'use strict';
// Shared string input, frame and controls. Accessory is a strategy, not a type branch.
// Host owns binding, draft, authorization and persistence.
const noOp=()=>{};
const emptyAccessory=()=>({});
function mount(host,{spec,value='',readOnly=false,id,onChange,onError,onSettings,sourceButtons=[],checkValue,onCaptionEdit},decorate=emptyAccessory){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-string-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('label'),row=make('div'),input=make('input');row.className='frb-string-field-row';row.setAttribute('data-frb-flow-value-anchor','true');input.type='text';input.value=String(value??'');
 label.htmlFor=input.id=id??'';
 row.append(input);host.append(label,row);
 let current=spec,dialog=null,dead=false,draft=String(value??'');
 const notify=()=>{draft=input.value;onChange?.(draft);};
 const accessory=decorate({host,row,input,make,getSpec:()=>current,notify,onError,isAlive:()=>!dead});
 const updateSpec=next=>{current=next;label.textContent=next.caption||next.field;input.setAttribute('aria-label',label.textContent);input.placeholder=next.placeholder??'';input.required=next.edit?.required===true;};
 const setReadOnly=v=>{input.readOnly=Boolean(v);accessory.setReadOnly?.(Boolean(v));};
 // KEYPRESS-time single-item check through the injected port. The component
 // does not know the check content; REJECT means the character never enters.
 // IME composition is never blocked mid-conversion; the composed result is
 // checked once at compositionend and reverted if rejected. Deletion only
 // removes characters, so it is never blocked (required/empty is a
 // save-time judgement, not a typing trap). Paste/drop are checked whole.
 let composing=false;
 const rejected=candidate=>typeof checkValue==='function'&&checkValue(candidate)?.outcome==='REJECT';
 input.addEventListener('compositionstart',()=>{composing=true;});
 input.addEventListener('compositionend',()=>{composing=false;if(rejected(input.value)){input.value=draft;onError?.('入力できない値です');}else notify();});
 input.addEventListener('beforeinput',e=>{
  if(composing||e.isComposing)return;
  if(typeof e.inputType==='string'&&e.inputType.startsWith('delete'))return;
  const data=e.data??e.dataTransfer?.getData?.('text/plain')??null;
  if(data===null)return;
  const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
  const candidate=input.value.slice(0,start)+data+input.value.slice(end);
  if(rejected(candidate)){e.preventDefault();onError?.('入力できない値です');}
 });
 input.addEventListener('input',e=>{if(!composing&&!e.isComposing)notify();});
 // Single-line Enter confirms only (2026-12-29): it never breaks the
 // layout line or crosses the component boundary -- breaking is the
 // bar's operation (handle Enter / Shift+Enter / double-click, owned
 // by component_layout_manager). Confirming is blur: the draft is
 // already notified on every input. IME conversion Enter and
 // modified Enter are not confirms.
 input.addEventListener('keydown',e=>{e.stopPropagation();
  if(e.key==='Enter'&&!composing&&!e.isComposing&&e.keyCode!==229&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();notify();input.blur();}});
 const controls=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';gear.title=g.FRBFieldRegistry.requireType(spec.type).label+' — プロパティ';gear.setAttribute('aria-label',gear.title);gear.className='frb-field-settings '+(g.FRBFieldRegistry.requireType(spec.type).settingsClass||'');
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(accessory.closePicker?.(),dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);
 updateSpec(spec);setReadOnly(readOnly);
 // Caption direct-edit port: the host owns the editing UI and where the
 // caption is saved; this component only hands over its label element,
 // the caption as written in the spec ('' when unspecified, so editing
 // starts empty instead of from the fallback display), and a render
 // that restores the displayed caption. No port, no direct editing
 // (the Form host does not pass one yet).
 onCaptionEdit?.(label,{getCaption:()=>current.caption??'',render:()=>updateSpec(current)});
 return {...accessory,input,controls,updateSpec,setReadOnly,getValue:()=>draft,setValue:v=>{draft=String(v??'');input.value=draft;},checkValidity:()=>input.checkValidity()&&(typeof checkValue!=='function'||(checkValue.final??checkValue)(input.value)?.outcome!=='REJECT'),focus:()=>input.focus(),commit:noOp,
  destroy:()=>{dead=true;accessory.destroy?.();dialog?.open&&dialog.close();}};
}
g.FRBStringField={mount};
})(globalThis);
