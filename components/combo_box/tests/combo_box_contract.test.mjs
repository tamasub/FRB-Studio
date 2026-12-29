import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const studio=path.resolve(here,'../../..');
const load=(ctx,rel)=>vm.runInContext(fs.readFileSync(path.join(studio,rel),'utf8'),ctx,{filename:rel});

function context(){
 const ctx=vm.createContext({console});
 ctx.globalThis=ctx;
 load(ctx,'wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js');
 load(ctx,'components/editor_contract/single_item_check.js');
 load(ctx,'components/editor_contract/field_registry.js');
 load(ctx,'components/combo_box/combo_box.js');
 return ctx;
}
const enumDefinitions={enums:{'studio.enum.lifecycle_status':{
 id:'studio.enum.lifecycle_status',legacy_id:'studio.lifecycle_status',
 items:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'},{cd:'old',name:'旧',deprecated:true}]}}};

test('ComboBox registers as type combobox / fence combo-box, CD string value',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('combobox');
 assert.equal(strategy.fence,'combo-box');
 assert.equal(strategy.valueKind,'string');
 assert.equal(strategy.emptyValue,'');
 assert.equal(K.fence('combo-box'),strategy);
 // Defaults demonstrate the CD/name shape.
 assert.deepEqual(JSON.parse(JSON.stringify(strategy.defaults.options)),
  [{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]);
});

test('combo-box fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'combobox',dataPath:'$.data',field:'status',caption:'状態',
  options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]};
 const parsed=K.parse(K.source(spec));
 assert.deepEqual(JSON.parse(JSON.stringify(parsed)),spec);
 const ref={type:'combobox',dataPath:'$',field:'status',caption:'状態',
  enumRef:'studio.enum.lifecycle_status'};
 assert.equal(K.parse(K.source(ref)).enumRef,'studio.enum.lifecycle_status');
 const param={...spec,valueField:'code',labelField:'title',
  options:[{code:'A',title:'甲'}]};
 assert.equal(K.parse(K.source(param)).valueField,'code');
});

test('CD/name is the default: name shown, CD is the value',()=>{
 const {normalizeOptions}=context().FRBComboBox;
 const opts=normalizeOptions([{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]);
 assert.deepEqual(opts.map(o=>[o.value,o.label]),[['draft','ドラフト'],['active','有効']]);
 // CD stays visible as the detail column while choosing.
 assert.equal(opts[0].detail,'draft');
});

test('valueField/labelField parameters select the saved / shown keys',()=>{
 const {normalizeOptions}=context().FRBComboBox;
 const spec={valueField:'code',labelField:'title'};
 const opts=normalizeOptions([{code:'A',title:'甲',cd:'x',name:'乙'}],spec);
 assert.deepEqual(opts.map(o=>[o.value,o.label]),[['A','甲']]);
 // Swapped roles work too: save the name, show the CD.
 const swapped=normalizeOptions([{cd:'draft',name:'ドラフト'}],
  {valueField:'name',labelField:'cd'});
 assert.deepEqual(swapped.map(o=>[o.value,o.label]),[['ドラフト','draft']]);
});

test('legacy shapes fall back: strings, value/label, id/name',()=>{
 const {normalizeOptions}=context().FRBComboBox;
 assert.deepEqual(normalizeOptions(['qiita',{value:'h',label:'hatena'},{id:'n',name:'note'}])
  .map(o=>[o.value,o.label]),[['qiita','qiita'],['h','hatena'],['n','note']]);
});

test('enumRef wins over inline options; legacy id resolves; deprecated excluded',()=>{
 const {resolveOptions}=context().FRBComboBox;
 const both=resolveOptions({enumRef:'studio.enum.lifecycle_status',options:['stale']},enumDefinitions);
 assert.equal(both.source,'enumRef');
 assert.deepEqual(both.options.map(o=>[o.value,o.label]),[['draft','ドラフト'],['active','有効']]);
 const legacy=resolveOptions({enumRef:'studio.lifecycle_status'},enumDefinitions);
 assert.deepEqual(legacy.options.map(o=>o.value),['draft','active']);
 const fallback=resolveOptions({enumRef:'studio.enum.unknown',options:[{cd:'a',name:'甲'}]},enumDefinitions);
 assert.equal(fallback.source,'options');
 assert.deepEqual(fallback.options.map(o=>o.value),['a']);
});

test('validateValue: CD membership, name is not a value, empty is unset',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('combobox');
 const spec={type:'combobox',options:[{cd:'draft',name:'ドラフト'}]};
 assert.equal(strategy.validateValue('draft',spec),'draft');
 assert.equal(strategy.validateValue('',spec),'');
 assert.throws(()=>strategy.validateValue('ドラフト',spec)); // name must not be saved
 assert.throws(()=>strategy.validateValue('active',spec));
 assert.throws(()=>strategy.validateValue(1,spec));
 assert.throws(()=>strategy.validateValue(['draft'],spec));
});

