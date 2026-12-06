import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesVisibility,actionCaption,documentActions,resolveRowAction} from '../../components/generic_editor/field_contract.mjs';
import {composeDocument} from '../../components/generic_editor/document_core.mjs';
import {fileURLToPath} from 'node:url';
const read=key=>({platform:'note',empty:'',zero:0,flag:false})[key];
const rule={property:'platform',condition:'in',value:['hatena','note'],action_id:'html.preview'};
const action={caption:'記事参照',action_id:'markdown.preview',params:{field:'body_markdown',title_field:'title'},action_rules:[rule]};
test('common condition vocabulary, backwards-compatible declarations and invalid/missing values',()=>{
 for(const [cond,expected] of [[{condition:'in',value:['hatena','note']},true],[{condition:'not_in',value:['hatena','note']},false],[{condition:'in',value:['qiita']},false],[{condition:'not_in',value:['qiita']},true],[{condition:'equals',value:'note'},true],[{condition:'not_equals',value:'qiita'},true],[{condition:'empty'},false],[{condition:'not_empty'},true],[{condition:'in',value:'note'},false],[{condition:'not_in',value:[]},false],[{condition:'typo',value:'note'},false],[{condition:'equals',value:['note']},false]])assert.equal(matchesVisibility({property:'platform',...cond},read),expected,JSON.stringify(cond));
 assert.equal(matchesVisibility({field:'platform',in:['hatena','note']},read),true);
 assert.equal(matchesVisibility({source_field:'platform',values:['note']},read),true);
 assert.equal(matchesVisibility({field:'zero',equals:0},read),true);
 assert.equal(matchesVisibility({field:'flag',equals:false},read),true);
 assert.equal(matchesVisibility({property:'empty',condition:'empty'},read),true);
 assert.equal(matchesVisibility({property:'missing',condition:'not_in',value:['note']},read),false);
 assert.equal(matchesVisibility({property:'__proto__',condition:'empty'},read),false);
 assert.equal(matchesVisibility({all:[{property:'platform',condition:'in',value:['note']},{field:'flag',equals:false}]},read),true);
});
test('same condition rule selects captions and row action IDs; first match, default, unchanged source',()=>{
 const before=JSON.stringify(action);
 for(const platform of ['note','hatena','qiita','zenn',undefined]){const resolved=resolveRowAction(action,{platform});assert.equal(resolved.action_id,['note','hatena'].includes(platform)?'html.preview':'markdown.preview');assert.deepEqual(resolved.params,action.params);assert.equal(resolved.caption,action.caption);}
 assert.equal(JSON.stringify(action),before);assert.equal(resolveRowAction({...action,action_rules:[{...rule,action_id:'first'},rule]},{platform:'note'}).action_id,'first');
 assert.equal(resolveRowAction({...action,action_rules:[{...rule,condition:'typo'}]},{platform:'note'}).action_id,'markdown.preview');
 assert.equal(resolveRowAction(action,Object.create({platform:'note'})).action_id,'markdown.preview');
 assert.equal(resolveRowAction({...action,action_rules:[{...rule,property:'nested.platform'}]},{nested:{platform:'note'}}).action_id,'html.preview');
 assert.equal(resolveRowAction({action_id:'markdown.preview'},{platform:'note'}).action_id,'markdown.preview');
 const caption={id:'x',caption:'既定',script:'run',caption_rules:[{property:'platform',condition:'in',value:['hatena','note'],caption:'HTML'},{property:'platform',condition:'not_empty',caption:'記事'}]};
 const validated=documentActions({actions:[caption]})[0];assert.equal(actionCaption(validated,read),'HTML');assert.equal(actionCaption(validated,()=>undefined),'既定');assert.equal(actionCaption(validated,()=> 'qiita'),'記事');
 assert.throws(()=>documentActions({actions:[{...caption,caption_rules:[{property:'platform',condition:'in',value:'note',caption:'invalid'}]}]}));
});
test('default Treasure Box ViewDef uses existing nested ObjectArray and stringArray editors',async()=>{
 const documentFile=fileURLToPath(new URL('../../../FRB_Launch/defaults/frb_treasure_box.json',import.meta.url));const d=await composeDocument({documentFile,studioRoot:process.cwd()});
 assert.deepEqual(d.edited.data_sources[0].row_actions[0].action_rules,[]);
 const fields=d.viewDefs.explorer_action_rule.views[0].sections[0].fields;
 assert.equal(fields.find(f=>f.field==='value').type,'stringArray');assert.deepEqual(fields.find(f=>f.field==='action_id').options,['markdown.preview','html.preview']);
});
