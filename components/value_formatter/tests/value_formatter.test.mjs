import '../../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../value_formatter.js';
const cfg=JSON.parse(readFileSync(new URL('../../../../FRB_Launch/FRB_Assets/format_definitions/format_def.json',import.meta.url),'utf8'));
const legacy=JSON.parse(readFileSync(new URL('../../../../FRB_Launch/config/format_def.json',import.meta.url),'utf8'));
const {resolve,resolveInLayers,format}=globalThis.FRBValueFormatter;
const f=(value,id)=>format(value,resolve(cfg,{explicit:id}).definition);
test('raw and numeric; invalid inputs remain unchanged',()=>{
 assert.equal(f(1234567,'integer'),'1,234,567');assert.equal(f(12345.678,'decimal'),'12,345.68');assert.equal(f(0.1234,'percent'),'12.34%');assert.equal(f(null,'integer'),'');assert.equal(f(0,'integer'),'0');assert.equal(f('0012','integer'),'0012');assert.equal(f('bad','duration_hms'),'bad');assert.equal(f(1234,'raw'),'1234');
});
test('elapsed time including beyond 24h and negative values',()=>{
 for(const [v,expected] of [[0,'00:00:00'],[59,'00:00:59'],[60,'00:01:00'],[86399,'23:59:59'],[86400,'24:00:00'],[360000,'100:00:00'],[34608,'09:36:48'],[-61,'-00:01:01']])assert.equal(f(v,'duration_hms'),expected);
 assert.equal(f(41106,'duration_hours'),'11.42 h');assert.equal(f(41106,'duration_minutes'),'685.1 min');assert.equal(f(41106,'duration_seconds'),'41,106 s');
});
test('date, clock time, timezone and invalid calendar date',()=>{
 assert.equal(f('2026-12-08','date'),'2026/12/08');assert.equal(f('2026-12-07T15:30:00Z','datetime'),'2026/12/08 00:30:00');assert.equal(f('2026-12-08 23:01:02','datetime'),'2026/12/08 23:01:02');assert.equal(f('2026-02-30','date'),'2026-02-30');assert.equal(f('20:30','time'),'20:30:00');assert.equal(f('25:30','time'),'25:30');
});
test('explicit format resolution, extension slots, standard and raw fallback',()=>{
 assert.equal(resolve(cfg,{type:'integer'}).id,'studio.format.integer');assert.equal(resolve(cfg,{type:'integer',explicit:'raw'}).id,'studio.format.raw');assert.equal(resolve(cfg,{type:'text',fieldTypeFormat:'date',fieldFormat:'datetime'}).id,'studio.format.datetime');assert.equal(resolve(cfg,{type:'other'}).id,'studio.format.raw');assert.equal(format(12,resolve(cfg,{explicit:'unknown'}).definition),'12');
});

test('KS is a presentation-only divisor, preserving individual steps',()=>{assert.equal(f(131234,'ks'),'131.234 KS');assert.equal(f(1,'ks'),'0.001 KS');assert.equal(f(1000000,'ks'),'1,000 KS');assert.equal(f(-1234,'ks'),'-1.234 KS');assert.equal(f(null,'ks'),'');});

test('KS integer rounds for display only and retains precise format',()=>{for(const [v,expected] of [[131234,'131 KS'],[131499,'131 KS'],[131500,'132 KS'],[1000000,'1,000 KS'],[0,'0 KS'],[null,'']])assert.equal(f(v,'ks_integer'),expected);assert.equal(f(131234,'ks'),'131.234 KS');});

test('data bar formats preserve numeric display and use raw values',()=>{
 assert.equal(f(131234,'ks_integer_data_bar'),'131 KS');assert.equal(f(131234,'integer_data_bar'),'131,234');
 const {dataBarDomain,dataBarRange}=globalThis.FRBValueFormatter;
 const domain=dataBarDomain([27123,131234,107832,null,'999999',NaN]);
 assert.deepEqual(domain,{min:0,max:131234});assert.equal(dataBarRange(131234,domain).end,100);
 assert.ok(Math.abs(dataBarRange(27123,domain).end-27123/131234*100)<1e-10);
 assert.equal(dataBarRange(null,domain),null);assert.equal(dataBarRange(0,domain),null);
 assert.equal(dataBarRange(0,dataBarDomain([0,0])),null);
 const mixed=dataBarDomain([-50,150]);assert.deepEqual(dataBarRange(-50,mixed),{start:0,end:25,negative:true});
 assert.deepEqual(dataBarRange(150,mixed),{start:25,end:100,negative:false});
 const negative=dataBarDomain([-10,-20]);assert.deepEqual(dataBarRange(-20,negative),{start:0,end:100,negative:true});
 assert.equal(dataBarRange(Number.MAX_VALUE,dataBarDomain([-Number.MAX_VALUE,Number.MAX_VALUE])).end,100);
});

test('FRB_Assets format asset: namespaced ids, approval, legacy compat',()=>{
 assert.equal(cfg.namespace,'studio.format');
 assert.equal(cfg.approval.status,'未承認');
 assert.equal(Object.keys(cfg.formats).length,15);
 for(const [id,def] of Object.entries(cfg.formats)){
  assert.equal(def.id,id);assert.equal(def.approval.status,'未承認');
  assert.equal(id,'studio.format.'+def.legacy_id);
 }
 // Legacy id against the new asset, namespaced id against the legacy file.
 assert.equal(resolve(cfg,{explicit:'integer'}).id,'studio.format.integer');
 assert.equal(format(130000000,resolve(cfg,{explicit:'integer'}).definition),'130,000,000');
 assert.equal(format(130000000,resolve(legacy,{explicit:'studio.format.integer'}).definition),'130,000,000');
 assert.equal(resolve(legacy,{type:'integer'}).id,'integer');
});

test('bottom-up resolution: document, then app, then common assets',()=>{
 const document={formats:{'studio.format.integer':{kind:'number',digits:0,grouping:false}}};
 const app={formats:{}};
 assert.equal(format(130000000,resolveInLayers([document,app,cfg],{explicit:'studio.format.integer'}).definition),'130000000');
 assert.equal(format(130000000,resolveInLayers([app,cfg],{explicit:'integer'}).definition),'130,000,000');
 assert.equal(resolveInLayers([document,app,cfg],{explicit:'studio.format.unknown'}).definition.kind,'raw');
});
