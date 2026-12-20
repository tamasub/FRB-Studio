import { fieldsFromViewDef, matchesVisibility, isInformationField, isMarkdownField, fieldReadonly, isLockable, documentActions, actionCaption, objectArrayDefinition, resolveObjectArrayItem } from './field_contract.mjs';
import { prepareMarkdownFields,prepareFieldComponents,mountMarkdownField } from './markdown_field.mjs';
import { startQuickDive,startTreasureExplore } from './quick_dive.mjs';
// ONE Generic Editor. Every option tab sends a different Studio ViewDef + JSON.
const root = document;
const qs = new URLSearchParams(location.search);
const token = qs.get('token');
// Initial document only; the existing editor/save paths do not await diagnostics.
const startup = qs.get('startup_trace')==='1'?{module_ms:performance.now()}:null;
function reportStartup(kind,metrics){
  void api('/api/diagnostics/startup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,metrics})}).catch(()=>{});
}
// Per-document presentation preferences supplied by the native host, never DataJSON.
const editorHeights=new Map();
let propertiesCollapsed=false;try{propertiesCollapsed=JSON.parse(qs.get('editor_heights')||'{}').propertiesCollapsed===true;}catch{}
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
 {key:"topics",type:"list",editor:"tags"},
 {key:"author",type:"text",editor:"text"},
 {key:"created_at",type:"date",editor:"date"},
 {key:"updated_at",type:"date",editor:"date"},
 {key:"type",type:"text",editor:"select",choices:["tech","idea"],defaultValue:"tech"},
 {key:"actions",type:"list",editor:"combo",choices:[]},
 {key:"image_root",type:"text",editor:"combo",choices:[]},
 {key:"image_storage_mode",type:"text",editor:"combo",choices:["folder","hash"],defaultValue:"hash"},
 {key:"image_storage_id",type:"text",editor:"combo",allowCustom:true,choices:["%title%",""]},
 {key:"published",type:"boolean",editor:"checkbox"},
 // 「更新履歴つけてね」申請: true の文書だけ、保存時に共通方式で
 // 更新履歴表へ行が追加される (update_history.mjs)。update_note は
 // 履歴の Note 列への任意の備考で、変更理由の義務ではない。
 {key:"update_history",type:"boolean",editor:"checkbox"},
 {key:"update_note",type:"text",editor:"text"}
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
const childEditors=[];
let childSequence=0;
class GenericEditor {
  constructor({fieldsHost=el('fields'),statusHost=el('status'),child=false}={}){this.fieldsHost=fieldsHost;this.statusHost=statusHost;this.child=child;this.fieldPrefix=child?'child_'+(++childSequence)+'_field_':'field_';this.id=null;this.original=null;this.revision=null;this.dirty=false;this.inputs=new Map();this.helpFields=[];this.loading=false;this.saving=false;this.changeVersion=0;this.running=false;this.actionRequest=null;this.actionStage='idle';this.actionSequence=0;this.canSave=true;this.locked=true;this.actionButtons=[];this.actionPropertySnapshot=null;this.actionEditVersion=null;}
  // Notices go through the one common component (憲法25条): warn/error as a
  // MessageToast that closes itself, the status badge as a transient line
  // that returns to its default text. sticky is for major notices only.
  statusDefaultText(){return this.dirty?'未保存の変更があります':this.child?'':'準備OK';}
  status(text,bad=false,options={}) {
    const kind=options.kind||(bad?'error':window.FRBMessageToast?.classify(text)||'info');
    this.statusHost.textContent=text; this.statusHost.title=text;
    this.statusHost.classList.remove('error');
    this.statusHost.setAttribute('role',kind==='error'||kind==='warn'?'alert':'status');
    if(text.trim()&&(kind==='warn'||kind==='error'||options.toast===true))
      window.FRBMessageToast?.show(text,{...options,kind});
    clearTimeout(this.statusTimer);
    if(!options.sticky)this.statusTimer=setTimeout(()=>{
      if(this.statusHost.textContent===text){
        const fallback=this.statusDefaultText();
        this.statusHost.textContent=fallback; this.statusHost.title=fallback;
        this.statusHost.setAttribute('role','status');
      }
    },window.FRBMessageToast?.durationFor('info',options.duration)??4200);
  }
  imagePending(){return [...this.inputs.values()].some(a=>a.component?._imagePending);}
  async open(id,metrics=null) {
    if(childEditors.length||this.loading||this.saving||this.running||this.imagePending())return;
    if(this.dirty && !confirm(this.documentMode?'未保存の編集内容を破棄して文書を再読み込みしますか？':'未保存の編集内容を破棄して設定を切り替えますか？'))return;
    this.loading=true;
    try{
      this.status('読み込み中…',false,{sticky:true});
      let started=metrics?performance.now():0;
      const doc=await api(`/api/compose?id=${encodeURIComponent(id)}`);
      if(metrics)metrics.compose_ms=performance.now()-started;
      this.documentMode=doc.mode==='document';
      this.viewDefs=doc.viewDefs;
      started=metrics?performance.now():0;
      this.imageConfig=this.documentMode?await api("/api/images/config"):null;
      if(metrics&&this.documentMode)metrics.image_config_ms=performance.now()-started;
      this.registeredActions=doc.viewDef.registered_actions||[];this.actionDefinitions=doc.viewDef;
      if(this.documentMode)editorHeights.clear(); // automatic layout supersedes legacy manual preferences
      root.documentElement.dataset.editorMode=this.documentMode?'document':'options';
      if(this.documentMode){root.querySelector('header h1').textContent='FRB Forger';this.showSaveFormat(doc);el('option-buttons').hidden=true;el('save').textContent='保存';}
      const fields=fieldsFromViewDef(doc.viewDef);
      await this.loadValidationRegistry();await this.loadFormatDefinitions();await this.loadAssetDefinitions(doc.edited);await this.loadViewDefinitions();
      // A Markdown document has no separate title control. Keep legacy DataJSON title bytes through gather, not as a second title authority.
      this.legacyTitleField=this.documentMode&&fields.some(f=>f.field==='body'&&isMarkdownField(f))?fields.find(f=>f.field==='title'&&f.type==='text'&&!isLockable(f)):null;
      const visibleFields=fields.filter(f=>f!==this.legacyTitleField);
      root.documentElement.dataset.documentLayout=this.documentMode&&visibleFields.length===1&&visibleFields[0].field==='body'&&isMarkdownField(visibleFields[0])?'single-body':'fields';
      if(metrics)metrics.field_count=visibleFields.length;
      if(fields.some(f=>isMarkdownField(f))){
        started=metrics?performance.now():0;
        await prepareMarkdownFields((endpoint,params={},options)=>api('/api/data/'+endpoint+'?'+new URLSearchParams(params),options),metrics);
        if(metrics)metrics.assets_wait_ms=performance.now()-started;
      }else await prepareFieldComponents();
      started=metrics?performance.now():0;
      for(const adapter of this.inputs.values()){adapter.captureHeight?.();adapter.destroy?.();}
      this.componentBindings=doc.pathBindings;this.componentDraft=new Map();this.componentListeners=new Map();this.fieldDefinitionUpdates={};this.viewDefEditable=doc.viewDefEditable===true;
      this.documentLayout=doc.documentLayout;this.itemDefinitions=doc.itemDefinitions??null;this.id=id;this.original=doc.edited;this.revision=doc.revision;this.dirty=false;
      this.inputs.clear();this.helpFields=[];this.actionButtons=[];this.fieldsHost.replaceChildren();this.fieldsHost.classList.toggle('frb-layout-flow',!!this.documentMode);el('form-title').textContent=doc.caption+(this.documentMode?'':'の設定');
      for(const field of visibleFields)this.buildField(field,atPath(doc.edited,field.field),metrics);
      if(metrics)metrics.fields_build_ms=performance.now()-started;
      started=metrics?performance.now():0;
      this.configureActions(doc.viewDef);
      this.refreshConditionalVisibility();
      el('option-buttons').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.id===id));
      const hasUser=Object.keys(doc.edited).some(()=>true) && doc.revision!=='missing';
      el('ownership').textContent=this.documentMode?'DataJSON':hasUser?'User設定あり／保存で再確定':'System標準値を表示中（まだUser保存なし）';
      this.status(doc.layoutWarning|| (this.documentMode?'文書を読み込みました':'設定を読み込みました'));
      if(metrics){metrics.finalize_ms=performance.now()-started;metrics.success=1;}
    }catch(error){this.status(error.message,true);}
    finally{this.loading=false;if(metrics?.success===1)metrics.ready_ms=performance.now();}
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
    if(this.child||!this.documentMode)return;
    const props=this.documentProperties();
    const selected=Array.isArray(props.actions)?props.actions:[];
    const legacy=documentActions(this.actionDefinitions||{});
    const active=[...legacy,...this.registeredActions.filter(a=>selected.includes(a.id)&&a.button!==false&&!legacy.some(x=>x.id===a.id))];
    const footer=el('save').closest('footer');
    if(this.actionButtons.map(x=>x.action.id).join('\0')!==active.map(x=>x.id).join('\0')){
      for(const {button} of this.actionButtons)button.remove();this.actionButtons=[];
      for(const a of active){const b=root.createElement('button');b.type='button';b.className='forge-action';b.disabled=this.running||!a.enabled;b.dataset.enabled=String(a.enabled);b.onclick=()=>this.runAction(a.id);footer.append(b);this.actionButtons.push({action:a,button:b});}
    }
    for(const {action,button} of this.actionButtons)button.textContent=actionCaption(action,key=>Object.hasOwn(props,key)?props[key]:undefined);
  }
  buildField(field,value,metrics=null) {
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
      const previous=this.fieldsHost.lastElementChild;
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
      this.fieldsHost.appendChild(wrap);
      return;
    }
    const label=root.createElement('label');label.textContent=field.caption||field.field;
    const isBody=!this.child&&this.documentMode&&field.field==='body'&&isMarkdownField(field);if(isBody){wrap.classList.add('forge-document-body');label.classList.add('forge-visually-hidden');}
    const changed=()=>{this.changeVersion++;this.dirty=true;this.status('未保存の変更があります');this.refreshConditionalVisibility();};
    if(isMarkdownField(field)){
      wrap.append(label);this.fieldsHost.append(wrap);const started=metrics?performance.now():0;const adapter=mountMarkdownField({field,value,wrap,fieldComponentHost:isBody&&this.componentBindings?this.createComponentHost(changed):null,documentLayout:isBody?this.documentLayout:undefined,onChange:changed,startupMetrics:metrics,propertyDefinitions:this.documentMode?[...forgerProperties.map(d=>d.key==='actions'?{...d,choices:this.registeredActions.map(a=>a.id)}:d.key==='image_root'?{...d,choices:Object.keys(this.imageConfig.image_roots||{}).map(k=>'%'+k+'%'),defaultValue:this.imageConfig.default_image_root?'%'+this.imageConfig.default_image_root+'%':''}:d.key==='image_storage_id'?{...d,choices:[...new Set([...d.choices,...Object.keys(this.imageConfig.variables||{}).map(k=>'%'+k+'%')])]}:d),...([...this.registeredActions.flatMap(a=>a.propertyDefinitions||[]),...(field.propertyDefinitions||[])].filter((d,i,all)=>!forgerProperties.some(p=>p.key===d.key)&&all.findIndex(x=>x.key===d.key)===i))]:field.propertyDefinitions,autoHeight:this.documentMode,allowAddProperties:isBody,propertiesCollapsed:isBody?propertiesCollapsed:false,onPropertiesFold:isBody?value=>{propertiesCollapsed=value;}:null,template:this.documentMode?{config:this.imageConfig,request:api,onError:message=>this.status(message,true)}:null});
      if(metrics)metrics.markdown_field_ms=(metrics.markdown_field_ms||0)+performance.now()-started;
      this.inputs.set(field.field,{...adapter,field,wrap});return;
    }
    const strategy=globalThis.FRBFieldRegistry?.get(field.type);
    if(strategy&&(!strategy.handlesField||strategy.handlesField(field))){
      this.fieldsHost.append(wrap);
      const K=globalThis.FRBFieldRegistry,editable=!this.child&&this.documentMode&&this.viewDefEditable&&!fieldReadonly(field);
      const adapter=strategy.mount(wrap,{spec:field,value,id:this.fieldPrefix+field.field.replace(/\W/g,'_'),readOnly:fieldReadonly(field),provider:this.pathProvider(),checkValue:this.validationPort(field,strategy),itemDefinition:this.itemDefinitionFor(field,strategy),formatDefinitions:this.formatDefinitions??null,assetDefinitions:this.assetDefinitions??null,runAction:!this.child&&this.documentMode?(id,onDone)=>this.runAction(id,onDone):undefined,onChange:changed,onError:message=>this.status(message,true),
        onSettings:(spec,update)=>K.settings(spec,{scope:'form',path:field.field,readOnly:!editable,itemDefinitions:this.itemDefinitionIds(),apply:next=>{
          if(!editable||!wrap.isConnected)return;
          const patch={};for(const k of strategy.configKeys)if(JSON.stringify(next[k])!==JSON.stringify(field[k]))patch[k]=next[k]??null;
          if(!Object.keys(patch).length)return;
          this.fieldDefinitionUpdates[field.field]={...this.fieldDefinitionUpdates[field.field],...patch};Object.assign(field,next);for(const k of strategy.configKeys)if(!Object.hasOwn(next,k))delete field[k];update(field);changed();
        },onError:message=>this.status(message,true)})});
      if(!this.child&&this.documentMode&&globalThis.FRBComponentLayoutManager){
        this.fieldsHost.classList.add('frb-layout-flow');
        const layout=globalThis.FRBComponentLayoutManager.bind(wrap,{spec:field,commonViewDefs:this.viewDefinitions??null,sizeDefinitions:this.sizeDefinitions??null,defaultSize:strategy.layout?.defaultSize,resizable:strategy.layout?.resizable,readOnly:fieldReadonly(field)||!editable,
          onLayout:patch=>{
            if(!editable||!wrap.isConnected)return;
            const next={...field};for(const [k,v] of Object.entries(patch)){if(v===null)delete next[k];else next[k]=v;}
            const diff={};for(const k of strategy.configKeys)if(JSON.stringify(next[k])!==JSON.stringify(field[k]))diff[k]=next[k]??null;
            if(!Object.keys(diff).length)return;
            this.fieldDefinitionUpdates[field.field]={...this.fieldDefinitionUpdates[field.field],...diff};
            Object.assign(field,next);for(const k of strategy.configKeys)if(!Object.hasOwn(next,k))delete field[k];
            layout.refresh(field);changed();
          }});
        adapter.layout=layout;
      }
      this.inputs.set(field.field,{...adapter,field,wrap});return;
    }
    if(field.type==='objectArray'){
      wrap.append(label);this.fieldsHost.append(wrap);this.inputs.set(field.field,{...this.mountObjectArray(field,wrap,value,changed),field,wrap});return;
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
    input.id=this.fieldPrefix+field.field.replace(/\W/g,'_');if(field.edit?.required===true)input.required=true;label.htmlFor=input.id;
    input.addEventListener('input',changed);
    input.addEventListener('change',()=>this.refreshConditionalVisibility());
    this.inputs.set(field.field,{input,field,wrap,setReadOnly,getValue:()=>input.value,checkValidity:()=>input.checkValidity()});wrap.append(label,input);this.fieldsHost.appendChild(wrap);
  }
  // Only projects and selects rows. All item editing is delegated to Forger.
  mountObjectArray(field,wrap,value,changed){
    const spec=objectArrayDefinition(field,this.viewDefs);if(!Array.isArray(value))throw Error(field.field+': 配列が必要です');
    let rows=structuredClone(value), selected=-1, readOnly=fieldReadonly(field);
    const host=root.createElement('div');host.className='ge-object-array';host.id=this.fieldPrefix+field.field.replace(/\W/g,'_');
    const controls=root.createElement('div');controls.className='ge-array-controls';const count=root.createElement('span');count.className='ge-array-count';
    const button=(caption,action)=>{const b=root.createElement('button');b.type='button';b.textContent=caption;b.onclick=action;controls.append(b);return b;};
    const commit=(next,index)=>{rows=next;selected=index;render();changed();};
    const canEdit=()=>!readOnly&&!this.saving&&!this.running&&!this.loading;
    const openItem=(index)=>{if(!canEdit()||(index<0&&spec.newItem===undefined))return;
      const data=index<0?spec.newItem:rows[index];let item;
      try{item=resolveObjectArrayItem(spec,data,this.viewDefs);}catch(e){this.status(e.message,true);return;}
      this.openObjectEditor(item,data,result=>{
      if(index>=0&&JSON.stringify(rows[index])===JSON.stringify(result))return;
      const next=structuredClone(rows);if(index<0)next.push(result);else next[index]=result;commit(next,index<0?next.length-1:index);
    });};
    const add=button('＋ 新規追加',()=>openItem(-1));if(spec.newItem===undefined)add.title='新規Objectの生成方式は未定義です';const edit=button('編集',()=>{if(selected>=0)openItem(selected);});
    const del=button('削除',()=>{if(!canEdit()||selected<0)return;const next=structuredClone(rows);next.splice(selected,1);commit(next,Math.min(selected,next.length-1));});
    const move=delta=>{if(!canEdit()||selected<0||selected+delta<0||selected+delta>=rows.length)return;const next=structuredClone(rows);[next[selected],next[selected+delta]]=[next[selected+delta],next[selected]];commit(next,selected+delta);};
    const up=button('↑',()=>move(-1)),down=button('↓',()=>move(1));up.title='上へ';down.title='下へ';controls.append(count);
    const scroll=root.createElement('div');scroll.className='ge-array-scroll';const table=root.createElement('table');table.className='ge-array-grid';const head=table.createTHead().insertRow(),body=table.createTBody();
    for(const col of spec.columns){const th=root.createElement('th');th.scope='col';th.textContent=col.caption||col.field;head.append(th);}
    scroll.append(table);host.append(controls,scroll);wrap.append(host);
    const update=()=>{add.disabled=readOnly||spec.newItem===undefined;edit.disabled=del.disabled=readOnly||selected<0;up.disabled=readOnly||selected<=0;down.disabled=readOnly||selected<0||selected>=rows.length-1;count.textContent=rows.length+' 件';};
    const choose=i=>{selected=i;for(const [j,tr] of [...body.rows].entries()){tr.setAttribute('aria-selected',String(j===i));tr.tabIndex=j===i?0:-1;}update();};
    function cellText(v){return v==null?'':typeof v==='object'?JSON.stringify(v):String(v);}
    function render(){body.replaceChildren();for(const [i,row] of rows.entries()){const tr=body.insertRow();tr.tabIndex=i===selected||(selected<0&&i===0)?0:-1;tr.setAttribute('aria-selected',String(i===selected));tr.onclick=()=>choose(i);tr.ondblclick=()=>openItem(i);tr.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openItem(i);}else if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const j=Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowUp'?-1:1)));choose(j);body.rows[j].focus();}};for(const col of spec.columns){const td=tr.insertCell();td.textContent=cellText(atPath(row,col.field));td.title=td.textContent;}}update();}
    render();return {input:host,getValue:()=>structuredClone(rows),checkValidity:()=>true,setReadOnly:v=>{readOnly=v;update();}};
  }
  // In-memory child session. Reuse the very same field renderer and gather path.
  // OK returns a new Object; Cancel never mutates the caller. No child file I/O.
  openObjectEditor(spec,data,onResult){
    if(childEditors.length>=6){this.status('子Forgerの最大深さは6です',true);return;}
    const dialog=root.createElement('dialog');dialog.className='ge-child-forger';dialog.setAttribute('aria-label','FRB Forger 子エディター');
    const heading=root.createElement('div');heading.className='ge-child-heading';const title=root.createElement('strong');title.textContent='FRB Forger — '+(spec.viewDef.app?.name||'Object Editor');const status=root.createElement('span');status.className='ge-child-status';status.setAttribute('role','status');heading.append(title,status);
    const fieldsHost=root.createElement('div');fieldsHost.className='ge-child-fields';const footer=root.createElement('div');footer.className='ge-child-footer';const cancel=root.createElement('button'),ok=root.createElement('button');cancel.type=ok.type='button';cancel.textContent='Cancel';ok.textContent='OK';ok.className='primary';footer.append(cancel,ok);dialog.append(heading,fieldsHost,footer);root.body.append(dialog);
    const child=new GenericEditor({fieldsHost,statusHost:status,child:true});child.original=structuredClone(data);child.viewDefs=this.viewDefs;child.documentMode=true;child.imageConfig=this.imageConfig;child.registeredActions=[];
    const finish=()=>{if(childEditors.at(-1)?.child!==child)return;childEditors.pop();for(const a of child.inputs.values())a.destroy?.();dialog.close();dialog.remove();};
    const accept=()=>{if(childEditors.at(-1)?.child!==child)return;try{const edited=child.gather();const result=structuredClone(child.original);for(const [name] of child.inputs)setPath(result,name,atPath(edited,name));onResult(result);finish();}catch(e){child.status(e.message,true);}};
    cancel.onclick=finish;ok.onclick=accept;dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
    childEditors.push({child,accept});
    try{for(const f of spec.fields)child.buildField(f,atPath(child.original,f.field));child.refreshConditionalVisibility();dialog.showModal();}catch(e){finish();this.status(e.message,true);}
  }
  configureActions(def){
    const footer=el('save').closest('footer');
    footer.querySelectorAll('.forge-action,.forge-lock').forEach(b=>b.remove());this.actionButtons=[];
    this.canSave=!this.documentMode||!(def.standard_actions?.save?.visible===false||def.standard_actions?.save?.enabled===false);
    el('save').hidden=this.documentMode&&def.standard_actions?.save?.visible===false;el('save').disabled=!this.canSave;el('save-format').hidden=!this.documentMode||!this.canMarkdown||el('save').hidden;el('save-format').disabled=!this.canSave;el('save-menu').hidden=true;
    if(!this.documentMode)return;
    const fields=[...this.inputs.values()].filter(a=>isLockable(a.field));
    this.locked=fields.some(a=>fieldReadonly(a.field));
    if(fields.length){const b=root.createElement('button');b.type='button';b.className='forge-lock';const update=(apply=true)=>{b.textContent=this.locked?'🔒 ロック解除':'🔓 ロック';if(apply)for(const a of fields)a.setReadOnly?.(this.locked);};b.onclick=()=>{try{if(!this.locked)for(const a of fields)a.commit?.();this.locked=!this.locked;update();}catch(e){this.status(e.message,true);}};footer.insertBefore(b,el('reset'));update(false);}
    for(const a of documentActions(def)){const b=root.createElement('button');b.type='button';b.className='forge-action';b.textContent=a.caption;b.disabled=!a.enabled;b.dataset.enabled=String(a.enabled);if(!a.enabled)b.title='準備中';b.onclick=()=>this.runAction(a.id);footer.append(b);this.actionButtons.push({action:a,button:b});}
  }
  async runAction(id,onDone){
    if(this.running){this.status('処理実行中です');onDone?.({success:false,message:'処理実行中です'});return;}
    if(childEditors.length||this.loading||this.saving||this.imagePending()){this.status('読み込み・保存・画像処理の完了後に実行してください',true);onDone?.({success:false,message:'読み込み・保存・画像処理の完了後に実行してください'});return;}
    this.actionDoneCallback=typeof onDone==='function'?onDone:null;
    this.status('実行準備中…');
    this.running=true;this.actionStage='button.clicked';this.actionSequence++;root.querySelectorAll('.forge-action').forEach(b=>b.disabled=true);
    try{const edited=this.gather();this.actionPropertySnapshot=this.documentProperties();this.actionEditVersion=this.changeVersion;this.actionStage='api.request';const request=await api('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action_id:id,edited,revision:this.revision,documentLayout:this.gatherLayout(),...this.componentPayload(edited)})});
      this.actionRequest=request;this.actionStage='api.accepted';
      // Browser experiment cannot execute native programs. Host claims one request.
      if(!qs.has('native')){this.actionRequest=null;this.finishAction({success:false,message:'Launchから開いて実行してください'});}
    }catch(e){this.finishAction({success:false,message:e.message});this.actionStage='api.failed';}
  }
  async finishAction(result){
    const doneCallback=this.actionDoneCallback;this.actionDoneCallback=null;
    try{doneCallback?.(result);}catch{}
    const before=this.actionPropertySnapshot,editVersion=this.actionEditVersion,action=this.actionRequest?.action;
    this.actionPropertySnapshot=null;this.actionEditVersion=null;this.actionRequest=null;this.actionStage=result.success?'finished':'failed';this.running=false;root.querySelectorAll('.forge-action').forEach(b=>b.disabled=b.dataset.enabled!=='true');
    let message=result.message||'処理終了',bad=!result.success;
    // Only the installed registry can opt in; legacy document Actions keep manual save.
    const autoSave=Boolean(action?.action_ref)&&action.auto_save_property_updates===true;
    if(result.success&&result.property_updates){
      try{
        const component=this.documentPropertyEditor();if(!component||!before)throw Error('文書への書き戻し対象がありません');
        component.commitPendingEdits();const current=this.documentProperties();
        for(const key of Object.keys(result.property_updates))if(!Object.is(current[key],before[key])&&!Object.is(current[key],result.property_updates[key]))throw Error(key+' が処理中に変更されました');
        // Do not persist edits made after the action's approved snapshot.
        const unchanged=this.changeVersion===editVersion;
        component.updateDocumentProperties(result.property_updates);
        this.refreshActionCaptions();
        if(autoSave&&unchanged&&this.format==='json'&&this.canSave&&!this.imagePending()&&!childEditors.length){
          this.status(message+'（文書プロパティ自動保存中…）');
          const saved=await this.save();
          if(saved)this.status(message+'（文書プロパティ・JSONの自動保存完了）'+(this.dirty?'（未保存の変更あり）':''));
          else this.status(message+'（文書プロパティ反映済み・自動保存未完了: '+this.statusHost.textContent+'）',true);
          return;
        }
        if(autoSave){bad=true;message+='（文書プロパティ反映済み・自動保存未完了: '+(!unchanged?'処理中に文書が編集されました':'現在の文書は自動保存できません')+'。保存してください）';}
        else message+='（文書プロパティ反映済み・保存してください）';
      }catch(e){bad=true;message+='（書き戻し未完了: '+e.message+' / '+JSON.stringify(result.property_updates)+'）';}
    }
    this.refreshActionCaptions();this.status(message,bad);
  }
  pathProvider(){return window.FRBKeyboarderExWeb.filesystemProvider(request=>api('/api/files/path-picker',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)}));}
  // The host supplies the Validation Type Registry asset; components never
  // read external files themselves (憲法20条). Acquisition route is the
  // Studio static asset path; failure leaves the registry null and checks
  // report UNRESOLVED instead of silently passing (unverified on Windows).
  async loadValidationRegistry(){
    if(this.validationRegistry!==undefined)return this.validationRegistry;
    try{
      const response=await fetch('/frb-named-assets/studio.validation_type.registry',{headers:{'X-FRB-Option-Token':token}});
      if(!response.ok)throw Error('HTTP '+response.status);
      this.validationRegistry=await response.json();
    }catch{this.validationRegistry=null;}
    globalThis.FRBValidationTypeRegistry=this.validationRegistry;
    return this.validationRegistry;
  }
  // The host supplies the format definition assets (表示形式定義資産,
  // FRB_Launch/FRB_Assets/format_definitions) the same way; components
  // receive the resolved table through mount and never read files
  // themselves (憲法20条). Failure leaves it null and values display raw.
  async loadFormatDefinitions(){
    if(this.formatDefinitions!==undefined)return this.formatDefinitions;
    try{
      const response=await fetch('/frb-named-assets/studio.format.registry',{headers:{'X-FRB-Option-Token':token}});
      if(!response.ok)throw Error('HTTP '+response.status);
      this.formatDefinitions=await response.json();
    }catch{this.formatDefinitions=null;}
    globalThis.FRBFormatDefinitions=this.formatDefinitions;
    return this.formatDefinitions;
  }
  // The host supplies the asset named by the document's asset_file the
  // same way (approval documents: format definitions, constitution...).
  // The resolution platform knows the physical place under FRB_Assets;
  // components receive the asset through mount and never read files.
  // Common ViewDef / ViewSizeDef are named assets; the host resolves and
  // supplies them, components and the layout manager never read files.
  async loadViewDefinitions(){
    if(this.viewDefinitions!==undefined)return this.viewDefinitions;
    const load=async id=>{try{const r=await fetch('/frb-named-assets/'+id,{headers:{'X-FRB-Option-Token':token}});return r.ok?await r.json():null;}catch{return null;}};
    const [sizes,person]=await Promise.all([load('common.view.size.standard'),load('common.person.view')]);
    this.sizeDefinitions=sizes;this.viewDefinitions=[person].filter(Boolean);
    return this.viewDefinitions;
  }
  async loadAssetDefinitions(edited){
    this.assetDefinitions=null;
    const name=edited?.asset_file;
    if(typeof name!=='string'||!name||name.includes('..')||/^[a-z]+:/i.test(name))return null;
    try{
      const response=await fetch('/frb-assets/'+name,{headers:{'X-FRB-Option-Token':token}});
      if(!response.ok)throw Error('HTTP '+response.status);
      this.assetDefinitions=await response.json();
    }catch{this.assetDefinitions=null;}
    return this.assetDefinitions;
  }
  // Verification port for mount: resolve once from the item definition
  // (項目定義資産), then synchronous checkValue(value) at KEYPRESS time.
  validationPort(spec,strategy,fieldPath){
    if(!globalThis.FRBLogosSingleItemCheck)return undefined;
    // Item definition referenced by the property definition values
    // (プロパティ定義値の item_definition). Document-local definitions are
    // supplied by this host from the document JSON; the component never
    // looks anything up itself (憲法20条).
    // Legacy number fields declare range as edit.min/max/step instead of an
    // item definition; translate that declaration for the check port so
    // KEYPRESS judgement matches the save-time options_core judgement.
    // An item definition, when present, stays the authority.
    const checkSpec=!spec?.item_definition&&spec?.edit&&(spec.edit.min!=null||spec.edit.max!=null||Number.isInteger(spec.edit.step))
      ?{...spec,validation_type:spec.validation_type??(Number.isInteger(spec.edit.step)?'studio.integer.signed':undefined),
        constraint_overrides:{...(spec.edit.min!=null?{minimum:{value:spec.edit.min,inclusive:true}}:{}),
          ...(spec.edit.max!=null?{maximum:{value:spec.edit.max,inclusive:true}}:{}),
          ...(spec.constraint_overrides??{})}}
      :spec;
    const {resolved,definition}=globalThis.FRBLogosSingleItemCheck.itemDefinitionFor({
      spec:checkSpec,documentItemDefinitions:this.itemDefinitions,
      defaultValidationType:strategy?.defaultValidationType,
      defaultConstraintOverrides:strategy?.defaultConstraintOverrides,fieldPath});
    if(!definition||!definition.validation_type){
      const reason=resolved.status==='NOT_FOUND'?'ITEM_DEFINITION_NOT_FOUND':'ITEM_DEFINITION_UNRESOLVED';
      const unresolved=()=>({outcome:'UNRESOLVED',reason_code:reason,violations:[{code:reason,constraint:''}]});
      unresolved.final=unresolved;return unresolved;
    }
    return globalThis.FRBLogosSingleItemCheck.create({
      itemDefinition:definition,registry:this.validationRegistry??null}).checkValue;
  }
  itemDefinitionIds(){return this.itemDefinitions&&typeof this.itemDefinitions==='object'?Object.keys(this.itemDefinitions):[];}
  // The resolved item definition itself (display names, initial value),
  // handed over by this host; the component never looks it up (憲法20条).
  itemDefinitionFor(spec,strategy,fieldPath){
    if(!globalThis.FRBLogosSingleItemCheck)return undefined;
    return globalThis.FRBLogosSingleItemCheck.itemDefinitionFor({
      spec,documentItemDefinitions:this.itemDefinitions,
      defaultValidationType:strategy?.defaultValidationType,
      defaultConstraintOverrides:strategy?.defaultConstraintOverrides,fieldPath}).definition??undefined;
  }
  createComponentHost(changed){
    const K=globalThis.FRBFieldRegistry;
    return {provider:this.pathProvider(),onError:message=>this.status(message,true),
      validationRegistry:this.validationRegistry??null,formatDefinitions:this.formatDefinitions??null,assetDefinitions:this.assetDefinitions??null,viewDefinitions:this.viewDefinitions??null,sizeDefinitions:this.sizeDefinitions??null,
      checkValueFor:(spec,path)=>this.validationPort(spec,K.get(spec?.type),path),
      itemDefinitionFor:(spec,path)=>this.itemDefinitionFor(spec,K.get(spec?.type),path),itemDefinitions:this.itemDefinitionIds(),
      read:(path,kind)=>{K.assertTarget(this.componentBindings,path,kind);return this.componentDraft.has(path)?this.componentDraft.get(path):Object.hasOwn(this.componentBindings.values,path)?this.componentBindings.values[path]:undefined;},
      write:(path,value,kind)=>{K.assertTarget(this.componentBindings,path,kind);this.componentDraft.set(path,value);for(const fn of this.componentListeners.get(path)||[])fn(value);changed();},
      subscribe:(path,fn)=>{if(!this.componentListeners.has(path))this.componentListeners.set(path,new Set());const set=this.componentListeners.get(path);set.add(fn);return ()=>set.delete(fn);},
      check:(path,kind)=>K.assertTarget(this.componentBindings,path,kind),
      nextField:(body,base,kind)=>{const paths=K.scan(body).filter(x=>x.spec).map(x=>K.binding(x.spec));let i=1;while(true){const key=i===1?base:base+'_'+i;try{K.assertTarget(this.componentBindings,key,kind);if(!paths.some(p=>K.overlaps(p,key))&&!Object.hasOwn(this.componentBindings.values,key))return key;}catch{}i++;}}
    };
  }
  componentPayload(edited){
    if(!this.documentMode)return {};
    const payload={};
    if(this.componentBindings&&this.componentDraft&&typeof edited.body==='string'){
      const K=globalThis.FRBFieldRegistry,values={};
      const definitions=K.declarations(edited.body),active=[...definitions.keys()];
      for(const path of active){
        try{K.assertTarget(this.componentBindings,path,definitions.get(path).strategy.valueKind);}catch{continue;}
        if(active.some(p=>p!==path&&K.overlaps(p,path)))throw Error('コンポーネントのデータソースが親子で重複しています: '+path);
        if(this.componentDraft.has(path))values[path]=this.componentDraft.get(path);
        else if(!Object.hasOwn(this.componentBindings.values,path))values[path]=definitions.get(path).strategy.emptyValue;
      }
      if(Object.keys(values).length)payload.componentValues=values;
    }
    if(Object.keys(this.fieldDefinitionUpdates||{}).length)payload.fieldDefinitionUpdates=this.fieldDefinitionUpdates;
    return payload;
  }
  gather() {
    const edited={};
    if(this.legacyTitleField)setPath(edited,'title',atPath(this.original,'title'));
    for(const adapter of this.inputs.values())adapter.commit?.();
    for(const [fieldName,{getValue,checkValidity,field}] of this.inputs){
      if(!checkValidity())throw new Error(`${field.caption||field.field}: 入力値を確認してください`);
      let value=getValue();
      if(field.edit?.required===true&&typeof value==='string'&&!value.trim())throw Error(`${field.caption||field.field}: 必須入力です`);
      if(field.type==='boolean')value=typeof value==='boolean'?value:value==='true';
      else if(field.type==='number') {if(typeof value==='string'){if(!value.trim())throw new Error(`${field.caption||field.field}: 数値が必要です`);value=Number(value);}else if(typeof value!=='number'||!Number.isFinite(value))throw new Error(`${field.caption||field.field}: 数値が必要です`);}
      else if(field.type==='stringArray')value=value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
      setPath(edited,fieldName,value);
    }
    return edited;
  }
  gatherLayout(){return this.documentPropertyEditor()?.getDocumentLayout?.();}
  showSaveFormat(doc){
    this.format=doc.format||(doc.imported?'md':'json');this.canMarkdown=doc.canMarkdown;
    root.querySelector('.explain').textContent=this.format==='md'?'Markdown文書を編集します。':'ViewDefで公開された項目を元のJSONへ保存します。';
    el('file-notice').textContent=this.format==='md'?'Markdown形式（.md）で保存':'Forger形式（.json）で保存';
  }
  confirmSave(c,format){
    return new Promise(resolve=>{
      const dialog=root.createElement('dialog');dialog.className='forge-save-confirm';dialog.setAttribute('aria-label','保存内容の確認');
      const h=root.createElement('h2');h.textContent=c.warnings.length?'書式・情報の劣化確認':'上書き確認';
      const info=root.createElement('p');info.textContent=c.target+' に保存します。'+(c.overwrite?' 同名ファイルが存在するため上書きします。':'');
      const details=root.createElement('div');details.className='forge-save-details';
      if(c.warnings.length){const intro=root.createElement('p');intro.textContent='以下の書式・情報が変化または失われます。';details.append(intro);const list=root.createElement('ul');for(const w of c.warnings){const li=root.createElement('li');li.textContent=(w.line?'行 '+w.line+': ':'')+w.message;list.append(li);}details.append(list);}
      const buttons=root.createElement('div');buttons.className='forge-save-confirm-buttons';
      const finish=value=>{dialog.close();dialog.remove();resolve(value);};
      const button=(label,value)=>{const b=root.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>finish(value);buttons.append(b);return b;};
      const cancel=button('キャンセル','cancel');button(format==='md'?'Markdown形式で保存する':'Forger形式で上書き保存する','accept');
      if(format==='md'&&c.warnings.length)button('Forger形式で保存する','json').className='primary';
      dialog.append(h,info,details,buttons);root.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();finish('cancel');});dialog.showModal();cancel.focus();
    });
  }
  async save(format=this.format) {
    if(childEditors.length||!this.id||this.loading||this.saving||this.running||!this.canSave||this.imagePending())return false;
    this.saving=true;el('save').disabled=true;el('save-format').disabled=true;el('save-menu').hidden=true;
    try {
      const edited=this.gather();const version=this.changeVersion;
      const payload={edited,revision:this.revision,...(this.documentMode?{format,documentLayout:this.gatherLayout(),...this.componentPayload(edited)}:{})};
      const send=()=>api(`/api/save?id=${encodeURIComponent(this.id)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      // Prevent edits between preview, confirmation and write.
      this.fieldsHost.inert=true;
      let doc=await send();
      while(doc.confirmation){
        const c=doc.confirmation;
        const choice=await this.confirmSave(c,payload.format);
        if(choice==='cancel'){this.status('保存をキャンセルしました');return false;}
        if(choice==='json'){payload.format='json';delete payload.confirmation;}
        else payload.confirmation=c.token;
        doc=await send();
        if(doc.confirmation&&payload.confirmation)throw Error('確認後に保存条件が変更されました');
      }
      const refresh=this.documentMode&&(doc.format!==this.format||doc.edited.body!==edited.body);
      this.revision=doc.revision;this.original=doc.edited;this.dirty=this.changeVersion!==version;
      if(!this.dirty){this.componentBindings=doc.pathBindings;this.componentDraft?.clear();this.fieldDefinitionUpdates={};for(const [key,listeners] of this.componentListeners||[])for(const fn of listeners)fn(this.componentBindings&&Object.hasOwn(this.componentBindings.values,key)?this.componentBindings.values[key]:'');}
      if(this.documentMode){el('form-title').textContent=doc.caption;this.showSaveFormat(doc);}
      if(refresh&&!this.dirty){this.saving=false;await this.open(this.id);this.saving=true;}
      if(this.documentMode&&!this.dirty)for(const adapter of this.inputs.values())globalThis.FRBFieldRegistry?.get(adapter.field.type)&&adapter.setValue?.(atPath(doc.edited,adapter.field.field));
      el('ownership').textContent=this.documentMode?'DataJSON 保存済み':'User設定として保存済み';this.status(this.dirty?'保存後に未保存の変更があります':this.documentMode?'保存しました。':'保存しました。設定値はUser責任で保持されます。');
      return true;
    }catch(err){this.status(err.message,true);return false;}
    finally{this.fieldsHost.inert=false;this.saving=false;el('save').disabled=!this.canSave;el('save-format').disabled=!this.canSave;}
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
window.frbEditorCloseState=()=>{if(childEditors.length)return {dirty:editor.dirty,saving:true,editorHeights:{}};if(!editor.id&&!editor.loading)return null;try{if(editor.id&&!editor.loading&&!editor.saving){const current=editor.gather();if(JSON.stringify(current)!==JSON.stringify(editor.original))editor.dirty=true;}}catch{editor.dirty=true;}for(const adapter of editor.inputs.values())adapter.captureHeight?.();return {dirty:editor.dirty,saving:editor.saving||editor.running||editor.loading||editor.imagePending(),editorHeights:{...Object.fromEntries(editorHeights),...(editor.documentMode?{propertiesCollapsed}:{})}};};
// Single save entry point for toolbar, browser and Qt host.
window.frbEditorSave=()=>{if(childEditors.length){childEditors.at(-1).accept();return;}void editor.save();};
// Native shortcut routes only to the active document's visible Markdown field.
window.frbEditorFind=()=>{const owner=childEditors.at(-1)?.child||editor;const active=root.activeElement;const candidates=[...owner.inputs.values()].filter(a=>a.component?.openFind&&a.input?.getClientRects().length);const target=candidates.find(a=>a.component.ownsFocus(active))||candidates.find(a=>a.field.field==='body')||candidates[0];if(!target)return false;if(root.querySelector('dialog[open]:not(.ge-child-forger)'))return false;target.component.openFind();return true;};
root.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='f'&&!event.target.closest?.('.frb-markdown-editor')&&window.frbEditorFind()){event.preventDefault();event.stopPropagation();return;}if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopPropagation();if(!event.repeat)window.frbEditorSave();}},true);
el('save').addEventListener('click',window.frbEditorSave);
function positionSaveMenu(){
  const menu=el('save-menu');if(menu.hidden)return;
  menu.style.right='0px';
  const rect=menu.getBoundingClientRect(),bounds=menu.closest('main').getBoundingClientRect();
  // Keep the menu in the document panel even when footer actions wrap.
  const left=Math.max(0,bounds.left)+4,right=Math.min(window.innerWidth,bounds.right)-4;
  const shift=Math.min(Math.max(0,left-rect.left),Math.max(0,right-rect.right));
  if(shift)menu.style.right=`${-shift}px`;
}
el('save-format').onclick=()=>{const menu=el('save-menu');menu.hidden=!menu.hidden;el('save-format').setAttribute('aria-expanded',String(!menu.hidden));positionSaveMenu();};
window.addEventListener('resize',positionSaveMenu);
for(const b of el('save-menu').querySelectorAll('button'))b.onclick=()=>{el('save-menu').hidden=true;el('save-format').setAttribute('aria-expanded','false');void editor.save(b.dataset.format);};
root.addEventListener('click',e=>{if(!e.target.closest('#save-format,#save-menu')){el('save-menu').hidden=true;el('save-format').setAttribute('aria-expanded','false');}});
root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('save-menu').hidden){el('save-menu').hidden=true;el('save-format').setAttribute('aria-expanded','false');el('save-format').focus();}});
el('reset').addEventListener('click',()=>editor.id&&editor.open(editor.id));
window.addEventListener('beforeunload',event=>{if(editor.dirty||childEditors.length){event.preventDefault();event.returnValue='';}});
(async()=>{
  try{
    if(!token)throw new Error('起動トークンがありません');
    if(qs.get('quick_dive')==='1'){await startQuickDive(api);return;}
    if(qs.get('treasure_explore')==='1'){await startTreasureExplore(api);return;}
    const started=startup?performance.now():0;
    const catalog=await api('/api/options');
    if(startup)startup.catalog_ms=performance.now()-started;
    for(const option of catalog){
      const button=root.createElement('button');button.type='button';button.textContent=option.caption;button.dataset.id=option.id;
      button.addEventListener('click',()=>editor.open(option.id));el('option-buttons').appendChild(button);
    }
    if(catalog.length)await editor.open(catalog[0].id,startup);
  }catch(error){editor.status(error.message,true);}
  finally{
    if(startup&&!qs.has('quick_dive')&&!qs.has('treasure_explore')){
      startup.success=startup.success||0;
      startup.finished_ms=performance.now();
      startup.visible_at_ready=document.visibilityState==='visible'?1:0;
      reportStartup('summary',startup);
      if(startup.success&&startup.visible_at_ready&&typeof requestAnimationFrame==='function'){
        // Second rAF is a post-ready rendering opportunity, not a physical frame guarantee.
        requestAnimationFrame(()=>requestAnimationFrame(()=>reportStartup('frame',{
          frame_ms:performance.now(),visible:document.visibilityState==='visible'?1:0
        })));
      }
    }
  }
})();