test('validateConfig requires options or enumRef, CD present, no duplicate CD',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'combobox',dataPath:'$',field:'x',caption:'x'};
 assert.throws(()=>K.validateConfig({...base}));
 assert.throws(()=>K.validateConfig({...base,options:'draft'}));
 assert.throws(()=>K.validateConfig({...base,options:[{name:'no cd'}]}));
 assert.throws(()=>K.validateConfig({...base,options:[{cd:'a',name:'甲'},{cd:'a',name:'乙'}]}));
 assert.throws(()=>K.validateConfig({...base,enumRef:'bad ref!'}));
 assert.throws(()=>K.validateConfig({...base,options:['a'],valueField:'bad key!'}));
 assert.equal(K.validateConfig({...base,options:[{cd:'a',name:'甲'}]}).options.length,1);
 assert.equal(K.validateConfig({...base,valueField:'code',options:[{code:'A',title:'甲'}]}).valueField,'code');
});

test('catalog binds string leaves only',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{status:'draft',platforms:['qiita']}},[]);
 assert.equal(meta.kinds['data.status'],'string');
 assert.equal(K.assertTarget(meta,'data.status','string'),'data.status');
 assert.throws(()=>K.assertTarget(meta,'data.platforms','string'));
});

test('asset manifest loads combo_box and the unified combo popup',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/combo_box\/combo_box\.js/);
 assert.match(assets,/\/components\/combo_box\/combo_box\.css/);
 assert.match(assets,/choice_combo\/choice_combo\.js/);
 assert.match(assets,/choice_combo\/choice_combo\.css/);
});

test('options_core judges combobox by CD (valueField), not by name',async()=>{
 const ctx=context();
 globalThis.FRBFieldRegistry=ctx.FRBFieldRegistry;
 try{
  const {checkValue}=await import('../../../tools/option_settings/options_core.mjs');
  const field={field:'status',type:'combobox',
   options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]};
  checkValue(field,'draft','draft');
  checkValue(field,'','draft'); // unset
  assert.throws(()=>checkValue(field,'ドラフト','draft'));
  assert.throws(()=>checkValue(field,'old','draft'));
  // enumRef is the authority; the snapshot does not judge.
  checkValue({...field,enumRef:'studio.enum.lifecycle_status'},'anything','draft');
  // valueField parameter moves the judged key.
  const param={field:'k',type:'combobox',valueField:'code',
   options:[{code:'A',title:'甲'}]};
  checkValue(param,'A','A');
  assert.throws(()=>checkValue(param,'甲','A'));
 }finally{delete globalThis.FRBFieldRegistry;}
});

/* Mount contract with a fake DOM and a fake choice_combo: choosing a
 * candidate commits its CD, the closed control shows the name, and the
 * caption port is handed to the host (empty start when unspecified). */
// ownerDocument is getter-only on real DOM nodes (assigning throws in
// strict mode); mirror that so components cannot pass here and break
// on the real machine (BooleanBox combo outage, 2026-12-29).
const fakeDocument={activeElement:null,createElement:tag=>fakeElement(tag)};
function fakeElement(tag){
 const el={tagName:tag.toUpperCase(),children:[],dataset:{},style:{},listeners:{},
  classList:{add(){},toggle(){},contains:()=>false},
  attrs:{},setAttribute(name,value){el.attrs[name]=value;},getAttribute:name=>el.attrs[name]??null,
  addEventListener(name,fn){(el.listeners[name]??=[]).push(fn);},
  append(...nodes){el.children.push(...nodes);},
  get childElementCount(){return el.children.length;},
  focus(){el.focused=true;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false};
 Object.defineProperty(el,'ownerDocument',{get:()=>fakeDocument});
 return el;
}
function mountContext(){
 const ctx=context();
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 return ctx;
}
function fakeHost(){
 return fakeElement('div');
}

test('mount: closed control shows name, choosing commits CD, caption port handed',()=>{
 const ctx=mountContext();
 let comboArgs=null,shown=false;
 ctx.FRBChoiceCombo={setupChoices:args=>{comboArgs=args;
  return{showChoices(){shown=true;},isOpen:()=>false,close(){},destroy(){}};}};
 let port=null,labelEl=null,changed=null;
 const host=fakeHost();
 const adapter=ctx.FRBComboBox.mount(host,{
  spec:{type:'combobox',field:'status',
   options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]},
  value:'draft',
  onChange:v=>{changed=v;},
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 const input=host.children[1].children[0];
 assert.equal(input.value,'ドラフト'); // name shown
 assert.equal(input.title,'draft');    // CD kept
 assert.equal(adapter.getValue(),'draft');
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),'');   // unspecified: start empty
 assert.equal(labelEl.textContent,'status');
 // Open via click: single-choice popup, candidates are name/CD pairs.
 input.listeners.click[0]({stopPropagation(){}});
 assert.ok(shown);
 assert.equal(comboArgs.multiple,false);
 assert.deepEqual(comboArgs.getChoices().map(o=>[o.value,o.label]),
  [['draft','ドラフト'],['active','有効']]);
 comboArgs.onChoose('active');
 assert.equal(changed,'active');       // CD saved, not 有効
 assert.equal(adapter.getValue(),'active');
 assert.equal(input.value,'有効');
 adapter.destroy();
});

