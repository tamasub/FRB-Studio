import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const c=vm.createContext({});
for(const f of ['../../../wwwroot/js/responsibilities/smart_search_engine.js','../../../wwwroot/js/components/choice_combo/choice_combo.js','../../../wwwroot/js/ui/studio_smart_search_editor.js'])vm.runInContext(readFileSync(new URL(f,import.meta.url),'utf8'),c);
const s=c.StudioSmartSearch,e=c.StudioSmartSearchEditor;
const fields=[{field:'category',type:'text'},{field:'repo',type:'text'},{field:'n',type:'number'},{field:'name',type:'text'}];
const rows=[{category:'implementation',repo:'A',n:1,name:'A,B'},{category:'test',repo:'A',n:2,name:'C'},{category:'test',repo:'B',n:3,name:'D'},{category:'data',repo:'A',n:4,name:''}];
const hits=q=>rows.filter(r=>s.evaluate(r,s.parse(q,fields))).map(r=>r.n);
test('comma OR, operator spaces, implicit AND and precedence',()=>{
 for(const q of ['category=implementation,test repo==A','category = implementation, test repo==A','(category=implementation OR category=test) repo==A'])assert.deepEqual(hits(q),[1,2]);
 assert.deepEqual(hits('category==test,data OR n=1'),[1,2,3,4]);
});
test('quote and empty value, exact/default semantics, numeric value',()=>{
 assert.deepEqual(hits('name=="A,B",C'),[1,2]);assert.deepEqual(hits('name=="",C'),[2,4]);assert.deepEqual(hits('n=1,3'),[1,3]);assert.deepEqual(hits('category=imp,test'),[1,2,3]);assert.deepEqual(hits('category==imp,test'),[2,3]);assert.equal(e.quoteAtom('A,B'),'"A,B"');
});
test('missing operand rejected; free-text comma is unchanged',()=>{
 for(const q of ['category=,test','category=test,','category=test,,data'])assert.throws(()=>s.parse(q,fields),{code:'MISSING_VALUE'});
 assert.deepEqual(hits('A,B'),[1]);
});
test('completion restores list from saved query and preserves exact operator',()=>{
 const ctx=e.valueContext('repo==A category = implementation,test',fields,rows);assert.equal(ctx.multi,true);assert.deepEqual(Array.from(ctx.values),['implementation','test']);assert.equal(ctx.valueStart,19);assert.equal(e.valueContext('name=="A,B",C',fields,rows).values[0],'A,B');assert.equal(e.valueContext('n===1',fields,rows).multi,false);
});
