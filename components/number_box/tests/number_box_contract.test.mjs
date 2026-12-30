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
 load(ctx,'components/number_box/number_box.js');
 return ctx;
}
const definitions={
 age:{caption:'年齢',validation_type:'studio.integer.non_negative',
  constraint_overrides:{required:true,nullable:false,
   minimum:{value:0,inclusive:true},maximum:{value:150,inclusive:true}},
  unit:'歳',default_value:0},
 score:{caption:'点数',validation_type:'studio.number.standard',
  constraint_overrides:{required:true,nullable:false,
   minimum:{value:10,inclusive:true},maximum:{value:100,inclusive:true}}}};
const portFor=(ctx,id)=>{
 const strategy=ctx.FRBFieldRegistry.get('number');
 const {definition}=ctx.FRBLogosSingleItemCheck.itemDefinitionFor({
  spec:{field:id,item_definition:id},documentItemDefinitions:definitions,
  defaultValidationType:strategy.defaultValidationType,
  defaultConstraintOverrides:strategy.defaultConstraintOverrides});
 return {definition,...ctx.FRBLogosSingleItemCheck.create({itemDefinition:definition,registry})};
};

test('NumberBox registers as type number, valueKind number, numeric empty value',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('number');
 assert.equal(strategy.fence,'number-box');
 assert.equal(strategy.defaultValidationType,'studio.number.standard');
 assert.equal(strategy.valueKind,'number');
 assert.equal(strategy.emptyValue,0);
 assert.equal(K.fence('number-box'),strategy);
});

test('number-box fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'number',dataPath:'$.data',field:'age',caption:'年齢',placeholder:'0〜150',item_definition:'age'};
 assert.deepEqual({...K.parse(K.source(spec))},{...spec});
});

test('catalog binds number leaves only to number components',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{age:36,title:'x',published:true}},[]);
 assert.equal(meta.values['data.age'],36);
 assert.equal(meta.kinds['data.age'],'number');
 assert.equal(K.assertTarget(meta,'data.age','number'),'data.age');
 assert.throws(()=>K.assertTarget(meta,'data.age','string'));
 assert.throws(()=>K.assertTarget(meta,'data.age','boolean'));
 assert.throws(()=>K.assertTarget(meta,'data.title','number'));
 assert.throws(()=>K.assertTarget(meta,'data.published','number'));
});

test('age definition: over-maximum, decimal and negative are input-time REJECT',()=>{
 const {checkValue,checkFinalValue}=portFor(context(),'age');
 for(const ok of [0,36,150])assert.equal(checkValue(ok).outcome,'ACCEPT');
 assert.equal(checkValue(151).outcome,'REJECT');
 assert.equal(checkValue(1.5).outcome,'REJECT');
 assert.equal(checkValue(-1).outcome,'REJECT');
 assert.equal(checkValue('36').outcome,'REJECT'); // no implicit conversion
 assert.equal(checkFinalValue(null).outcome,'REJECT');
});

test('below minimum is INCOMPLETE while typing, REJECT at final judgement',()=>{
 const {checkValue,checkFinalValue}=portFor(context(),'score');
 // Typing "1" towards minimum 10 must not be trapped.
 assert.equal(checkValue(1).outcome,'INCOMPLETE');
 assert.equal(checkFinalValue(1).outcome,'REJECT');
 assert.equal(checkValue(10).outcome,'ACCEPT');
 assert.equal(checkValue(101).outcome,'REJECT');
});

test('item definition carries unit and initial value to the component',()=>{
 const {definition}=portFor(context(),'age');
 assert.equal(definition.caption,'年齢');
 assert.equal(definition.unit,'歳');
 assert.equal(definition.default_value,0);
});

