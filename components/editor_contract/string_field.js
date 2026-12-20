(function(g){'use strict';
// Shared string input, frame and controls. Accessory is a strategy, not a type branch.
// Host owns binding, draft, authorization and persistence.
const noOp=()=>{};
const emptyAccessory=()=>({});
function mount(host,{spec,value='',readOnly=false,id,onChange,onError,onSettings,sourceButtons=[]},decorate=emptyAccessory){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-string-field','frb-component-hover-host');
 host.setAttribute('cm-ignore-events','true');host.setAttribute('data-frb-editor-enter','true');
 const label=make('label'),row=make('div'),input=make('input');row.className='frb-string-field-row';input.type='text';input.value=String(value??'');
 label.htmlFor=input.id=id??'';
 row.append(input);host.append(label,row);
 let current=spec,dialog=null,dead=false,draft=String(value??'');
 const notify=()=>{draft=input.value;onChange?.(draft);};
 const accessory=decorate({host,row,input,make,getSpec:()=>current,notify,onError,isAlive:()=>!dead});
 const updateSpec=next=>{current=next;label.textContent=next.caption||next.field;input.setAttribute('aria-label',label.textContent);input.placeholder=next.placeholder??'';input.required=next.edit?.required===true;};
 const setReadOnly=v=>{input.readOnly=Boolean(v);accessory.setReadOnly?.(Boolean(v));};
 input.addEventListener('input',notify);input.addEventListener('keydown',e=>e.stopPropagation());
 const controls=g.FRBMarkdownCore.componentControls(...sourceButtons);
 const gear=make('button');gear.type='button';gear.textContent='⚙';gear.title=g.FRBFieldRegistry.requireType(spec.type).label+' — プロパティ';gear.setAttribute('aria-label',gear.title);gear.className='frb-field-settings '+(g.FRBFieldRegistry.requireType(spec.type).settingsClass||'');
 gear.onmousedown=e=>{e.preventDefault();e.stopPropagation();};
 gear.onclick=e=>{e.stopPropagation();!dead&&(accessory.closePicker?.(),dialog=onSettings?.(current,updateSpec)||null);};
 onSettings&&controls.append(gear);controls.childElementCount&&host.append(controls);
 updateSpec(spec);setReadOnly(readOnly);
 return {...accessory,input,controls,updateSpec,setReadOnly,getValue:()=>draft,setValue:v=>{draft=String(v??'');input.value=draft;},checkValidity:()=>input.checkValidity(),focus:()=>input.focus(),commit:noOp,
  destroy:()=>{dead=true;accessory.destroy?.();dialog?.open&&dialog.close();input.removeEventListener('input',notify);}};
}
g.FRBStringField={mount};
})(globalThis);
