import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('../aggregation_view.js',import.meta.url),'utf8'),ctx);
const definition=(...args)=>JSON.parse(JSON.stringify(ctx.FRBAggregationView.definition(...args)));
const fields=Object.freeze([
 Object.freeze({field:'service',caption:'サービス',width:85,type:'text'}),
 Object.freeze({field:'country',caption:'国',width:120,type:'text'}),
 Object.freeze({field:'pv',caption:'閲覧数',width:90,type:'number',value:'=example()'}),
 Object.freeze({field:'__frb_count',caption:'既存件数',width:110,type:'number'}),
 Object.freeze({field:'pv_sum',caption:'既存合計',width:120,type:'number'})
]);
test('項目定義の組み立て: 選択順・幅・型の継承と元定義の保持',()=>{
 const original=JSON.stringify(fields),d=definition(fields,['country','service'],[null,'pv']);
 assert.deepEqual(d.columns.map(f=>[f.field,f.caption,f.width,f.type]),[['country','国',120,'text'],['service','サービス',85,'text'],['__frb_count_','件数',80,'number'],['pv','閲覧数',90,'number']]);
 assert.deepEqual(d.metrics,[{operator:'count',as:'__frb_count_'},{operator:'sum',field:'pv',as:'pv'}]);
 assert.equal(Object.hasOwn(d.columns[3],'value'),false);assert.equal(JSON.stringify(fields),original);
});
test('数値項目を軸とSUMの両方に使う場合も出力項目名が衝突しない',()=>{
 const d=definition(fields,['pv','__frb_count'],['pv',null,'__frb_count']);
 assert.deepEqual(d.columns.map(f=>f.field),['pv','__frb_count','pv_sum_','__frb_count_','__frb_count_sum']);
 assert.deepEqual(d.metrics.map(m=>m.as),['pv_sum_','__frb_count_','__frb_count_sum']);
});
test('軸0個・件数のみでもViewDefを作れる',()=>{
 assert.deepEqual(definition([],[],[null]),{columns:[{field:'__frb_count',caption:'件数',width:80,type:'number'}],metrics:[{operator:'count',as:'__frb_count'}]});
});