test('typing text: incomplete states, parse, full-width normalisation',()=>{
 const {parseText,incompleteText,normalizeText}=context().FRBNumberBox;
 for(const text of ['','-','-.','.'])assert.equal(incompleteText(text),true);
 assert.equal(parseText(''),null);
 assert.equal(parseText('-'),null);
 assert.equal(parseText('1.'),1);
 assert.equal(parseText('-.5'),-0.5);
 assert.equal(parseText('36'),36);
 assert.equal(parseText('1.2.3'),null);
 assert.equal(parseText('12a'),null);
 assert.equal(parseText('1e3'),null);
 assert.equal(normalizeText('３６'), '36');
 assert.equal(normalizeText('－１．５'),'-1.5');
});

test('NumberBox names no check function; check goes through the port',()=>{
 const source=fs.readFileSync(path.join(studio,'components/number_box/number_box.js'),'utf8');
 assert.doesNotMatch(source,/validateValue|DefinitionValueValidator|FieldContractResolver/);
 assert.match(source,/checkValue\(parsed\)/);
 assert.match(source,/beforeinput/);
 assert.match(source,/composing\|\|e\.isComposing/);
 assert.match(source,/defaultValidationType:'studio\.number\.standard'/);
});

test('NumberBox frame and font are the string_field frame and font',()=>{
 const css=fs.readFileSync(path.join(studio,'components/number_box/number_box.css'),'utf8');
 const stringCss=fs.readFileSync(path.join(studio,'components/editor_contract/string_field.css'),'utf8');
 assert.match(stringCss,/font:12px\/1\.35 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif/);
 assert.match(css,/\.frb-number-unit\{flex:none;font:inherit/);
 const source=fs.readFileSync(path.join(studio,'components/number_box/number_box.js'),'utf8');
 assert.match(source,/classList\.add\('frb-string-field','frb-number-field'/);
});

test('asset manifest loads number_box script and style',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/number_box\/number_box\.js/);
 assert.match(assets,/\/components\/number_box\/number_box\.css/);
});

test('Form gather accepts the numeric value NumberBox returns',()=>{
 const editor=fs.readFileSync(path.join(studio,'components/generic_editor/editor.js'),'utf8');
 assert.match(editor,/field\.type==='number'\) \{if\(typeof value==='string'\)/);
 assert.match(editor,/typeof value!=='number'\|\|!Number\.isFinite\(value\)/);
 // Legacy edit.min/max/step declarations reach the check port.
 assert.match(editor,/studio\.integer\.signed/);
});

test('format definition asset reference reaches the component (カンマ編集)',()=>{
 const amount={caption:'金額',validation_type:'studio.integer.non_negative',
  constraint_overrides:{required:true,nullable:false,
   minimum:{value:0,inclusive:true},maximum:{value:999999999,inclusive:true}},
  unit:'円',default_value:0,format:'studio.format.integer'};
 const {definition}=context().FRBLogosSingleItemCheck.itemDefinitionFor({
  spec:{field:'amount',item_definition:'amount'},
  documentItemDefinitions:{amount}});
 assert.equal(definition.format,'studio.format.integer');
 assert.equal(definition.unit,'円');
});

test('comma text parses to the same numeric value',()=>{
 const {parseText,normalizeText}=context().FRBNumberBox;
 assert.equal(parseText('130,000,000'),130000000);
 assert.equal(normalizeText('１３０，０００'), '130,000');
});

