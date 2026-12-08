import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../value_formatter.js';
const cfg=JSON.parse(readFileSync(new URL('../../../../FRB_Launch/config/format_def.json',import.meta.url),'utf8'));
const {resolve,format}=globalThis.FRBValueFormatter;
const f=(value,id)=>format(value,cfg.formats[id]);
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
 assert.equal(resolve(cfg,{type:'integer'}).id,'integer');assert.equal(resolve(cfg,{type:'integer',explicit:'raw'}).id,'raw');assert.equal(resolve(cfg,{type:'text',fieldTypeFormat:'date',fieldFormat:'datetime'}).id,'datetime');assert.equal(resolve(cfg,{type:'other'}).id,'raw');assert.equal(format(12,resolve(cfg,{explicit:'unknown'}).definition),'12');
});
