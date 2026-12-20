import '../../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../../value_formatter/value_formatter.js';
import '../../explorer_viewdef/explorer_viewdef.js';
globalThis.window=globalThis;
await import('../wagamama_graph.js');
await import('../list_set_graph.js');
const formats=JSON.parse(readFileSync(new URL('../../../../FRB_Launch/config/format_def.json',import.meta.url),'utf8'));

// Minimal DOM boundary: exercise the actual SVG renderer and ListSet sync,
// without a browser dependency. The labels and geometry are the outputs.
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.style={};this.classList={add(){},toggle(){}};this.ownerDocument=doc;}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(key,value){this.attributes[key]=String(value);}
 querySelector(){return null;}
}
const doc={createElement:tag=>new Element(tag),createElementNS:(ns,tag)=>Object.assign(new Element(tag),{namespaceURI:ns})};
const make=(tag,text)=>Object.assign(new Element(tag),{textContent:text});
const all=(node,tag)=>[...(node.tag===tag?[node]:[]),...node.children.flatMap(child=>all(child,tag))];
const texts=(node,tag)=>all(node,tag).map(n=>n.textContent);
const points=(node,tag)=>all(node,tag).map(n=>n.attributes);
function fixture(){
 const fields=[{field:'day',caption:'day',type:'text',format_type:'date'},{field:'code_lines',caption:'code_lines',type:'number',format_type:'integer'},{field:'definition_lines',caption:'definition_lines',type:'number',format_type:'integer'}];
 const rows=[{day:'2026-12-13',code_lines:266234,definition_lines:132999},{day:'2026-12-19',code_lines:270900,definition_lines:133200}];
 const graph={type:'line',x:'day',y:['code_lines','definition_lines'],title:'StepCount'};
 return {rows,fields,graph};
}
test('actual SVG labels and tooltips share field formats, including multiple axes; raw geometry is unchanged',()=>{
 const {rows,fields,graph}=fixture(),host=make('div'),render=()=>FRBWagamamaGraph.render(host,{rows,fields,graph,formats});
 const raw=JSON.stringify(rows);
 render();const before=points(host,'circle');
 assert.ok(texts(host,'text').includes('270,900'));
 assert.ok(texts(host,'title').includes('2026/12/13 / code_lines: 266,234'));
 fields[1].format_ref='ks_integer_data_bar';render();
 assert.ok(texts(host,'text').includes('271 KS'));
 assert.ok(texts(host,'title').includes('2026/12/13 / code_lines: 266 KS'));
 assert.ok(texts(host,'title').includes('2026/12/19 / definition_lines: 133,200'));
 assert.ok(texts(host,'text').includes('2026/12/13'));
 assert.deepEqual(points(host,'circle'),before);
 fields[1].format_ref='ks';render();
 assert.ok(texts(host,'text').includes('270.9 KS'));
 assert.ok(texts(host,'title').includes('2026/12/13 / code_lines: 266.234 KS'));
 assert.equal(JSON.stringify(rows),raw);
 assert.deepEqual(points(host,'circle'),before);
 graph.type='bar';render();const bars=points(host,'rect');
 fields[1].format_ref='integer';render();
 assert.deepEqual(points(host,'rect'),bars);
 assert.ok(texts(host,'text').includes('270,900'));
 assert.equal(JSON.stringify(rows),raw);
});
test('ListSet sync sends live aggregate field presentation to the shared graph and reuses saved formats',()=>{
 const {rows,fields,graph}=fixture(),session={},grid={fields,hits:rows.map(r=>({r})),aggregation:{session},profile:{formats},valid:true,panel:make('section'),displayField:f=>f,fieldCaption:f=>f.caption};
 const instance=Object.assign(Object.create(FRBWagamamaListSetGraph.prototype),{grid,session,definition:graph,expanded:true,editing:false,folded:false,make,setTable(){},...Object.fromEntries(['section','toggle','settings','open','body','options','plot'].map(k=>[k,make('div')]))});
 instance.sync();const before=points(instance.plot,'circle');
 fields[1].format_ref='ks_integer';instance.sync();
 assert.ok(texts(instance.plot,'text').includes('271 KS'));
 assert.ok(texts(instance.plot,'title').includes('2026/12/13 / code_lines: 266 KS'));
 const saved=structuredClone(fields);
 grid.fields=fields.map(f=>({...f,format_ref:'integer'}));instance.sync();
 assert.ok(texts(instance.plot,'text').includes('270,900'));
 grid.fields=saved;instance.sync();
 assert.ok(texts(instance.plot,'text').includes('271 KS'));
 assert.deepEqual(points(instance.plot,'circle'),before);
});
test('standalone graph without format catalog preserves legacy labels and tooltips',()=>{
 const host=make('div');
 FRBWagamamaGraph.render(host,{rows:[{x:'A',y:270900}],fields:[{field:'x'},{field:'y'}],graph:{type:'bar',x:'x',y:['y']}});
 assert.ok(texts(host,'text').includes('270,900'));
 assert.deepEqual(texts(host,'title'),['A / y: 270900']);
});
