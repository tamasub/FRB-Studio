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
 load(ctx,'components/multi_select/multi_select.js');
 return ctx;
}
const enumDefinitions={enums:{'studio.enum.lifecycle_status':{
 id:'studio.enum.lifecycle_status',legacy_id:'studio.lifecycle_status',
 items:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'},{cd:'old',name:'旧',deprecated:true}]}}};

test('MultiSelect registers as type multi_select / fence multi-select',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('multi_select');
 assert.equal(strategy.fence,'multi-select');
 assert.equal(strategy.valueKind,'stringArray');
 assert.deepEqual([...strategy.emptyValue],[]);
 assert.equal(K.fence('multi-select'),strategy);
});

test('multi-select fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'multi_select',dataPath:'$.data',field:'platforms',caption:'プラットフォーム',
  options:['qiita','hatena','note','zenn']};
 const parsed=K.parse(K.source(spec));
 assert.deepEqual({...parsed,options:[...parsed.options]},{...spec});
 const ref={type:'multi_select',dataPath:'$',field:'status',caption:'状態',
  enumRef:'studio.enum.lifecycle_status'};
 assert.equal(K.parse(K.source(ref)).enumRef,'studio.enum.lifecycle_status');
});

test('validateConfig requires options or enumRef and rejects bad shapes',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'multi_select',dataPath:'$',field:'x',caption:'x'};
 assert.throws(()=>K.validateConfig({...base}));
 assert.throws(()=>K.validateConfig({...base,options:'qiita'}));
 assert.throws(()=>K.validateConfig({...base,options:[{label:'no value'}]}));
 assert.throws(()=>K.validateConfig({...base,enumRef:'bad ref!'}));
 assert.equal(K.validateConfig({...base,options:[{value:'a',label:'A'}]}).options.length,1);
});

test('options normalize: strings, value/label, cd/name',()=>{
 const {normalizeOptions}=context().FRBMultiSelect;
 assert.deepEqual(normalizeOptions(['qiita',{value:'h',label:'hatena'},{cd:'draft',name:'ドラフト'}])
  .map(o=>[o.value,o.label]),[['qiita','qiita'],['h','hatena'],['draft','ドラフト']]);
});

test('enumRef wins over inline options; legacy id resolves; fallback to snapshot',()=>{
 const {resolveOptions}=context().FRBMultiSelect;
 const both=resolveOptions({enumRef:'studio.enum.lifecycle_status',options:['stale']},enumDefinitions);
 assert.equal(both.source,'enumRef');
 assert.deepEqual(both.options.map(o=>o.value),['draft','active']); // deprecated excluded
 const legacy=resolveOptions({enumRef:'studio.lifecycle_status'},enumDefinitions);
 assert.deepEqual(legacy.options.map(o=>o.value),['draft','active']);
 const fallback=resolveOptions({enumRef:'studio.enum.unknown',options:['qiita']},enumDefinitions);
 assert.equal(fallback.source,'options');
 assert.deepEqual(fallback.options.map(o=>o.value),['qiita']);
 const noAsset=resolveOptions({enumRef:'studio.enum.lifecycle_status',options:['draft']},null);
 assert.deepEqual(noAsset.options.map(o=>o.value),['draft']);
});

test('validateValue: string array, no duplicates, inline membership',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('multi_select');
 const spec={type:'multi_select',options:['qiita','note']};
 assert.deepEqual([...strategy.validateValue(['qiita'],spec)],['qiita']);
 assert.throws(()=>strategy.validateValue('qiita',spec));
 assert.throws(()=>strategy.validateValue(['qiita','qiita'],spec));
 assert.throws(()=>strategy.validateValue(['zenn'],spec));
 assert.throws(()=>strategy.validateValue([1],spec));
});

test('catalog binds string-array leaves only to stringArray components',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{platforms:['qiita'],title:'x',tags:[1,2]}},[]);
 assert.deepEqual([...meta.values['data.platforms']],['qiita']);
 assert.equal(meta.kinds['data.platforms'],'stringArray');
 assert.equal(K.assertTarget(meta,'data.platforms','stringArray'),'data.platforms');
 assert.throws(()=>K.assertTarget(meta,'data.platforms','string'));
 assert.throws(()=>K.assertTarget(meta,'data.title','stringArray'));
 assert.throws(()=>K.assertTarget(meta,'data.tags','stringArray'));
});

