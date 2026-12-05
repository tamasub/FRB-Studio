import { fieldsFromViewDef, matchesVisibility, isInformationField, isMarkdownField, fieldReadonly, isLockable, documentActions, actionCaption } from './field_contract.mjs';
import { prepareMarkdownFields,mountMarkdownField } from './markdown_field.mjs';
// ONE Generic Editor. Every option tab sends a different Studio ViewDef + JSON.
const root = document;
const qs = new URLSearchParams(location.search);
const token = qs.get('token');
// Per-document presentation preferences supplied by the native host, never DataJSON.
const editorHeights=new Map();
try{for(const [key,height] of Object.entries(JSON.parse(qs.get('editor_heights')||'{}')))if(Number.isInteger(height)&&height>=80&&height<=20000)editorHeights.set(key,height);}catch{}
// Presentation-only: the native workspace supplies its own document tabs.
if(qs.get('workspace_tabs')==='1')root.documentElement.dataset.workspaceTabs='true';
root.documentElement.dataset.theme = qs.get('theme') === 'dark' ? 'dark' : 'light';
root.documentElement.classList.toggle('dark',root.documentElement.dataset.theme==='dark');
const el = id => root.getElementById(id);
const forgerProperties=Object.freeze([
 {key:"title",type:"text",editor:"text",standard:true},
 {key:"datasource",type:"text",editor:"file-select"},
 {key:"description",type:"text",editor:"text"},
 {key:"tags",type:"list",editor:"tags"},
 {key:"author",type:"text",editor:"text"},
 {key:"created_at",type:"date",editor:"date"},
 {key:"updated_at",type:"date",editor:"date"},
 {key:"type",type:"text",editor:"select",choices:["tech","idea"],defaultValue:"tech"},
 {key:"actions",type:"list",editor:"combo",choices:[]},
 {key:"image_root",type:"text",editor:"combo",choices:[]},
 {key:"image_storage_mode",type:"text",editor:"combo",choices:["folder","hash"],defaultValue:"folder"},
 {key:"image_storage_id",type:"text",editor:"combo",allowCustom:true,choices:["%title%",""]},
 {key:"published",type:"boolean",editor:"checkbox"}
]);
// Browser navigation menus are not document commands. Keep native input menus.
root.addEventListener('contextmenu',event=>{if(root.documentElement.dataset.editorMode==='document'&&!event.target.closest('input,textarea,select'))event.preventDefault();});
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const isPlain = v => v!==null && typeof v==='object' && !Array.isArray(v);
function atPath(obj,fullPath) {
  return fullPath.split('.').reduce((value, part) => isPlain(value)&&own(value,part)?value[part]:undefined,obj);
}
function setPath(obj,fullPath,value) {
  const parts=fullPath.split('.');let at=obj;
  for (const p of parts.slice(0,-1)) { if(!own(at,p))at[p]={};at=at[p]; }
  at[parts.at(-1)]=value;
}
async function api(url,options={}) {
  const response=await fetch(url,{...options,headers:{...options.headers,'X-FRB-Option-Token':token}});
  const result=await response.json();
  if(!response.ok)throw new Error(result.message||result.error||`HTTP ${response.status}`);
  return result;
}
class GenericEditor {
  constructor(){this.id=null;this.original=null;this.revision=null;this.dirty=false;this.inputs=new Map();this.helpFields=[];this.loading=false;this.saving=false;this.changeVersion=0;this.running=false;this.actionRequest=null;this.actionStage='idle';this.actionSequence=0;this.canSave=true;this.locked=true;this.actionButtons=[];this.actionPropertySnapshot=null;}
  status(text,bad=false) { el('status').textContent=text; el('status').title=text; el('status').classList.toggle('error',bad); }
  imagePending(){return [...this.inputs.values()].some(a=>a.component?._imagePending);}
  async open(id) {
    if(this.loading||this.saving||this.running||this.imagePending())return;
    if(this.dirty && !confirm(this.documentMode?'未保存の編集内容を破棄して文書を再読み込みしますか？':'未保存の編集内容を破棄して設定を切り替えますか？'))return;
    this.loading=true;
    try{
      this.status('読み込み中…');
      const doc=await api(`/api/compose?id=${encodeURIComponent(id)}`);
      this.documentMode=doc.mode==='document';
      this.imageConfig=this.documentMode?await api("/api/images/config"):null;
      this.registeredActions=doc.viewDef.registered_actions||[];this.actionDefinitions=doc.viewDef;
      if(this.documentMode)editorHeights.clear(); // automatic layout supersedes legacy manual preferences
      root.documentElement.dataset.editorMode=this.documentMode?'document':'options';
      if(this.documentMode){root.querySelector('header h1').textContent='FRB Forger';root.querySelector('.explain').textContent='ViewDefで公開された項目を元のJSONへ保存します。';el('file-notice').textContent='元のJSONファイルに保存';el('option-buttons').hidden=true;el('save').textContent='保存';}
      const fields=fieldsFromViewDef(doc.viewDef);
      // Standard Forger title/body document: the body is the only scrolling surface.
      // Other ViewDefs may contain additional fields; their field area can scroll.
      root.documentElement.dataset.documentLayout=this.documentMode&&fields.length===2&&fields[0].field==='title'&&fields[0].type==='text'&&fields[1].field==='body'&&isMarkdownField(fields[1])?'single-body':'fields';
      if(fields.some(f=>isMarkdownField(f)||f.type==='file-select'))await prepareMarkdownFields((endpoint,params={})=>api('/api/data/'+endpoint+'?'+new URLSearchParams(params)));
      for(const adapter of this.inputs.values()){adapter.captureHeight?.();adapter.destroy?.();}
      this.id=id;this.original=doc.edited;this.revision=doc.revision;this.dirty=false;
      this.inputs.clear();this.helpFields=[];this.actionButtons=[];el('fields').replaceChildren();el('form-title').textContent=doc.caption+(this.documentMode?'':'の設定');
      for(const field of fields)this.buildField(field,atPath(doc.edited,field.field));
      this.configureActions(doc.viewDef);
      this.refreshConditionalVisibility();
      el('option-buttons').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.id===id));
      const hasUser=Object.keys(doc.edited).some(()=>true) && doc.revision!=='missing';
      el('ownership').textContent=this.documentMode?'DataJSON':hasUser?'User設定あり／保存で再確定':'System標準値を表示中（まだUser保存なし）';
      this.status(this.documentMode?'文書を読み込みました':'設定を読み込みました');
    }catch(error){this.status(error.message,true);}
    finally{this.loading=false;}
  }
  // Shared Studio ViewDef contract: visibleWhen is presentation only.
  // The field's value stays in the edit model while temporarily hidden,
  // so switching index_mode does not discard previously entered folders.
  refreshConditionalVisibility() {
    const read=source=>this.inputs.has(source)
      ? this.inputs.get(source).getValue() : atPath(this.original,source);
    const visible=field=>matchesVisibility(field.visibleWhen??field.visible_when,read);
    for (const adapter of this.inputs.values()) {const was=adapter.wrap.hidden;adapter.wrap.hidden=!visible(adapter.field);if(was&&!adapter.wrap.hidden)adapter.refresh?.();if(adapter.wrap.hidden)adapter.closePicker?.();}
    this.refreshActionCaptions();
    for (const help of this.helpFields) {
      const allowed=visible(help.field) && !help.anchor?.hidden;
      help.wrap.hidden=!allowed || !help.open;
      if(help.button) help.button.hidden=!allowed;
    }
  }
  documentPropertyEditor(){return this.inputs.get('body')?.component;}
  documentProperties(){return this.documentPropertyEditor()?.getDocumentProperties()||{};}
  refreshActionCaptions(){
    if(!this.documentMode)return;
    const props=this.documentProperties();
    const selected=Array.isArray(props.actions)?props.actions:[];
    const legacy=documentActions(this.actionDefinitions||{});
    const active=[...legacy,...this.registeredActions.filter(a=>selected.includes(a.id)&&!legacy.some(x=>x.id===a.id))];
    const footer=el('save').parentElement;
    if(this.actionButtons.map(x=>x.action.id).join('\0')!==active.map(x=>x.id).join('\0')){
      for(const {button} of this.actionButtons)button.remove();this.actionButtons=[];
      for(const a of active){const b=root.createElement('button');b.type='button';b.className='forge-action';b.disabled=this.running||!a.enabled;b.dataset.enabled=String(a.enabled);b.onclick=()=>this.runAction(a.id);footer.append(b);this.actionButtons.push({action:a,button:b});}
    }
    for(const {action,button} of this.actionButtons)button.textContent=actionCaption(action,key=>Object.hasOwn(props,key)?props[key]:undefined);
  }
  buildField(field,value) {
    const wrap=root.createElement('div');wrap.className='field';
    // Existing Studio ViewDef: a readonly textarea with defaultValue is informational.
    // It is NEVER part of editable data, dirty tracking, or the User JSON.
    if(isInformationField(field)) {
      wrap.classList.add('field-help');
      const helpLabel=root.createElement('label');helpLabel.textContent=field.caption||'ヘルプ';
      const text=root.createElement('textarea');text.readOnly=true;text.value=field.defaultValue;
      text.setAttribute('aria-label',helpLabel.textContent);text.rows=Math.max(3,text.value.split('\n').length);
      wrap.append(helpLabel,text);
      // General presentation rule: informational textarea following a select
      // is toggled by an adjacent ? button, without adding ViewDef schema keys.
      const previous=el('fields').lastElementChild;
      const select=previous?.querySelector('select');
      const state={field,wrap,anchor:select?previous:null,button:null,open:!select};
      if(select) {
        const row=root.createElement('div');row.className='field-control-row';
        select.replaceWith(row);row.appendChild(select);
        const help=root.createElement('button');help.type='button';help.className='field-help-toggle';
        help.textContent='?';help.title=helpLabel.textContent;help.setAttribute('aria-label',helpLabel.textContent);
        help.setAttribute('aria-expanded','false');
        row.appendChild(help);wrap.hidden=true;
        state.button=help;
        help.addEventListener('click',()=>{state.open=!state.open;this.refreshConditionalVisibility();help.setAttribute('aria-expanded',String(state.open));});
      }
      this.helpFields.push(state);
      el('fields').appendChild(wrap);
      return;
    }
    const label=root.createElement('label');label.textContent=field.caption||field.field;
    const isTitle=this.documentMode&&field.field==='title'&&field.type==='text',isBody=this.documentMode&&field.field==='body'&&isMarkdownField(field);if(isTitle||isBody){wrap.classList.add(isTitle?'forge-document-title':'forge-document-body');label.classList.add('forge-visually-hidden');}
    const changed=()=>{this.changeVersion++;this.dirty=true;this.status('未保存の変更があります');this.refreshConditionalVisibility();};
    if(isMarkdownField(field)){
      wrap.append(label);el('fields').append(wrap);const adapter=mountMarkdownField({field,value,wrap,onChange:changed,propertyDefinitions:this.documentMode?[...forgerProperties.map(d=>d.key==='actions'?{...d,choices:this.registeredActions.map(a=>a.id)}:d.key==='image_root'?{...d,choices:Object.keys(this.imageConfig.image_roots||{}).map(k=>'%'+k+'%')}:d.key==='image_storage_id'?{...d,choices:[...new Set([...d.choices,...Object.keys(this.imageConfig.variables||{}).map(k=>'%'+k+'%')])]}:d),...([...this.registeredActions.flatMap(a=>a.propertyDefinitions||[]),...(field.propertyDefinitions||[])].filter((d,i,all)=>!forgerProperties.some(p=>p.key===d.key)&&all.findIndex(x=>x.key===d.key)===i))]:field.propertyDefinitions,autoHeight:this.documentMode,template:this.documentMode?{config:this.imageConfig,getHostProperties:()=>{const title=this.inputs.get("title")?.getValue()??this.original?.title;return typeof title==="string"?{title}:{};},request:api,onError:message=>this.status(message,true)}:null});
      this.inputs.set(field.field,{...adapter,field,wrap});return;
    }
    let input;
    if(field.type==='boolean') {
      input=root.createElement('select');
      for(const [val,caption] of [['true','有効'],['false','無効']]){
        const item=root.createElement('option');item.value=val;item.textContent=caption;input.appendChild(item);
      }
      input.value=String(value);
    } else if(field.type==='select') {
      input=root.createElement('select');
      for(const opt of field.options||[]){const item=root.createElement('option');item.value=typeof opt==='string'?opt:String(opt.value);item.textContent=typeof opt==='string'?opt:String(opt.label||opt.value);input.appendChild(item);}
      input.value=String(value);
    } else if(field.type==='stringArray') {
      input=root.createElement('textarea');input.value=(value||[]).join('\n');
    } else {
      input=root.createElement('input');input.type=field.type==='number'?'number':'text';
      if(field.type==='number')for(const k of ['min','max','step']) if(field.edit?.[k]!=null)input[k]=String(field.edit[k]);
      input.value=String(value??'');
    }
    const setReadOnly=v=>{if(input.tagName==='SELECT')input.disabled=v;else input.readOnly=v;};setReadOnly(fieldReadonly(field));
    input.id='field_'+field.field.replace(/\W/g,'_');label.htmlFor=input.id;
    input.addEventListener('input',()=>{changed();if(isTitle)for(const a of this.inputs.values())if(a.component){a.component._dirtyPaint=true;a.component._paint();}});
    input.addEventListener('change',()=>this.refreshConditionalVisibility());
    this.inputs.set(field.field,{input,field,wrap,setReadOnly,getValue:()=>input.value,checkValidity:()=>input.checkValidity()});wrap.append(label,input);if(field.type==='file-select')Object.assign(this.inputs.get(field.field),this.mountFilePicker(field,wrap,input,changed));el('fields').appendChild(wrap);
  }
  configureActions(def){
    const footer=el('save').parentElement;
    footer.querySelectorAll('.forge-action,.forge-lock').forEach(b=>b.remove());this.actionButtons=[];
    this.canSave=!this.documentMode||!(def.standard_actions?.save?.visible===false||def.standard_actions?.save?.enabled===false);
    el('save').hidden=this.documentMode&&def.standard_actions?.save?.visible===false;el('save').disabled=!this.canSave;
    if(!this.documentMode)return;
    const fields=[...this.inputs.values()].filter(a=>isLockable(a.field));
    this.locked=fields.some(a=>fieldReadonly(a.field));
    if(fields.length){const b=root.createElement('button');b.type='button';b.className='forge-lock';const update=(apply=true)=>{b.textContent=this.locked?'🔒 ロック解除':'🔓 ロック';if(apply)for(const a of fields)a.setReadOnly?.(this.locked);};b.onclick=()=>{try{if(!this.locked)for(const a of fields)a.commit?.();this.locked=!this.locked;update();}catch(e){this.status(e.message,true);}};footer.insertBefore(b,el('reset'));update(false);}
    for(const a of documentActions(def)){const b=root.createElement('button');b.type='button';b.className='forge-action';b.textContent=a.caption;b.disabled=!a.enabled;b.dataset.enabled=String(a.enabled);if(!a.enabled)b.title='準備中';b.onclick=()=>this.runAction(a.id);footer.append(b);this.actionButtons.push({action:a,button:b});}
  }
  async runAction(id){
    if(this.running){this.status('処理実行中です');return;}
    if(this.loading||this.saving||this.imagePending()){this.status('読み込み・保存・画像処理の完了後に実行してください',true);return;}
    this.status('実行準備中…');
    this.running=true;this.actionStage='button.clicked';this.actionSequence++;root.querySelectorAll('.forge-action').forEach(b=>b.disabled=true);
    try{const edited=this.gather();this.actionPropertySnapshot=this.documentProperties();this.actionStage='api.request';const request=await api('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action_id:id,edited,revision:this.revision})});
      this.actionRequest=request;this.actionStage='api.accepted';this.status('実行確認待ち…');
      // Browser experiment cannot execute native programs. Host claims one request.
      if(!qs.has('native')){this.actionRequest=null;this.finishAction({success:false,message:'Launchから開いて実行してください'});}
    }catch(e){this.finishAction({success:false,message:e.message});this.actionStage='api.failed';}
  }
  finishAction(result){
    const before=this.actionPropertySnapshot;this.actionPropertySnapshot=null;this.actionRequest=null;this.actionStage=result.success?'finished':'failed';this.running=false;root.querySelectorAll('.forge-action').forEach(b=>b.disabled=b.dataset.enabled!=='true');
    let message=result.message||'処理終了',bad=!result.success;
    if(result.success&&result.property_updates){
      try{
        const component=this.documentPropertyEditor();if(!component||!before)throw Error('文書への書き戻し対象がありません');
        component.commitPendingEdits();const current=this.documentProperties();
        for(const key of Object.keys(result.property_updates))if(!Object.is(current[key],before[key])&&!Object.is(current[key],result.property_updates[key]))throw Error(key+' が処理中に変更されました');
        component.updateDocumentProperties(result.property_updates);message+='（文書プロパティ反映済み・保存してください）';
      }catch(e){bad=true;message+='（書き戻し未完了: '+e.message+' / '+JSON.stringify(result.property_updates)+'）';}
    }
    this.refreshActionCaptions();this.status(message,bad);
  }
  mountFilePicker(field,wrap,input,changed){
    const button=root.createElement('button');button.type='button';button.textContent='📂';button.title='Keyboarder Ex — ファイル選択';button.setAttribute('aria-label',button.title);button.className='ge-file-pick';const row=root.createElement('div');row.className='ge-file-row';input.replaceWith(row);row.append(input,button);
    const popup=window.FRBKeyboarderExWeb.createPopup(button),panel=popup.panel;
    let requestId=0;
    const closePicker=()=>{requestId++;popup.close(false);};
    button.onclick=async()=>{if(input.readOnly||input.disabled)return;if(popup.isOpen){closePicker();return;}
      const id=++requestId;panel.textContent='読み込み中…';if(!popup.show())return;
      try{
        if(field.initial_directory!=='%Downloads%')throw Error('現在の選択起点は %Downloads% のみです');
        const suffix=String(field.filter||'').replace(/^\*/, '');const files=await api('/api/files/downloads?'+new URLSearchParams({suffix}));
        if(id!==requestId||!popup.isOpen)return;
        panel.replaceChildren();const hint=root.createElement('div');hint.className='frb-kex-hint';hint.textContent='↑↓ 移動 / Enter 選択 / Esc 閉じる';
        const search=root.createElement('input');search.className='frb-kex-search';search.placeholder='ファイル名検索';search.setAttribute('aria-label','ファイル名検索');const list=root.createElement('div');list.className='frb-kex-list';panel.append(hint,search,list);
        const render=()=>{list.replaceChildren();for(const file of files.filter(f=>f.name.toLowerCase().includes(search.value.toLowerCase()))){const b=root.createElement('button');b.type='button';b.dataset.kexItem='';b.textContent=file.name;b.title=file.path;b.onclick=()=>{if(input.readOnly||input.disabled)return;input.value=file.path;popup.close();changed();};list.append(b);}if(!list.children.length)list.textContent='対象ファイルなし';popup.position();};
        window.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back:()=>popup.close()});search.oninput=render;search.onkeydown=e=>{if(!e.isComposing&&e.key==='ArrowDown'){e.preventDefault();popup.focus(list.querySelector('button'));}};render();popup.focus(search);
      }catch(e){if(id===requestId&&popup.isOpen){panel.textContent=e.message;popup.position();}}};
    return {closePicker,destroy:()=>{requestId++;popup.destroy();}};
  }
  gather() {
    const edited={};
    for(const adapter of this.inputs.values())adapter.commit?.();
    for(const [fieldName,{getValue,checkValidity,field}] of this.inputs){
      if(!checkValidity())throw new Error(`${field.caption||field.field}: 入力値を確認してください`);
      let value=getValue();
      if(field.type==='boolean')value=value==='true';
      else if(field.type==='number') {if(!value.trim())throw new Error(`${field.caption||field.field}: 数値が必要です`);value=Number(value);}
      else if(field.type==='stringArray')value=value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
      setPath(edited,fieldName,value);
    }
    return edited;
  }
  async save() {
    if(!this.id||this.loading||this.saving||!this.canSave||this.imagePending())return;
    this.saving=true;el('save').disabled=true;
    try {
      const edited=this.gather();const version=this.changeVersion;
      const doc=await api(`/api/save?id=${encodeURIComponent(this.id)}`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({edited,revision:this.revision})});
      this.revision=doc.revision;this.original=doc.edited;this.dirty=this.changeVersion!==version;
      if(this.documentMode&&!this.dirty)for(const {field,input} of this.inputs.values())if(field.type==='file-select')input.value=atPath(doc.edited,field.field);
      el('ownership').textContent=this.documentMode?'DataJSON 保存済み':'User設定として保存済み';this.status(this.dirty?'保存後に未保存の変更があります':this.documentMode?'保存しました。':'保存しました。設定値はUser責任で保持されます。');
    }catch(err){this.status(err.message,true);}
    finally{this.saving=false;el('save').disabled=!this.canSave;}
  }
}
const editor=new GenericEditor();
// Native WebEngine bridge: transfer only a JSON string, not a JS object.
// Keep the request until the native host returns a result; an empty/failed
// QVariant conversion must not silently consume the request.
window.frbTakeAction=()=>JSON.stringify({stage:editor.actionStage,sequence:editor.actionSequence,request:editor.actionRequest});
window.frbFinishAction=result=>editor.finishAction(result);
// Read-only tab indicator; never gather/commit a pending editor just to update chrome.
window.frbEditorTabState=()=>JSON.stringify({dirty:editor.dirty});
window.frbEditorCloseState=()=>{if(!editor.id&&!editor.loading)return null;try{if(editor.id&&!editor.loading&&!editor.saving){const current=editor.gather();if(JSON.stringify(current)!==JSON.stringify(editor.original))editor.dirty=true;}}catch{editor.dirty=true;}for(const adapter of editor.inputs.values())adapter.captureHeight?.();return {dirty:editor.dirty,saving:editor.saving||editor.running||editor.loading||editor.imagePending(),editorHeights:Object.fromEntries(editorHeights)};};
// Single save entry point for toolbar, browser and Qt host.
window.frbEditorSave=()=>{void editor.save();};
root.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopPropagation();if(!event.repeat)window.frbEditorSave();}},true);
el('save').addEventListener('click',window.frbEditorSave);
el('reset').addEventListener('click',()=>editor.id&&editor.open(editor.id));
window.addEventListener('beforeunload',event=>{if(editor.dirty){event.preventDefault();event.returnValue='';}});
(async()=>{
  try{
    if(!token)throw new Error('起動トークンがありません');
    const catalog=await api('/api/options');
    for(const option of catalog){
      const button=root.createElement('button');button.type='button';button.textContent=option.caption;button.dataset.id=option.id;
      button.addEventListener('click',()=>editor.open(option.id));el('option-buttons').appendChild(button);
    }
    if(catalog.length)await editor.open(catalog[0].id);
  }catch(error){editor.status(error.message,true);}
})();
