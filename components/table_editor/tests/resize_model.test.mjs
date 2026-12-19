import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
await import('../../markdown_editor/document_layout.js');
await import('../table_editor.js');
const Table=globalThis.FRBTableEditor;
const model={rows:[['A','B','C'],['a','b','c'],['x','y','z']],align:['left','center','right'],styles:{table:{},rows:[{},{},{}],cells:[[{}, {}, {}],[{}, {verticalAlign:'bottom'}, {}],[{}, {}, {}]]}};
const geometry={cols:[100,200,100],rows:[32,48,40]};
const resize=(m,axis,i,x,y,g=geometry)=>Table.resizeModel(m,g,axis,i,x,y);

test('column drag freezes measured widths, changes only target and total width; all content and styles retained',()=>{
 const initial=structuredClone(model);const n=resize(model,'col',1,45,90);
 assert.deepEqual(n.sizes,{cols:[100,245,100],rows:[null,null,null]});
 assert.equal(n.layout.width,'446px');assert.deepEqual(n.rows,model.rows);assert.deepEqual(n.styles,model.styles);assert.deepEqual(model,initial);
});
test('row drag freezes only targeted minimum height; no table width or column metadata',()=>{
 const n=resize(model,'row',1,60,37);
 assert.deepEqual(n.sizes,{cols:[null,null,null],rows:[null,85,null]});
 assert.equal(n.layout,undefined);assert.deepEqual(n.rows,model.rows);
 const sized=resize(n,'row',1,0,-100);assert.equal(sized.sizes.rows[1],24);
});
test('whole-table corner drag uses proportional columns and row minimum heights',()=>{
 const n=resize(model,'table',0,200,60);
 assert.deepEqual(n.sizes.cols,[150,300,150]);assert.deepEqual(n.sizes.rows,[48,72,60]);assert.equal(n.layout.width,'601px');
 const small=resize(model,'table',0,-500,-500);
 assert.deepEqual(small.sizes.cols,[32,32,32]);assert.deepEqual(small.sizes.rows,[24,24,24]);
});
test('right and center alignment respect drag direction and existing settings',()=>{
 const right=resize({...model,layout:{width:'80%',align:'right'}},'col',1,-40,0);
 assert.deepEqual(right.layout,{width:'441px',align:'right'});assert.deepEqual(right.sizes.cols,[100,240,100]);
 const center=resize({...model,layout:{width:'80%',align:'center'}},'table',0,50,0);
 assert.equal(center.layout.align,'center');assert.equal(center.layout.width,'501px');assert.deepEqual(center.sizes.rows,[null,null,null]);
});
test('no move, axis-irrelevant move and returning to origin do not create metadata',()=>{
 for(const args of [['row',0,50,0],['col',1,0,30],['table',0,1,-1],['table',0,0,0]])assert.deepEqual(resize(model,...args),model);
});
test('clamps width and height to schema-safe limits; pre-small non-target column unchanged',()=>{
 const n=resize(model,'col',1,20000,0);assert.equal(n.layout.width,'10000px');assert.deepEqual(n.sizes.cols,[100,9799,100]);
 const small=resize(model,'col',1,-500,0,{cols:[21,200,100],rows:geometry.rows});assert.deepEqual(small.sizes.cols,[21,32,100]);
 const tall=resize(model,'row',1,0,20000);assert.equal(tall.sizes.rows[1],10000);
 const L=globalThis.FRBDocumentLayout,body='| A | B | C |\n| --- | --- | --- |';const store=new L.Store(undefined,body);store.set('table',0,body.length,body,{width:n.layout.width,sizes:n.sizes});
 assert.deepEqual(L.validate(store.snapshot(),body),store.snapshot());
});
test('selection button delegates to existing full-table scope without model changes',()=>{
 let changes=0,focused=0;const grid=new Table({model,onChange:()=>changes++});grid.paint=()=>{};grid.focus=()=>focused++;
 grid.anchor=[1,1];grid.active=[1,1];grid.selectScope('table');assert.deepEqual(grid.getSelection(),{anchor:[0,0],active:[2,2],styleScope:'table'});assert.equal(changes,0);assert.equal(focused,1);
});
test('preview draft is independent from the committed model; one commit per completed drag',()=>{
 let changes=0;const grid=new Table({model,layoutControls:true,onChange:()=>changes++});grid.root={isConnected:false};grid.render=()=>{};grid.paint=()=>{};grid.focus=()=>{};
 const first=grid.getValue(),d1=resize(first,'col',1,20,0),d2=resize(first,'col',1,40,0);
 assert.equal(changes,0);assert.deepEqual(grid.getValue(),first);assert.notDeepEqual(d1,d2);
 assert.equal(grid.commit(d2),true);assert.equal(changes,1);assert.equal(grid.commit(d2),false);assert.equal(changes,1);
});