test('asset manifest loads multi_select and the unified combo popup',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/multi_select\/multi_select\.js/);
 assert.match(assets,/\/components\/multi_select\/multi_select\.css/);
 assert.match(assets,/choice_combo\/choice_combo\.js/);
 assert.match(assets,/choice_combo\/choice_combo\.css/);
});

test('enum registry is a named asset pointing at FRB_Assets/enum_definitions',()=>{
 const sources=JSON.parse(fs.readFileSync(
  path.join(studio,'wwwroot/js/components/common_named_asset_resolver/asset_sources.json'),'utf8'));
 const entry=sources.assets['studio.enum.registry'];
 assert.equal(entry.locations[0].root,'launch');
 assert.equal(entry.locations[0].path,'FRB_Assets/enum_definitions/enum_def.json');
});

/* Caption direct editing (2026-12-29): mount port contract.
 * The component hands the host its label element, getCaption ('' when
 * the spec has no caption, so editing starts empty rather than from
 * the fallback display), and render restoring the displayed caption.
 * The Markdown host receives it with _inlineTextTarget; committing an
 * empty caption deletes the caption key. */
function fakeElement(tag){
 return {tagName:tag.toUpperCase(),children:[],dataset:{},style:{},
  classList:{add(){},toggle(){},contains:()=>false},
  setAttribute(){},getAttribute:()=>null,addEventListener(){},
  append(...nodes){this.children.push(...nodes);},
  get childElementCount(){return this.children.length;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false};
}
function fakeHost(){
 const host=fakeElement('div');
 host.ownerDocument={createElement:tag=>fakeElement(tag)};
 return host;
}
function captionContext(){
 const ctx=context();
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 load(ctx,'components/editor_contract/string_field.js');
 return ctx;
}

test('multi_select hands caption port: label, empty getCaption, render restores',()=>{
 const ctx=captionContext();
 let port=null,labelEl=null;
 const adapter=ctx.FRBMultiSelect.mount(fakeHost(),{
  spec:{type:'multi_select',field:'platforms',options:['qiita','note']},
  value:['qiita'],
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),''); // unspecified: start empty, not fallback
 assert.equal(labelEl.textContent,'platforms'); // fallback display stays
 labelEl.textContent='編集中';
 port.render();
 assert.equal(labelEl.textContent,'platforms');
 adapter.destroy();
});

test('multi_select getCaption returns the spec caption when written',()=>{
 const ctx=captionContext();
 let port=null;
 ctx.FRBMultiSelect.mount(fakeHost(),{
  spec:{type:'multi_select',field:'platforms',caption:'プラットフォーム',options:['qiita']},
  value:[],onCaptionEdit:(label,p)=>{port=p;}});
 assert.equal(port.getCaption(),'プラットフォーム');
});

test('string_field (TextBox) hands the same caption port',()=>{
 const ctx=captionContext();
 let port=null,labelEl=null;
 const adapter=ctx.FRBStringField.mount(fakeHost(),{
  spec:{type:'multi_select',field:'name'},value:'玉井',
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),'');
 assert.equal(labelEl.textContent,'name');
 labelEl.textContent='編集中';
 port.render();
 assert.equal(labelEl.textContent,'name');
 adapter.destroy();
});

test('no caption port passed: mounts still work (Form host)',()=>{
 const ctx=captionContext();
 const a=ctx.FRBMultiSelect.mount(fakeHost(),{
  spec:{type:'multi_select',field:'p',options:['qiita']},value:[]});
 assert.deepEqual([...a.getValue()],[]);
 const b=ctx.FRBStringField.mount(fakeHost(),{
  spec:{type:'multi_select',field:'name'},value:'x'});
 assert.equal(b.getValue(),'x');
});

test('Markdown host binds caption port via _inlineTextTarget; empty deletes key',()=>{
 const editor=fs.readFileSync(
  path.join(studio,'components/markdown_editor/markdown_editor.js'),'utf8');
 assert.match(editor,/onCaptionEdit:\(label,captionPort\)=>this\._bindCaptionEdit\(entry,label,captionPort\)/);
 assert.match(editor,/_bindCaptionEdit\(entry,label/);
 assert.match(editor,/this\._inlineTextTarget\(label,\{value:getCaption\?\.\(\)\?\?''/);
 assert.match(editor,/if\(caption===''\)delete nextSpec\.caption;else nextSpec\.caption=caption;/);
 // Caption Enter confirms only (2026-12-29): the inline-edit input is
 // marked so the layout manager's capture yields every key to the
 // session instead of breaking the line.
 assert.match(editor,/input\.dataset\.frbInlineEdit='true'/);
 const layout=fs.readFileSync(
  path.join(studio,'components/component_layout_manager/component_layout_manager.js'),'utf8');
 assert.match(layout,/e\.target\?\.closest\?\.\('\[data-frb-inline-edit\]'\)/);
});

test('single-line Enter confirms only: TextBox and NumberBox blur, no layout break',()=>{
 const stringField=fs.readFileSync(
  path.join(studio,'components/editor_contract/string_field.js'),'utf8');
 assert.match(stringField,/e\.key==='Enter'[^}]*input\.blur\(\)/);
 const numberBox=fs.readFileSync(
  path.join(studio,'components/number_box/number_box.js'),'utf8');
 assert.match(numberBox,/e\.key==='Enter'[^}]*input\.blur\(\)/);
});

test('choice_combo multi confirm button is OK',()=>{
 const combo=fs.readFileSync(
  path.join(studio,'wwwroot/js/components/choice_combo/choice_combo.js'),'utf8');
 assert.match(combo,/apply=create\('button','','OK'\)/);
 assert.doesNotMatch(combo,/複数選択を確定/);
});

/* CD/name default (2026-12-29, aligned with combobox): candidates are
 * {cd,name} pairs; the name is shown, the CD array is saved.
 * valueField/labelField move the roles. Normalization stays inside
 * multi_select; choice_combo's {label,value,detail} shape is untouched
 * (Smart Search uses choice_combo directly). */
test('CD/name is the default: cd wins over value, name over label, CD in detail',()=>{
 const {normalizeOptions}=context().FRBMultiSelect;
 assert.deepEqual(
  normalizeOptions([{cd:'draft',name:'ドラフト',value:'x',label:'X'}])
   .map(o=>[o.value,o.label,o.detail]),
  [['draft','ドラフト','draft']]);
 // Legacy shapes still read as fallbacks.
 assert.deepEqual(
  normalizeOptions(['qiita',{value:'h',label:'hatena'},{id:'n',name:'note'}])
   .map(o=>[o.value,o.label]),
  [['qiita','qiita'],['h','hatena'],['n','note']]);
 // description beats the CD detail fallback.
 assert.equal(normalizeOptions([{cd:'a',name:'甲',description:'説明'}])[0].detail,'説明');
});

test('valueField/labelField parameters move the CD/name roles',()=>{
 const {normalizeOptions,resolveOptions}=context().FRBMultiSelect;
 const spec={valueField:'code',labelField:'title'};
 assert.deepEqual(
  normalizeOptions([{code:'A',title:'甲',cd:'ignored',name:'無視'}],spec)
   .map(o=>[o.value,o.label]),
  [['A','甲']]);
 const resolved=resolveOptions({...spec,options:[{code:'A',title:'甲'}]},null);
 assert.deepEqual(resolved.options.map(o=>o.value),['A']);
});

test('defaults are {cd,name} pairs',()=>{
 const strategy=context().FRBFieldRegistry.get('multi_select');
 assert.deepEqual(JSON.parse(JSON.stringify(strategy.defaults.options)),
  [{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]);
});

test('validateConfig: CD required, CD duplicates and bad key names rejected',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'multi_select',dataPath:'$',field:'x',caption:'x'};
 assert.throws(()=>K.validateConfig({...base,options:[{name:'CDなし'}]}));
 assert.throws(()=>K.validateConfig({...base,options:[{cd:'a',name:'甲'},{cd:'a',name:'乙'}]}));
 assert.throws(()=>K.validateConfig({...base,options:['a','a']}));
 assert.throws(()=>K.validateConfig({...base,options:[{cd:'a'}],valueField:'bad key!'}));
 assert.throws(()=>K.validateConfig({...base,options:[{cd:'a'}],labelField:42}));
 assert.equal(K.validateConfig({...base,valueField:'code',labelField:'title',
  options:[{code:'A',title:'甲'}]}).options.length,1);
 assert.throws(()=>K.validateConfig({...base,valueField:'code',
  options:[{code:'A'},{code:'A'}]}));
});

test('validateValue judges membership by CD, not by name',()=>{
 const strategy=context().FRBFieldRegistry.get('multi_select');
 const spec={type:'multi_select',options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]};
 assert.deepEqual([...strategy.validateValue(['draft','active'],spec)],['draft','active']);
 assert.throws(()=>strategy.validateValue(['ドラフト'],spec));
 const param={type:'multi_select',valueField:'code',options:[{code:'A',title:'甲'}]};
 assert.deepEqual([...strategy.validateValue(['A'],param)],['A']);
 assert.throws(()=>strategy.validateValue(['甲'],param));
});

