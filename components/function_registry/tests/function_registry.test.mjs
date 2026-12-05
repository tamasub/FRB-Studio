import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function load(){const c=vm.createContext({});for(const file of ['function_registry.js','supported_functions.js','expression_evaluator.js'])vm.runInContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),c);c.window=c;vm.runInContext(readFileSync(new URL('../../data_source/data_source.js',import.meta.url),'utf8'),c);return c;}
const formula='=max([created_at],[updated_at])';
test('max: actual timestamp, timezone, missing values, raw dates unchanged',()=>{
 const c=load(),e=c.FRBExpressionEvaluator;const run=e.compile(formula,{type:'datetime',fields:new Set(['created_at','updated_at'])});
 const row=Object.freeze({created_at:'2026-12-05T12:00:00+09:00',updated_at:'2026-12-05T04:00:00Z'});
 assert.equal(run(row),row.updated_at);assert.equal(run({created_at:row.created_at}),row.created_at);assert.equal(run({updated_at:row.updated_at,created_at:null}),row.updated_at);assert.equal(run({}),null);assert.equal(run({created_at:'',updated_at:null}),null);assert.throws(()=>run({created_at:'bad'}),/ISO/);assert.throws(()=>run({created_at:'2026-02-30T12:00:00+09:00'}),/ISO/);
});
test('max numbers, whitespace and multiple arguments; no arbitrary execution',()=>{
 const c=load(),e=c.FRBExpressionEvaluator;assert.equal(e.evaluate(' = MAX ( [a] , [b], [c] ) ',{a:-2,b:0,c:-9},{type:'number'}),0);assert.equal(e.evaluate('=max([a],[b])',{a:2,b:10},{type:'number'}),10);assert.throws(()=>e.evaluate('=max([a],[b])',{a:'10',b:2},{type:'number'}),/数値/);
 for(const exp of ['=max([a])','=min([a],[b])','=max([a],2)','=max([a],[b]);alert(1)','=max([a],max([b],[c]))'])assert.throws(()=>e.compile(exp,{type:'number'}));
 assert.throws(()=>e.compile('=max([a],[b])',{type:'text'}),/対応/);assert.throws(()=>e.compile('=max([a],[b])',{type:'number',fields:new Set(['a'])}),/参照項目/);assert.equal(e.evaluate('=max([a],[b])',Object.create({a:99}),{type:'number'}),null);
});
test('one registry provides serializable metadata, independent registry can accept new provider',()=>{
 const c=load(),{standard,FunctionRegistry}=c.FRBFunctionRegistry;const catalog=standard.catalog();assert.equal(catalog.functions.length,1);assert.equal(catalog.functions[0].id,'max');assert.ok(!('execute' in catalog.functions[0]));assert.ok(JSON.stringify(catalog).includes('最新'));catalog.functions[0].supportedTypes.length=0;assert.equal(standard.describe('max').supportedTypes.length,2);
 const overlay=new FunctionRegistry();overlay.registerFunction({id:'独自関数',supportedTypes:['number'],minArgs:1,maxArgs:1,nullPolicy:'ignore',execute:v=>v[0]+1});assert.equal(c.FRBExpressionEvaluator.evaluate('=独自関数([a])',{a:4},{registry:overlay,type:'number'}),5);assert.throws(()=>overlay.registerFunction({id:'独自関数',supportedTypes:['number'],minArgs:1,maxArgs:1,execute:()=>0}),/重複/);
});
test('adapter projects computed field without changing raw rows; old configs still work, bad rules fail',async()=>{
 const c=load(),rows=[Object.freeze({title:'A',created_at:'2026-11-01T12:00:00+09:00',updated_at:'2026-12-05T12:00:00+09:00',body:'本文'})];const adapter=new c.FRBDataSource.TreasureAdapter({request:async()=>rows});const column={field:'published_at',type:'datetime',value:formula};const source={columns:[{field:'title'},column]};
 const snap=await adapter.snapshot(source);assert.equal(snap.rows[0].published_at,rows[0].updated_at);assert.equal(snap.rows[0].body,'本文');assert.ok(!Object.hasOwn(rows[0],'published_at'));assert.equal(snap.visibleFields[1].type,'datetime');assert.equal((await adapter.snapshot({columns:[{field:'title',value:''}]})).rows,rows);
 await assert.rejects(adapter.snapshot({columns:[{...column,field:'title'}]}),/重複/);await assert.rejects(adapter.snapshot({columns:[{...column,value:'=min([created_at],[updated_at])'}]}),/未サポート/);await assert.rejects(adapter.snapshot({columns:[{...column,value:'=max([unknown],[updated_at])'}]}),/参照項目/);
});
