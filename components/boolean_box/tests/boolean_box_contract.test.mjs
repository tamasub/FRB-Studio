import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const studio=path.resolve(here,'../../..');
const load=(ctx,rel)=>vm.runInContext(fs.readFileSync(path.join(studio,rel),'utf8'),ctx,{filename:rel});
const registry=JSON.parse(fs.readFileSync(path.join(studio,'data/json/config/validation_type_registry_v0_1.json'),'utf8'));

function context(){
 const ctx=vm.createContext({console});
 ctx.globalThis=ctx;
 load(ctx,'wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js');
 load(ctx,'wwwroot/js/services/definition/definition_verification_common.js');
 load(ctx,'wwwroot/js/services/definition/field_contract_resolver.js');
 load(ctx,'wwwroot/js/services/definition/definition_value_validator.js');
 load(ctx,'components/editor_contract/single_item_check.js');
 load(ctx,'components/editor_contract/field_registry.js');
 load(ctx,'components/boolean_box/boolean_box.js');
 return ctx;
}
const published={published:{caption:'公開する',validation_type:'studio.boolean.standard',
 constraint_overrides:{required:true,nullable:false},true_label:'公開',false_label:'非公開',default_value:false}};

test('BooleanBox registers as type boolean with toggle/checkbox/radio/combobox controls',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('boolean');
 assert.equal(strategy.fence,'boolean-box');
 assert.equal(strategy.defaultValidationType,'studio.boolean.standard');
 assert.equal(strategy.valueKind,'boolean');
 assert.equal(strategy.emptyValue,false);
 // Boolean fields without a control are the combobox presentation
 // (boolean_onoff choice set), replacing the legacy editor.js select.
 assert.equal(strategy.handlesField({type:'boolean'}),true);
 for(const control of ['toggle','checkbox','radio','combobox'])
  assert.equal(strategy.handlesField({type:'boolean',control}),true);
 // An unknown control name keeps the legacy fallback.
 assert.equal(strategy.handlesField({type:'boolean',control:'switch'}),false);
 assert.equal(K.fence('boolean-box'),strategy);
});

test('control property definition rejects unknown presentations',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'boolean',dataPath:'$',field:'published',caption:'公開する'};
 for(const control of ['toggle','checkbox','radio','combobox'])
  assert.equal(K.validateConfig({...base,control}).control,control);
 assert.throws(()=>K.validateConfig({...base,control:'switch'}));
});

test('boolean-box fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'boolean',dataPath:'$.data',field:'published',caption:'公開する',control:'toggle',item_definition:'published'};
 const parsed=K.parse(K.source(spec));
 assert.deepEqual({...parsed},{...spec});
});

test('catalog binds Boolean leaves only to Boolean components',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{published:true,title:'x'},count:3},[]);
 assert.equal(meta.values['data.published'],true);
 assert.equal(meta.kinds['data.published'],'boolean');
 assert.equal(K.assertTarget(meta,'data.published','boolean'),'data.published');
 assert.throws(()=>K.assertTarget(meta,'data.published','string'));
 assert.throws(()=>K.assertTarget(meta,'data.title','boolean'));
 assert.throws(()=>K.assertTarget(meta,'count','boolean'));
});

test('studio.boolean.standard: false passes required, unselected radio is rejected',()=>{
 const api=context().FRBLogosSingleItemCheck;
 const {definition}=api.itemDefinitionFor({spec:{field:'published',item_definition:'published'},
  documentItemDefinitions:published,defaultConstraintOverrides:{nullable:false}});
 const {checkFinalValue}=api.create({itemDefinition:definition,registry});
 assert.equal(checkFinalValue(true).outcome,'ACCEPT');
 // Required means "answered", not "true".
 assert.equal(checkFinalValue(false).outcome,'ACCEPT');
 assert.equal(checkFinalValue(null).outcome,'REJECT');
 assert.equal(checkFinalValue('true').outcome,'REJECT');
 assert.equal(checkFinalValue(1).outcome,'REJECT');
});

test('item definition carries display names and initial value to the component',()=>{
 const api=context().FRBLogosSingleItemCheck;
 const {definition}=api.itemDefinitionFor({spec:{field:'published',item_definition:'published'},
  documentItemDefinitions:published,defaultConstraintOverrides:{nullable:false}});
 assert.equal(definition.true_label,'公開');
 assert.equal(definition.false_label,'非公開');
 assert.equal(definition.default_value,false);
 assert.equal(definition.caption,'公開する');
});

test('BooleanBox names no check function; check goes through the port',()=>{
 const source=fs.readFileSync(path.join(studio,'components/boolean_box/boolean_box.js'),'utf8');
 assert.doesNotMatch(source,/validateValue|DefinitionValueValidator|FieldContractResolver/);
 assert.match(source,/checkValue\(candidate\)/);
 assert.match(source,/defaultValidationType:'studio\.boolean\.standard'/);
});