test('options_core judges multi_select by CD (valueField), not by name',async()=>{
 const ctx=context();
 globalThis.FRBFieldRegistry=ctx.FRBFieldRegistry;
 try{
  const {checkValue}=await import('../../../tools/option_settings/options_core.mjs');
  const field={field:'statuses',type:'multi_select',
   options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]};
  checkValue(field,['draft','active'],['draft']);
  checkValue(field,[],['draft']);
  assert.throws(()=>checkValue(field,['ドラフト'],['draft']));
  assert.throws(()=>checkValue(field,['old'],['draft']));
  assert.throws(()=>checkValue(field,['draft','draft'],['draft']));
  // enumRef is the authority; the snapshot does not judge.
  checkValue({...field,enumRef:'studio.enum.lifecycle_status'},['anything'],['draft']);
  // valueField parameter moves the judged key.
  const param={field:'k',type:'multi_select',valueField:'code',
   options:[{code:'A',title:'甲'}]};
  checkValue(param,['A'],['A']);
  assert.throws(()=>checkValue(param,['甲'],['A']));
 }finally{delete globalThis.FRBFieldRegistry;}
});

test('mount: closed control shows names, value stays CD array',()=>{
 const ctx=captionContext();
 const host=fakeHost();
 const adapter=ctx.FRBMultiSelect.mount(host,{
  spec:{type:'multi_select',field:'statuses',caption:'状態',
   options:[{cd:'draft',name:'ドラフト'},{cd:'active',name:'有効'}]},
  value:['draft','active']});
 const input=host.children[1].children[0];
 assert.equal(input.value,'ドラフト, 有効');
 assert.deepEqual([...adapter.getValue()],['draft','active']);
 adapter.destroy();
});

test('enumRef set with default options left in spec: snapshot does not judge',()=>{
 // Same regression as combobox (2026-12-29): defaults left in the spec
 // after setting enumRef must not reject the enum's own CDs on the
 // registry validateValue path (no enumDefinitions).
 const K=context().FRBFieldRegistry;
 const strategy=K.get('multi_select');
 const spec={type:'multi_select',caption:'選択',
  enumRef:'studio.enum.boolean_onoff',options:strategy.defaults.options};
 assert.deepEqual([...strategy.validateValue(['false'],spec)],['false']);
 // With the enum asset supplied, membership is still judged by it.
 const asset=JSON.parse(fs.readFileSync(path.resolve(studio,
  '../FRB_Launch/FRB_Assets/enum_definitions/enum_def.json'),'utf8'));
 const {validateValue}=context().FRBMultiSelect;
 assert.deepEqual([...validateValue(['true','false'],spec,asset)],['true','false']);
 assert.throws(()=>validateValue(['無効'],spec,asset)); // name is not a value
});