test('mount: enumRef candidates come from host-supplied enumDefinitions',()=>{
 const ctx=mountContext();
 let comboArgs=null;
 ctx.FRBChoiceCombo={setupChoices:args=>{comboArgs=args;
  return{showChoices(){},isOpen:()=>false,close(){},destroy(){}};}};
 const host=fakeHost();
 const adapter=ctx.FRBComboBox.mount(host,{
  spec:{type:'combobox',field:'status',caption:'状態',
   enumRef:'studio.enum.lifecycle_status'},
  value:'active',enumDefinitions});
 const input=host.children[1].children[0];
 assert.equal(input.value,'有効');
 input.listeners.click[0]({stopPropagation(){}});
 assert.deepEqual(comboArgs.getChoices().map(o=>o.value),['draft','active']);
 adapter.destroy();
});

test('mount without caption port still works (Form host)',()=>{
 const ctx=mountContext();
 const adapter=ctx.FRBComboBox.mount(fakeHost(),{
  spec:{type:'combobox',field:'s',options:[{cd:'a',name:'甲'}]},value:'a'});
 assert.equal(adapter.getValue(),'a');
 adapter.destroy();
});

test('boolean_onoff enumRef resolves 有効/無効 with CD true/false',()=>{
 const {resolveOptions,validateValue}=context().FRBComboBox;
 const asset=JSON.parse(fs.readFileSync(path.resolve(studio,
  '../FRB_Launch/FRB_Assets/enum_definitions/enum_def.json'),'utf8'));
 const spec={type:'combobox',enumRef:'studio.enum.boolean_onoff'};
 const resolved=resolveOptions(spec,asset);
 assert.equal(resolved.source,'enumRef');
 assert.deepEqual(resolved.options.map(o=>[o.value,o.label]),
  [['true','有効'],['false','無効']]);
 // Legacy bare name resolves too.
 assert.equal(resolveOptions({enumRef:'boolean_onoff'},asset).source,'enumRef');
 assert.equal(validateValue('true',spec,asset),'true');
 assert.throws(()=>validateValue('有効',spec,asset)); // name is not a value
});

test('enumRef set with default options left in spec: snapshot does not judge',()=>{
 // Regression (2026-12-29): inserting a combo-box writes the default
 // options (選択肢1/2) into the spec; setting enumRef afterwards left
 // them behind, and the registry validateValue path (no
 // enumDefinitions) judged 'false' against the defaults:
 // 許可されていない選択値です: false. Deleting the defaults must not
 // be required; enumRef is the authority.
 const K=context().FRBFieldRegistry;
 const strategy=K.get('combobox');
 const spec={type:'combobox',caption:'選択',
  enumRef:'studio.enum.boolean_onoff',options:strategy.defaults.options};
 assert.equal(strategy.validateValue('false',spec),'false');
 assert.equal(strategy.validateValue('true',spec),'true');
 // With the enum asset supplied, membership is still judged by it.
 const asset=JSON.parse(fs.readFileSync(path.resolve(studio,
  '../FRB_Launch/FRB_Assets/enum_definitions/enum_def.json'),'utf8'));
 const {validateValue}=context().FRBComboBox;
 assert.equal(validateValue('false',spec,asset),'false');
 assert.throws(()=>validateValue('無効',spec,asset)); // name is not a value
 assert.throws(()=>validateValue('1',spec,asset)); // default CD not in enum
});

