// Tests the Studio adapter + canonical value path without running business actions.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const extract=(p,from,to)=>{const s=src(p);const a=s.indexOf('function '+from+'('),b=s.indexOf('function '+to+'(',a+1);assert(a>=0&&b>a);return s.slice(a,b);};
function harness() {
  class Element extends EventTarget {
    constructor(tag){super();this.tagName=tag.toUpperCase();this.dataset={};this.children=[];this.attrs={};this.value='';this.disabled=false;}
    appendChild(e){this.children.push(e);e.parent=this;return e;}
    hasAttribute(key){return key in this.attrs;}
    getAttribute(key){return this.attrs[key]??null;}
    setAttribute(key,value){this.attrs[key]=value;}
    closest(sel){return this.matches?.(sel)?this:this.parent?.closest(sel)??null;}
    querySelectorAll(){return this.children.flatMap(el=>[...(el.dataset.field?[el]:[]),...el.querySelectorAll()]);}
  }
  const assets=[],mounted=[],doc={createElement:tag=>new Element(tag),head:{appendChild(el){assets.push(el.src??el.href);queueMicrotask(()=>el.onload());}}};
  const window={FRBStudioNativeHost:{isAvailable:()=>true},FRBKeyboarderExWeb:{},FRBChoiceCombo:{},FRBLogosEditor:{mount(root,options){
    root.matches=s=>s==='[data-frb-editor-enter]';
    const input=root.appendChild(new Element('input'));input.value=String(options.initialValue);input.type='text';input.disabled=options.disabled;
    const editor={input,options,getControlElement:()=>input,setValue(v){input.value=String(v??'');},destroy(){this.destroyed=true;root.children=[];}};
    mounted.push(editor);return editor;
  }}};
  const form=new Element('form'),fields=[];
  const context=vm.createContext({window,document:doc,Event,normalizeArray:v=>Array.isArray(v)?v:[v],HTMLSelectElement:class{},wantsRadioControl:()=>false,gridDef:()=>({fields}),detailMode:'edit',$:()=>form});
  const run=s=>vm.runInContext(s,context);
  for(const p of ['wwwroot/js/core/registry.js','wwwroot/js/renderers/field_control_registry.js','wwwroot/js/renderers/logos_field_control.js'])run(src(p));
  const f='wwwroot/js/renderers/field_controls.js',g='wwwroot/js/renderers/grid_detail.js',d='wwwroot/js/core/data_utils.js';
  run(extract(f,'createTextLikeControlElement','createRadioControlElement')+extract(f,'createInput','isFieldVisibleInDetail')+extract(f,'convertValue','formatNumber'));
  run(extract(g,'detailEditableControls','getControlValue')+extract(g,'getControlValue','pasteCopiedRowToForm')+extract(g,'applyDetailInputsToRow','applyDetailInputsToSelectedRow'));
  run(src(d).split('function hasOwnByPath')[0]); // get/setByPath
  run("registerFieldControl('text',createTextLikeControlElement)");
  return {run,context,form,fields,assets,mounted,window};
}
test('prepare only when requested, native asset mapping once, type/editor registrations',async()=>{
  const h=harness();
  await h.run("prepareFieldControlsForViewDef({fields:[{field:'plain',type:'text'}]})");assert.equal(h.assets.length,0);
  await h.run("Promise.all([prepareFieldControlsForViewDef({fields:[{field:'a',type:'logos-editor'},{field:'b',type:'text',editor:'logos-editor'}]}),prepareFieldControlsForViewDef({fields:[{field:'c',type:'logos-editor'}]})])");
  assert.equal(h.assets.length,6);assert.equal(new Set(h.assets).size,6);
  assert(h.assets.every(u=>/^https:\/\/frb-studio-(logos-editor|keyboarder)\.local\//.test(u)));
});
test('canonical editable inputs, exact values at apply, readonly, normal text, completion and lifecycle',async()=>{
  const h=harness();
  h.fields.push({field:'a',type:'logos-editor'},{field:'b',type:'text',editor:'logos-editor'},{field:'lock',type:'logos-editor',readonly:true},{field:'plain',type:'text'});
  await h.run("prepareFieldControlsForViewDef(gridDef())");
  h.context.row={a:'元の記述',b:'他の記述',lock:'固定',plain:'旧'};
  for(const field of h.fields){h.context.field=field;h.form.appendChild(h.run("createInput(field,row[field.field],'detail')"));}
  const controls=h.run('detailEditableControls()'),[a,b,lock,plain]=controls;
  assert.equal(controls.length,4);assert.equal(h.mounted.length,3);assert.equal(a.dataset.type,'logos-editor');assert.equal(b.dataset.type,'text');
  assert.equal(lock.disabled,true);assert.equal(h.mounted[2].options.disabled,true);
  assert.equal(h.run("fieldControlOwnsEnter(detailEditableControls()[0])"),true);
  assert.equal(h.run("fieldControlOwnsEnter(detailEditableControls()[3])"),false);
  let events=[];for(const k of ['input','change'])a.addEventListener(k,()=>events.push(k));
  a.value='$.left <= $.right';h.mounted[0].options.onChange(a.value,'input');assert.deepEqual(events,[]);
  h.mounted[0].options.onChange(a.value,'selection');assert.deepEqual(events,['input','change']);
  h.run("setControlValue(detailEditableControls()[1],'日本語.比較(値)')");plain.value='新';lock.value='改変不可';
  assert.equal(h.context.row.a,'元の記述');
  h.run('applyDetailInputsToRow(row)');
  assert.deepEqual(h.context.row,{a:'$.left <= $.right',b:'日本語.比較(値)',lock:'固定',plain:'新'});
  h.context.field=h.fields[0];assert.equal(h.run("createInput(field,'検索文字','search').children[1].value"),'検索文字');assert.equal(h.mounted.length,3);
  h.run('disposeFieldControlEditors($())');assert(h.mounted.every(e=>e.destroyed));assert.equal(a._studioFieldEditor,undefined);
});

test('linked single-field document drives Logos choices without persisting derived catalog',async()=>{
  const h=harness();
  const view=JSON.parse(src('defs/fielddefs/cross_field_logos_definitions_view_def_v0_1.json'));
  const data=JSON.parse(src('fielddefs/samples/cross_field_logos_compare_v0_1.json'));
  const single=JSON.parse(src('fielddefs/'+data.field_definition_ref));
  const initialView=JSON.stringify(view),initialData=JSON.stringify(data);
  const catalogRef=view.views[0].sections[1].fields.find(f=>f.field==='logos').edit.logosCatalogRef;
  const catalog=JSON.parse(src('fielddefs/'+catalogRef)), initialCatalog=JSON.stringify(catalog);
  const runtime=src('wwwroot/js/runtime/load_runtime.js');
  h.run(runtime.slice(runtime.indexOf('function normalizeRuntimeFieldDefinitionRef('),runtime.indexOf('async function loadRuntimeFieldDefinitionContext(')));
  let requests=[];
  h.context.fetchJson=async url=>{requests.push(url);return url.endsWith(catalogRef)?catalog:single;};
  Object.assign(h.context,{view,data,field:view.views[0].sections[1].fields.find(f=>f.field==='logos')});
  await h.run('prepareFieldControlsForViewDef(view,data)');
  h.form.appendChild(h.run("createInput(field,data.cross_field_constraints[0].logos,'detail')"));
  assert.deepEqual(requests,['/api/fielddefs/'+catalogRef,'/api/fielddefs/'+data.field_definition_ref]);
  const paths=h.mounted[0].options.catalog.context.choice_sets.field_paths;
  assert.deepEqual([...paths].map(v=>v.value),single.field_definitions.map(f=>f.field_path.slice(2)));
  assert.deepEqual([...paths].map(v=>v.field_path),single.field_definitions.map(f=>f.field_path));
  assert.equal(JSON.stringify(view),initialView);assert.equal(JSON.stringify(data),initialData);assert.equal(JSON.stringify(catalog),initialCatalog);
  assert(!('field_definitions' in data));assert(data.cross_field_constraints.every(r=>!('operator' in r)&&!('left_field_path' in r)));
  single.field_definitions.push({field_path:'$.new_field',validation_type:'studio.integer.signed'});
  await h.run('prepareFieldControlsForViewDef(view,data)');
  h.form.appendChild(h.run("createInput(field,'','detail')"));
  assert(h.mounted[1].options.catalog.context.choice_sets.field_paths.some(p=>p.value==='new_field'&&p.field_path==='$.new_field'));
  assert.equal(requests.length,4);
  single.field_definitions.push({field_path:'$.new_field',validation_type:'studio.integer.signed'});
  await assert.rejects(h.run('prepareFieldControlsForViewDef(view,data)'),/重複/);
  h.context.bad={...data,field_definition_ref:'../bad.json'};
  await assert.rejects(h.run('prepareFieldControlsForViewDef(view,bad)'),/パスが不正/);
});

test('actual FFT registration definition references its own view and field assets; root names are not JSONPath',async()=>{
  const h=harness();
  const data=JSON.parse(src('fielddefs/samples/frb_fft_measurement_cross_field_logos_v0_1.json'));
  const view=JSON.parse(src('defs/'+data.view_def));
  const target=JSON.parse(src('defs/'+data.target_view_def));
  const fields=JSON.parse(src('fielddefs/'+data.field_definition_ref));
  assert.equal(target.item_definition_ref,data.field_definition_ref);
  assert.equal(fields.target_document_type,data.target_document_type);
  assert.equal(fields.target_schema_version,data.target_schema_version);
  const legacy=fields.cross_field_constraints[0],check=data.cross_field_constraints[0];
  assert.equal(check.id,legacy.id);
  assert.equal(check.unset_policy,legacy.unset_policy);
  assert.equal(check.logos,'全画面項目.関連項目チェック.<(analysis_start_date,analysis_end_date)');
  const targetHeader=target.views[0].sections.find(s=>s.dataPath==='$');
  for(const name of ['analysis_start_date','analysis_end_date'])assert(targetHeader.fields.some(f=>f.field===name));
  const catalogRef=view.views[0].sections[1].fields.find(f=>f.field==='logos').edit.logosCatalogRef;
  const catalog=JSON.parse(src('fielddefs/'+catalogRef));
  const runtime=src('wwwroot/js/runtime/load_runtime.js');
  h.run(runtime.slice(runtime.indexOf('function normalizeRuntimeFieldDefinitionRef('),runtime.indexOf('async function loadRuntimeFieldDefinitionContext(')));
  h.context.fetchJson=async url=>url.endsWith(catalogRef)?catalog:fields;
  Object.assign(h.context,{view,data,field:view.views[0].sections[1].fields.find(f=>f.field==='logos')});
  await h.run('prepareFieldControlsForViewDef(view,data)');
  h.form.appendChild(h.run("createInput(field,data.cross_field_constraints[0].logos,'detail')"));
  const options=h.mounted[0].options.catalog.context.choice_sets.field_paths;
  assert.equal(options.find(o=>o.value==='analysis_start_date').field_path,'$.analysis_start_date');
  assert.equal(options.find(o=>o.value==='analysis_end_date').field_path,'$.analysis_end_date');
  assert(options.some(o=>o.value==='measurement_sessions[].peak_frequency_hz'));
  assert(options.some(o=>o.value==='acceptance_thresholds[].peak_frequency_hz'));
  assert(!options.some(o=>o.value.startsWith('$.')));
});
