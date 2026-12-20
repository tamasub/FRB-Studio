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

test('BooleanBox registers as type boolean with toggle/checkbox/radio controls',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('boolean');
 assert.equal(strategy.fence,'boolean-box');
 assert.equal(strategy.defaultValidationType,'studio.boolean.standard');
 assert.equal(strategy.valueKind,'boolean');
 assert.equal(strategy.emptyValue,false);
 // Legacy boolean fields without a control keep the existing select UI.
 assert.equal(strategy.handlesField({type:'boolean'}),false);
 for(const control of ['toggle','checkbox','radio'])
  assert.equal(strategy.handlesField({type:'boolean',control}),true);
 assert.equal(K.fence('boolean-box'),strategy);
});

test('control property definition rejects unknown presentations',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'boolean',dataPath:'$',field:'published',caption:'公開する'};
 for(const control of ['toggle','checkbox','radio'])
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
});

test('asset manifest loads boolean_box script and style',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/boolean_box\/boolean_box\.js/);
 assert.match(assets,/\/components\/boolean_box\/boolean_box\.css/);
});