test('mount hideCaption: no caption element rendered, aria-label kept, no caption port',()=>{
 // Composition contract (BooleanBox combobox presentation): the parent
 // owns the one caption, so the inner ComboBox renders none. Hiding it
 // from the parent's CSS lost the cascade to combo_box.css (equal
 // specificity, loaded later) and duplicated every boolean caption on
 // the option-settings screen (2026-12-29).
 const ctx=mountContext();
 let portCalled=false;
 const host=fakeHost();
 const adapter=ctx.FRBComboBox.mount(host,{
  spec:{type:'combobox',field:'remember_login',caption:'ログイン状態を記憶する',
   options:[{cd:'true',name:'有効'},{cd:'false',name:'無効'}]},
  value:'true',hideCaption:true,
  onCaptionEdit:()=>{portCalled=true;}});
 // Only the row is appended; no label element exists in the host.
 assert.equal(host.children.length,1);
 const input=host.children[0].children[0];
 assert.equal(input.value,'有効');
 assert.equal(input.attrs['aria-label'],'ログイン状態を記憶する');
 assert.equal(portCalled,false);
 assert.equal(adapter.getValue(),'true');
 adapter.destroy();
});

test('guidance: ? help button at combo right; no guidance, no button',()=>{
 // HelpButton component is encapsulated separately; ComboBox owns
 // placement (right of the combo) and mounts it only when the
 // guidance property has a value (tamasub, 2026-12-29).
 const ctx=mountContext();
 load(ctx,'components/help_button/help_button.js');
 const host=fakeHost();
 const adapter=ctx.FRBComboBox.mount(host,{
  spec:{type:'combobox',field:'index_mode',caption:'検索対象の方式',
   enumRef:'studio.enum.option_search_scope',
   options:[{cd:'registered',name:'登録フォルダー（標準）'}],
   guidance:'- **登録フォルダー（registered）**：説明'},
  value:'registered'});
 const row=host.children[1];
 assert.equal(row.children[0].value,'登録フォルダー（標準）');
 const helpHost=row.children[1];
 assert.equal(helpHost.hidden,false);
 assert.equal(helpHost.children[0].textContent,'?');
 assert.equal(helpHost.children[0].attrs['aria-label'],'検索対象の方式について');
 // Removing guidance via updateSpec hides the button again.
 adapter.updateSpec({type:'combobox',field:'index_mode',caption:'検索対象の方式',
  options:[{cd:'registered',name:'登録フォルダー（標準）'}]});
 assert.equal(helpHost.hidden,true);
 adapter.destroy();
 const bare=fakeHost();
 const bareAdapter=ctx.FRBComboBox.mount(bare,{
  spec:{type:'combobox',field:'s',options:[{cd:'a',name:'甲'}]},value:'a'});
 assert.equal(bare.children[1].children[1].hidden,true);
 bareAdapter.destroy();
});

test('guidance config: string only, fence round-trips, property row exists',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'combobox',dataPath:'$',field:'index_mode',caption:'検索対象の方式',
  enumRef:'studio.enum.option_search_scope',guidance:'- 説明'};
 assert.equal(K.parse(K.source(spec)).guidance,'- 説明');
 assert.throws(()=>K.validateConfig({...spec,guidance:1}));
 const strategy=K.get('combobox');
 assert.ok(strategy.configKeys.includes('guidance'));
 assert.ok(strategy.properties(spec).some(p=>p.key==='guidance'));
});

test('option_search_scope enum + option-settings ViewDef standardised',()=>{
 const asset=JSON.parse(fs.readFileSync(path.resolve(studio,
  '../FRB_Launch/FRB_Assets/enum_definitions/enum_def.json'),'utf8'));
 const {resolveOptions,validateValue}=context().FRBComboBox;
 const spec={type:'combobox',enumRef:'studio.enum.option_search_scope'};
 const resolved=resolveOptions(spec,asset);
 assert.equal(resolved.source,'enumRef');
 assert.deepEqual(resolved.options.map(o=>[o.value,o.label]),[
  ['registered','登録フォルダー（標準）'],
  ['configured','指定フォルダーのみ'],
  ['off','索引を使用しない']]);
 assert.equal(validateValue('configured',spec,asset),'configured');
 assert.throws(()=>validateValue('指定フォルダーのみ',spec,asset));
 // Option settings: index_mode is the standard combobox with
 // guidance; the old select + information-field help is gone.
 const viewDef=JSON.parse(fs.readFileSync(path.resolve(studio,
  '../FRB_Launch/defs/launch/options/file_index_options_view_def_v0_1.json'),'utf8'));
 const fields=viewDef.views[0].sections[0].fields;
 const indexMode=fields.find(f=>f.field==='index_mode');
 assert.equal(indexMode.type,'combobox');
 assert.equal(indexMode.enumRef,'studio.enum.option_search_scope');
 assert.match(indexMode.guidance,/registered/);
 assert.equal(fields.some(f=>f.field==='_index_mode_help'),false);
});
