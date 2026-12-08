import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../../wwwroot/js/responsibilities/smart_search_engine.js',import.meta.url),'utf8'),ctx);
const e=ctx.StudioSmartSearch;
const rows=[{id:'text',value:'ABC'},{id:'empty',value:''},{id:'null',value:null},{id:'missing'},{id:'zero',value:0},{id:'false',value:false},{id:'space',value:' '},{id:'literal',value:'null'}];
const fields=[{field:'value',caption:'値 の 内容',type:'text'},{field:'id',type:'text'}];
const hits=(q,f=fields)=>rows.filter(r=>e.evaluate(r,e.parse(q,f))).map(r=>r.id);
test('quoted empty string differs from missing query value, NULL and whitespace',()=>{
 for(const q of ['value=""',"value=''",'value==""','value= ""','"値 の 内容"=""'])assert.deepEqual(hits(q),['empty'],q);
 for(const q of ['value!=','value=','value==','value=!'])assert.throws(()=>e.parse(q,fields),x=>x.code==='MISSING_VALUE');
});
test('nonempty search includes zero, false, spaces; excludes NULL/missing/empty on all field types',()=>{
 for(const type of ['text','number','date','datetime','boolean','select']){
  const f=[{...fields[0],type},fields[1]];
  for(const q of ['value!=""',"value!=''",'value=!""','value!= ""','"値 の 内容"!=""'])assert.deepEqual(hits(q,f),['text','zero','false','space','literal'],q+' '+type);
 }
 assert.deepEqual(hits('(value!="" id=zero) OR value=""'),['empty','zero']);
 assert.deepEqual(hits('value!=ABC'),['zero','false','space','literal']);
});
test('NULL vs actual empty and literal null strict scalar comparison',()=>{
 assert.deepEqual(hits('value===null'),['null','missing']);
 assert.deepEqual(hits('value!==null'),['text','empty','zero','false','space','literal']);
 assert.deepEqual(hits('value==="null"'),['literal']);
 assert.deepEqual(hits('value===""'),['empty']);
 assert.deepEqual(hits('value===0'),['zero']);
 assert.deepEqual(hits('value===false'),['false']);
});
test('nested fields use ordinary field resolution; literal dotted column wins',()=>{
 const ast=e.parse('owner.name!=""',[{field:'owner.name',type:'text'}]);
 assert.equal(e.evaluate({owner:{name:'a'}},ast),true);
 assert.equal(e.evaluate({owner:{name:'a'},'owner.name':''},ast),false);
 assert.equal(e.evaluate({owner:{}},ast),false);
});