test('BooleanBox font matches string_field',()=>{
 const css=fs.readFileSync(path.join(studio,'components/boolean_box/boolean_box.css'),'utf8');
 const stringCss=fs.readFileSync(path.join(studio,'components/editor_contract/string_field.css'),'utf8');
 const font=/font:12px\/1\.35 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif/;
 assert.match(css,font);assert.match(stringCss,font);
 assert.match(css,/\.frb-markdown-editor \.frb-boolean-field\{font-family:inherit/);
 // BooleanBox must not reach into ComboBox's classes to hide its
 // caption: that rule lost the cascade and duplicated captions.
 assert.doesNotMatch(css,/frb-combo-box-label/);
});

test('asset manifest loads boolean_box script and style',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/boolean_box\/boolean_box\.js/);
 assert.match(assets,/\/components\/boolean_box\/boolean_box\.css/);
});

/* Caption direct editing (2026-12-29): mount port contract, same as
 * string_field/multi_select. The component hands the host its caption
 * span (the top label, not the inner true/false display names),
 * getCaption ('' when the spec has no caption, so editing starts
 * empty rather than from the fallback display), and render restoring
 * the displayed caption. One mount serves toggle / checkbox / radio,
 * so every presentation is checked. */
// Real DOM nodes expose ownerDocument as a getter only: assigning to it
// throws in strict mode. The fake mirrors that, so a component doing
// el.ownerDocument=... fails here exactly as it does on the real
// machine (option-settings combo outage, 2026-12-29: the exception in
// BooleanBox's combobox render left caption+gear only and stopped the
// rest of the form from rendering).
const fakeDocument={activeElement:null,createElement:tag=>fakeElement(tag)};
function fakeElement(tag){
 const el={tagName:tag.toUpperCase(),children:[],dataset:{},style:{},listeners:{},
  classList:{add(){},toggle(){},contains:()=>false},
  setAttribute(){},getAttribute:()=>null,
  addEventListener(name,fn){(el.listeners[name]??=[]).push(fn);},
  append(...nodes){el.children.push(...nodes);},
  replaceChildren(...nodes){el.children=[...nodes];},
  querySelector(){return null;},
  focus(){el.focused=true;},
  get childElementCount(){return this.children.length;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false,checked:false};
 Object.defineProperty(el,'ownerDocument',{get:()=>fakeDocument});
 return el;
}
function fakeHost(){
 return fakeElement('div');
}
function captionContext(){
 const ctx=context();
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 return ctx;
}

for(const control of ['toggle','checkbox','radio','combobox']){
 test(`BooleanBox (${control}) hands caption port: label, empty getCaption, render restores`,()=>{
  const ctx=captionContext();
  let port=null,labelEl=null;
  const host=fakeHost();
  const adapter=ctx.FRBBooleanBox.mount(host,{
   spec:{type:'boolean',field:'published',control},value:true,
   itemDefinition:{caption:'公開する',true_label:'公開',false_label:'非公開'},
   onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
  assert.ok(labelEl&&port);
  assert.equal(port.getCaption(),''); // unspecified: start empty, not fallback
  assert.equal(labelEl.textContent,'公開する'); // fallback display stays
  labelEl.textContent='編集中';
  port.render();
  assert.equal(labelEl.textContent,'公開する');
  assert.equal(adapter.getValue(),true); // render does not touch the value
  adapter.destroy();
 });
}

test('BooleanBox getCaption returns the spec caption when written',()=>{
 const ctx=captionContext();
 for(const control of ['toggle','checkbox','radio','combobox']){
  let port=null,labelEl=null;
  ctx.FRBBooleanBox.mount(fakeHost(),{
   spec:{type:'boolean',field:'published',control,
    caption:`公開する（Markdown・${control}）`},value:false,
   onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
  assert.equal(port.getCaption(),`公開する（Markdown・${control}）`);
  assert.equal(labelEl.textContent,`公開する（Markdown・${control}）`);
 }
});

test('BooleanBox without caption port still mounts (Form host)',()=>{
 const ctx=captionContext();
 for(const control of ['toggle','checkbox','radio','combobox']){
  const adapter=ctx.FRBBooleanBox.mount(fakeHost(),{
   spec:{type:'boolean',field:'published',control,caption:'公開する'},value:true});
  assert.equal(adapter.getValue(),true);
  adapter.destroy();
 }
});

/* boolean_onoff (2026-12-29): the 有効/無効 choice set is a named enum
 * asset (studio.enum.boolean_onoff); BooleanBox's combobox presentation
 * pulls it through ComboBox's enumRef, and a boolean field with no
 * control declared uses that presentation instead of the legacy
 * editor.js select. The saved value stays a JSON boolean. */
const enumAssetPath=path.resolve(studio,'../FRB_Launch/FRB_Assets/enum_definitions/enum_def.json');

test('boolean_onoff is registered in the enum asset as 有効/無効, unapproved',()=>{
 const asset=JSON.parse(fs.readFileSync(enumAssetPath,'utf8'));
 const entry=asset.enums['studio.enum.boolean_onoff'];
 assert.ok(entry);
 assert.equal(entry.legacy_id,'boolean_onoff');
 assert.equal(entry.value_type,'boolean');
 assert.deepEqual(entry.items.map(i=>[i.cd,i.name]),[['true','有効'],['false','無効']]);
 assert.equal(entry.approval.status,'未承認'); // AI never approves
});

function comboboxContext(){
 const ctx=captionContext();
 load(ctx,'components/combo_box/combo_box.js');
 return ctx;
}

test('combobox presentation: enumRef candidates, name shown, boolean saved',()=>{
 const ctx=comboboxContext();
 const enumDefinitions=JSON.parse(fs.readFileSync(enumAssetPath,'utf8'));
 let comboArgs=null;
 ctx.FRBChoiceCombo={setupChoices:args=>{comboArgs=args;
  return{showChoices(){},isOpen:()=>false,close(){},destroy(){}};}};
 const checked=[];
 const checkValue=v=>{checked.push(v);
  return{outcome:(v===true||v===false)?'ACCEPT':'REJECT'};};
 let changed=null;
 const host=fakeHost();
 // No control declared: the existing-screen shape (option settings).
 const adapter=ctx.FRBBooleanBox.mount(host,{
  spec:{type:'boolean',field:'remember_login',caption:'ログイン状態を記憶する'},
  value:true,enumDefinitions,checkValue,
  onChange:v=>{changed=v;}});
 assert.equal(adapter.getValue(),true);
 const comboHost=host.children[1].children[0];
 // hideCaption: the inner ComboBox renders no caption of its own, so
 // the row is its only child and the caption text exists exactly once
 // in the whole tree (the BooleanBox label). Regression 2026-12-29:
 // hiding the inner caption from boolean_box.css lost the cascade to
 // combo_box.css and every option-settings title was duplicated.
 const input=comboHost.children[0].children[0];
 const texts=[];(function walk(el){if(el.textContent)texts.push(el.textContent);
  for(const c of el.children||[])walk(c);})(host);
 assert.equal(texts.filter(t=>t==='ログイン状態を記憶する').length,1);
 assert.equal(input.value,'有効'); // name shown, not the CD
 input.listeners.click[0]({stopPropagation(){}});
 assert.equal(comboArgs.multiple,false);
 assert.deepEqual(comboArgs.getChoices().map(o=>[o.value,o.label]),
  [['true','有効'],['false','無効']]);
 comboArgs.onChoose('false');
 assert.equal(changed,false);          // JSON boolean, never 'false'
 assert.equal(typeof changed,'boolean');
 assert.equal(adapter.getValue(),false);
 assert.equal(input.value,'無効');
 // The check port judged booleans only, never CD strings.
 assert.ok(checked.length&&checked.every(v=>typeof v==='boolean'));
 // Clearing has no meaning in boolean_onoff: restored, not saved.
 comboArgs.onChoose('');
 assert.equal(adapter.getValue(),false);
 assert.equal(input.value,'無効');
 adapter.destroy();
});

test('combobox presentation: legacy value coercion keeps existing screens',()=>{
 const ctx=comboboxContext();
 const mount=(spec,value,itemDefinition)=>ctx.FRBBooleanBox.mount(fakeHost(),
  {spec,value,itemDefinition});
 // Missing value on a control-less field showed 有効 and saved true.
 assert.equal(mount({type:'boolean',field:'a'},undefined).getValue(),true);
 assert.equal(mount({type:'boolean',field:'a'},null).getValue(),false);
 assert.equal(mount({type:'boolean',field:'a'},'true').getValue(),true);
 assert.equal(mount({type:'boolean',field:'a'},'false').getValue(),false);
 // Explicit combobox with no value: item default, else false.
 assert.equal(mount({type:'boolean',field:'a',control:'combobox'},undefined).getValue(),false);
 assert.equal(mount({type:'boolean',field:'a',control:'combobox'},undefined,
  {default_value:true}).getValue(),true);
});

test('combobox presentation without ComboBox loaded falls back to legacy select',()=>{
 const ctx=captionContext(); // boolean_box only, no combo_box
 const host=fakeHost();
 const adapter=ctx.FRBBooleanBox.mount(host,{
  spec:{type:'boolean',field:'a',caption:'有効化'},value:false});
 const select=host.children[1].children[0];
 assert.equal(select.tagName,'SELECT');
 assert.deepEqual(select.children.map(o=>[o.value,o.textContent]),
  [['true','有効'],['false','無効']]);
 assert.equal(select.value,'false');
 select.value='true';select.onchange();
 assert.equal(adapter.getValue(),true);
 adapter.destroy();
});
