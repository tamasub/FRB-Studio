(function(g){'use strict';
const R=g.FRBFieldRegistry;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const configKeys=['selection_mode','initial','initial_directory','context_menu','filter'];
function validateConfig(spec){
 if(!object(spec))throw Error('Keyboarder Ex 定義が不正です');
 for(const k of ['caption','initial_directory','filter'])if(spec[k]!==undefined&&typeof spec[k]!=='string')throw Error(k+' は文字列です');
 if(spec.selection_mode!==undefined&&!['folder','file_and_folder'].includes(spec.selection_mode))throw Error('選択モードが不正です');
 if(spec.context_menu!==undefined&&typeof spec.context_menu!=='boolean')throw Error('context_menu は真偽値です');
 if(spec.initial!==undefined&&(!object(spec.initial)||!['Drives','Files_Exp_Root','Path'].includes(spec.initial.type)||(spec.initial.type==='Path'&&(typeof spec.initial.path!=='string'||!spec.initial.path.trim()))))throw Error('開始位置を確認してください');
 return spec;
}
function properties(spec){return [
  {key:'selection_mode',label:'選択モード',value:spec.selection_mode??'',options:[['folder','フォルダー'],['file_and_folder','ファイル・フォルダー'],['','従来互換（ファイル選択）']]},
  {key:'initial_type',label:'開始位置',value:spec.initial?.type||(spec.initial_directory?'Path':''),options:[['','現在の入力値／ドライブ'],['Drives','ドライブ'],['Files_Exp_Root','Files Exp ルート'],['Path','指定パス']]},
  {key:'initial_path',label:'開始パス（指定パス時）',value:spec.initial?.path??spec.initial_directory??''},
  {key:'context_menu',label:'コンテキストメニュー',type:'boolean',value:spec.context_menu===true},
  {key:'filter',label:'ファイルフィルター',value:spec.filter??''}
];}
// Existing path configuration lifecycle, moved behind the registered strategy.
function applyProperties(spec,v,changed){
 const next={...spec,...Object.fromEntries(['context_menu','filter'].filter(changed).map(k=>[k,v[k]]))};
 if(changed('selection_mode')){if(v.selection_mode)next.selection_mode=v.selection_mode;else delete next.selection_mode;}
 if(changed('initial_type')||(v.initial_type==='Path'&&changed('initial_path'))){
  delete next.initial_directory;delete next.initial;
  if(v.initial_type)next.initial={type:v.initial_type,...(v.initial_type==='Path'?{path:v.initial_path}:{})};
 }
 return next;
}
function mount(host,options){
 host.classList.add('frb-path-field');
 return g.FRBStringField.mount(host,options,({row,input,make,getSpec,notify,onError,isAlive})=>{
  const button=make('button');row.classList.add('ge-file-row');button.className='ge-file-pick';button.type='button';button.textContent='📂';button.title='Keyboarder Ex — パス選択 (/)';button.setAttribute('aria-label',button.title);row.append(button);
  let active=null;
  const closePicker=()=>{active?.abort();active=null;};
  // Existing picker guards and lifecycle: no dispatch by component type.
  button.onclick=async()=>{
   if(!isAlive()||input.readOnly||input.disabled)return;if(active){closePicker();return;}
   const controller=new AbortController();active=controller;
   try{
    const current=getSpec();
    const initial=current.initial??(current.initial_directory?{type:'Path',path:current.initial_directory}:input.value.trim()?{type:'Path',path:input.value}:{type:'Drives'});
    const result=await g.FRBKeyboarderExWeb.select({anchor:button,provider:options.provider,mode:current.selection_mode??'file_and_folder',initial,filter:current.filter||'',selectFolders:current.selection_mode!==undefined,contextMenu:current.context_menu===true,signal:controller.signal});
    if(active===controller&&result&&input.isConnected&&!input.readOnly&&!input.disabled){input.value=result.portablePath??result.path;notify();}
   }catch(e){if(active===controller)onError?.(e.message);}finally{if(active===controller)active=null;}
  };
  const unbind=g.FRBKeyboarderExWeb.bindTrigger(button);
  return {setReadOnly:v=>{button.disabled=v;v&&closePicker();},closePicker,isPickerOpen:()=>!!active,destroy:()=>{closePicker();unbind();}};
 });
}
const strategy=R.register({
 type:'file-select',fence:'keyboarder-ex',label:'Keyboarder Ex',defaultField:'folder_path',
 defaults:{caption:'フォルダー',selection_mode:'folder',initial:{type:'Drives'}},
 layout:{lineMode:'single_line',defaultSize:'M',resizable:{width:true,height:false}},
 widgetClass:'frb-path-field-widget',settingsClass:'frb-path-settings',valuePolicy:'portable-path',configKeys,validateConfig,properties,applyProperties,mount
});
// Compatibility with the existing API and its contract tests. No duplicate parser/frame.
g.FRBKeyboarderExPathField={binding:R.binding,validateConfig,configKeys:strategy.configKeys,parse:R.parse,source:R.source,scan:R.scan,catalog:R.catalog,assertTarget:R.assertTarget,overlaps:R.overlaps,settings:R.settings,mount};
})(globalThis);