test('NumberBox displays via value_formatter, edits raw, value stays numeric',()=>{
 const source=fs.readFileSync(path.join(studio,'components/number_box/number_box.js'),'utf8');
 assert.match(source,/formatDefinitions/);
 assert.match(source,/FRBValueFormatter\.format\(parsed,def\)/);
 assert.match(source,/resolveInLayers/);
 assert.match(source,/addEventListener\('focus'/);
 assert.match(source,/addEventListener\('blur'/);
 assert.match(source,/key:'format',label:'表示形式'/);
 // Suffix-carrying formats hide the unit span (no double unit).
 assert.match(source,/def\?\.suffix\?'':/);
});

test('host supplies format definitions; asset manifest loads value_formatter for Form',()=>{
 const editor=fs.readFileSync(path.join(studio,'components/generic_editor/editor.js'),'utf8');
 assert.match(editor,/loadFormatDefinitions/);
 assert.match(editor,/\/frb-named-assets\/studio\.format\.registry/);
 assert.match(editor,/formatDefinitions:this\.formatDefinitions/);
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/value_formatter\/value_formatter\.js/);
 const server=fs.readFileSync(path.join(studio,'tools/option_settings/server.mjs'),'utf8');
 assert.match(server,/readAssetBytes\(assetRoutes\.get\(u\.pathname\),coreArgs\)/);
 const catalog=JSON.parse(fs.readFileSync(path.join(studio,'wwwroot/js/components/common_named_asset_resolver/asset_sources.json'),'utf8'));
 assert.deepEqual(catalog.assets['studio.format.registry'].locations,[
  {root:'launch',path:'FRB_Assets/format_definitions/format_def.json'},
  {root:'system',path:'format_def.json'}
 ]);
 assert.ok(catalog.assets['studio.format.registry'].legacy_routes.includes('/frb-assets/format_definitions/format_def.json'));
});

/* Caption direct editing (2026-12-29): mount port contract, same as
 * string_field/multi_select. The component hands the host its label
 * element, getCaption ('' when the spec has no caption, so editing
 * starts empty rather than from the fallback display), and render
 * restoring the displayed caption. */
function fakeElement(tag){
 return {tagName:tag.toUpperCase(),children:[],dataset:{},style:{},
  classList:{add(){},toggle(){},contains:()=>false},
  setAttribute(k,v){this[k]=v;},getAttribute:()=>null,addEventListener(){},
  append(...nodes){this.children.push(...nodes);},
  get childElementCount(){return this.children.length;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false,hidden:false};
}
function fakeHost(){
 const host=fakeElement('div');
 host.ownerDocument={createElement:tag=>fakeElement(tag),activeElement:null};
 return host;
}
function captionContext(){
 const ctx=context();
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 return ctx;
}

test('NumberBox hands caption port: label, empty getCaption, render restores',()=>{
 const ctx=captionContext();
 let port=null,labelEl=null;
 const adapter=ctx.FRBNumberBox.mount(fakeHost(),{
  spec:{type:'number',field:'age'},value:36,
  itemDefinition:{caption:'年齢'},
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),''); // unspecified: start empty, not fallback
 assert.equal(labelEl.textContent,'年齢'); // fallback display stays
 labelEl.textContent='編集中';
 port.render();
 assert.equal(labelEl.textContent,'年齢');
 assert.equal(adapter.getValue(),36); // render does not touch the value
 adapter.destroy();
});

test('NumberBox getCaption returns the spec caption when written',()=>{
 const ctx=captionContext();
 let port=null,labelEl=null;
 ctx.FRBNumberBox.mount(fakeHost(),{
  spec:{type:'number',field:'age',caption:'年齢（Markdown）'},value:36,
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.equal(port.getCaption(),'年齢（Markdown）');
 assert.equal(labelEl.textContent,'年齢（Markdown）');
});

test('NumberBox without caption port still mounts (Form host)',()=>{
 const ctx=captionContext();
 const adapter=ctx.FRBNumberBox.mount(fakeHost(),{
  spec:{type:'number',field:'age',caption:'年齢'},value:36});
 assert.equal(adapter.getValue(),36);
 adapter.destroy();
});

/* Value anchor (2026-12-30): the document caret aligns to the
 * control row, not the caption. Same declaration as string_field. */
test('NumberBox declares the value anchor on its control row',()=>{
 const ctx=captionContext(),host=fakeHost();
 ctx.FRBNumberBox.mount(host,{spec:{type:'number',field:'age'},value:36});
 const row=host.children[1];
 assert.equal(row['data-frb-flow-value-anchor'],'true');
});
