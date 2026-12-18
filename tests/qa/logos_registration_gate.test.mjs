import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=new URL('../../',import.meta.url);
const read=p=>fs.readFileSync(fileURLToPath(new URL(p,root)),'utf8');
const def=JSON.parse(read('defs/frb/frb_fft_field_definition_sample_view_def_v0_1.json'));
const data=JSON.parse(read('fielddefs/samples/frb_fft_field_definition_sample_data_v0_1_analysis_dates.json'));
const gateSource=read('wwwroot/js/runtime/logos_registration_gate.js');
const saveSource=read('wwwroot/js/runtime/detail_save.js').split('async function runSaveOverwriteJson() {')[1].split('// v0.5-registry:')[0];
const accepted={status:'READY',mode:'draft_test',accepted:true,errors:[],checks:[{actual:{outcome:'ACCEPT'}}]};
const rejected={status:'READY',mode:'draft_test',accepted:false,errors:[{condition_id:'analysis_start_date_before_end_date',logos:'Logos',reason_code:'CROSS_FIELD_RELATION_REJECTED',operands:{left:{state:'VALUE',value:'2026-07-29'},right:{state:'VALUE',value:'2026-07-21'}}}],checks:[{actual:{outcome:'REJECT'}}]};
function setup(result=accepted, options={}){
  const events=[];
  const ctx=vm.createContext({
    sourceData:structuredClone(data),viewDef:structuredClone(def),
    currentDataApiUrl:'/api/data/sample.json',currentDataSourceKind:'data',
    lastLoadedDefName:data.view_def,selectedDefName:()=>data.view_def,
    applyHeaderEdits(){},ensureViewDefNameInData(){},$:()=>({open:false}),
    detailMode:'edit',selectedIndex:0,virtualDataArrayConfigOf:()=>[],
    writeBackVirtualDataEdits:async()=>{events.push(['writeback']);return []},
    setStatus:(...args)=>events.push(['status',...args]),
    showStudioConfirmDialog:(x)=>{events.push(['dialog',x]);return Promise.resolve(true)},
    window:{FRBStudioNativeHost:{
      isAvailable:()=>!options.unavailable,
      invoke:async(command,request)=>{events.push(['cv',command,request]);
        if(options.edit) ctx.sourceData.analysis_start_date='2030-01-01';
        return {success:true,stdout:JSON.stringify(result)};
      }},
      FrbJsonObjectUnsavedGuard:{captureSaveState:()=>({draftRevision:1}),markSavedState:()=>events.push(['saved']),refresh(){}}
    },
    fetch:async(url,request)=>{events.push(['post',url,request]);return {ok:true}},
    saveAsJson:(payload)=>events.push(['download',payload])
  });
  vm.runInContext(gateSource+'\nasync function runSaveOverwriteJson() {'+saveSource,ctx);
  return {ctx,events,run:()=>vm.runInContext('runSaveOverwriteJson()',ctx)};
}
test('reverse date rejects BEFORE POST/writeback/download',async()=>{
  const {ctx,events,run}=setup(rejected);
  assert.equal(await run(),false);
  assert.deepEqual(events.map(e=>e[0]),['cv','status','dialog']);
  assert.match(events[2][1].detail,/2026-07-29/);
  assert.equal(ctx.sourceData.analysis_start_date,'2026-07-29');
});
test('accepted exact checked snapshot gets posted',async()=>{
  const {ctx,events,run}=setup();
  ctx.sourceData.analysis_start_date='2026-07-20';
  assert.equal(await run(),true);
  const req=events.find(e=>e[0]==='cv')[2];
  const post=events.find(e=>e[0]==='post')[2];
  assert.equal(req.profile_id,'logos_registration_check');
  assert.equal(JSON.stringify(req.stdin_json.document),post.body);
  assert.equal(events.filter(e=>e[0]==='saved').length,1);
});
test('unresolved or unavailable transport cannot persist',async()=>{
  for(const [r,options] of [[{status:'UNRESOLVED',message:'error'},{}],[accepted,{unavailable:true}]]){
    const {events,run}=setup(r,options);
    assert.equal(await run(),false);
    assert.ok(events.some(e=>e[0]==='dialog'));
    assert.ok(!events.some(e=>e[0]==='post'||e[0]==='writeback'));
  }
});
test('no gate declaration keeps existing save route',async()=>{
  const {ctx,events,run}=setup();
  delete ctx.viewDef.cross_field_registration;
  assert.equal(await run(),true);
  assert.ok(!events.some(e=>e[0]==='cv'));
  assert.ok(events.some(e=>e[0]==='writeback'));
});
test('edit during CV blocks the stale save',async()=>{
  const {events,run}=setup(accepted,{edit:true});
  assert.equal(await run(),false);
  assert.ok(!events.some(e=>e[0]==='post'));
});
test('Save As is checked too',async()=>{
  for(const result of [accepted,rejected]){
    const {ctx,events,run}=setup(result);
    ctx.currentDataApiUrl=null;
    assert.equal(await run(),result.accepted);
    assert.equal(events.some(e=>e[0]==='download'),result.accepted);
  }
});
