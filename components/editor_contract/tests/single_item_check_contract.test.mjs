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

function context({withStudio=true}={}){
 const ctx=vm.createContext({console});
 ctx.globalThis=ctx;
 load(ctx,'wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js');
 if(withStudio){
  load(ctx,'wwwroot/js/services/definition/definition_verification_common.js');
  load(ctx,'wwwroot/js/services/definition/field_contract_resolver.js');
  load(ctx,'wwwroot/js/services/definition/definition_value_validator.js');
 }
 load(ctx,'components/editor_contract/single_item_check.js');
 return ctx;
}
const item={field_path:'text_value',validation_type:'studio.string.single_line',constraint_overrides:{}};

test('single-line value is ACCEPT, line break is REJECT, synchronously',()=>{
 const {checkValue}=context().FRBLogosSingleItemCheck.create({itemDefinition:item,registry});
 assert.equal(checkValue('abc').outcome,'ACCEPT');
 assert.equal(checkValue('a\nb').outcome,'REJECT');
 assert.equal(checkValue(123).outcome,'REJECT');
});

test('constraint_overrides narrow the item definition',()=>{
 const {checkValue}=context().FRBLogosSingleItemCheck.create({
  itemDefinition:{...item,constraint_overrides:{empty_string_allowed:false,maximum_length:3}},registry});
 assert.equal(checkValue('').outcome,'REJECT');
 assert.equal(checkValue('abcd').outcome,'REJECT');
 assert.equal(checkValue('abc').outcome,'ACCEPT');
});

test('without Registry or Studio delegate the result is UNRESOLVED, never ACCEPT',()=>{
 const noRegistry=context().FRBLogosSingleItemCheck.create({itemDefinition:item,registry:null});
 assert.equal(noRegistry.checkValue('abc').outcome,'UNRESOLVED');
 const noStudio=context({withStudio:false}).FRBLogosSingleItemCheck.create({itemDefinition:item,registry});
 assert.equal(noStudio.checkValue('abc').outcome,'UNRESOLVED');
});

test('unknown validation_type does not pass',()=>{
 const {checkValue}=context().FRBLogosSingleItemCheck.create({
  itemDefinition:{field_path:'x',validation_type:'studio.string.unknown',constraint_overrides:{}},registry});
 assert.notEqual(checkValue('abc').outcome,'ACCEPT');
});

test('assertValue throws only on REJECT; UNRESOLVED is not a failure',()=>{
 const api=context().FRBLogosSingleItemCheck;
 assert.equal(api.assertValue({itemDefinition:item,registry,value:'abc'}),'abc');
 assert.throws(()=>api.assertValue({itemDefinition:item,registry,value:'a\nb'}));
 // Registry not supplied: cannot judge, must not surface as a red error.
 assert.equal(api.assertValue({itemDefinition:item,registry:null,value:'abc'}),'abc');
});

test('server serves the Validation Type Registry via the named asset catalog',()=>{
 const source=fs.readFileSync(path.join(studio,'tools/option_settings/server.mjs'),'utf8');
 const catalog=JSON.parse(fs.readFileSync(path.join(studio,'wwwroot/js/components/common_named_asset_resolver/asset_sources.json'),'utf8'));
 assert.match(source,/namedAssetRoutes\(\)/);
 assert.match(source,/readAssetBytes\(assetRoutes\.get\(u\.pathname\),coreArgs\)/);
 assert.deepEqual(catalog.assets['studio.validation_type.registry'].locations,[{root:'studio',path:'data/json/config/validation_type_registry_v0_1.json'}]);
 assert.ok(catalog.assets['studio.validation_type.registry'].legacy_routes.includes('/data/json/config/validation_type_registry_v0_1.json'));
});

test('TextBox registration names no check function',()=>{
 const source=fs.readFileSync(path.join(studio,'components/text_box/text_box.js'),'utf8');
 assert.doesNotMatch(source,/validateString|validateSingleLineString|validateValue/);
 assert.match(source,/defaultValidationType:'studio\.string\.single_line'/);
});

test('string_field blocks REJECT at beforeinput and never during IME composition',()=>{
 const source=fs.readFileSync(path.join(studio,'components/editor_contract/string_field.js'),'utf8');
 assert.match(source,/beforeinput/);
 assert.match(source,/composing\|\|e\.isComposing/);
 assert.match(source,/compositionend/);
 assert.match(source,/startsWith\('delete'\)/);
});

const userIdDefinitions={user_id:{caption:'ユーザID',validation_type:'studio.string.identifier',
 constraint_overrides:{required:true,minimum_length:3,maximum_length:20}}};

test('document-local item definition resolves by plain name; common namespace stays unresolved without common assets',()=>{
 const api=context().FRBLogosSingleItemCheck;
 const local=api.resolveItemDefinition({itemDefinitionId:'user_id',documentItemDefinitions:userIdDefinitions});
 assert.equal(local.status,'RESOLVED');assert.equal(local.namespace,'document');
 const common=api.resolveItemDefinition({itemDefinitionId:'common.user_id',documentItemDefinitions:userIdDefinitions});
 assert.equal(common.status,'UNRESOLVED_COMMON');
 const supplied=api.resolveItemDefinition({itemDefinitionId:'common.user_id',commonItemDefinitions:{'common.user_id':userIdDefinitions.user_id}});
 assert.equal(supplied.status,'RESOLVED');assert.equal(supplied.namespace,'common');
 assert.equal(api.resolveItemDefinition({itemDefinitionId:'missing',documentItemDefinitions:userIdDefinitions}).status,'NOT_FOUND');
});

test('user_id item definition: input-time blocks max length and leading digit, final judgement rejects under 3',()=>{
 const api=context().FRBLogosSingleItemCheck;
 const {definition}=api.itemDefinitionFor({spec:{field:'user_id',item_definition:'user_id'},documentItemDefinitions:userIdDefinitions});
 const {checkValue,checkFinalValue}=api.create({itemDefinition:definition,registry});
 assert.equal(checkValue('tamasub364').outcome,'ACCEPT');
 assert.equal(checkValue('a'.repeat(21)).outcome,'REJECT');
 assert.equal(checkValue('1abc').outcome,'REJECT');
 // Typing the first characters must not be trapped by minimum_length.
 assert.equal(checkValue('t').outcome,'INCOMPLETE');
 assert.equal(checkValue('ta').outcome,'INCOMPLETE');
 assert.equal(checkFinalValue('ta').outcome,'REJECT');
 assert.equal(checkFinalValue('').outcome,'REJECT');
 assert.throws(()=>api.assertValue({itemDefinition:definition,registry,value:'ta'}));
});

test('error banner font matches the input font',()=>{
 const css=fs.readFileSync(path.join(studio,'components/generic_editor/editor.css'),'utf8');
 assert.match(css,/#status\.error[^{]*\{[^}]*font:600 12px\/1\.35 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif!important/);
});

test('editor page cache-busts editor.css so WebView cannot keep stale banner styles',()=>{
 const html=fs.readFileSync(path.join(studio,'tools/option_settings/web/index.html'),'utf8');
 assert.match(html,/href="\/editor\.css\?v=/);
});
