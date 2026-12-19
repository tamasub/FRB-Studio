import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
await import('../table_editor.js');
const Table=globalThis.FRBTableEditor,model={rows:[['A','B'],['x','y']],align:['left','left']};
const mockClass=()=>{const values=new Set();return {contains:k=>values.has(k),toggle:(k,b)=>b?values.add(k):values.delete(k)};};
function fixture(max=480){
 const grid=new Table({model,scrollViewportHeight:max});grid.root={isConnected:true};grid.scrollLayout={offsetHeight:60};
 grid.scrollSurface={classList:mockClass(),scrollTop:0};return grid;
}
test('short and exact-limit tables never enable vertical scrolling; over-limit enables it',()=>{
 const grid=fixture(),scroll=grid.scrollSurface;
 assert.equal(grid.updateScrollViewport(),false);assert.equal(scroll.classList.contains('frb-grid-height-capped'),false);
 grid.scrollLayout.offsetHeight=480;assert.equal(grid.updateScrollViewport(),false);
 grid.scrollLayout.offsetHeight=481;assert.equal(grid.updateScrollViewport(),true);assert.equal(scroll.classList.contains('frb-grid-height-capped'),true);
 assert.equal(grid.updateScrollViewport(),false);
});
test('shrinking below limit removes cap and resets inner vertical scroll only',()=>{
 const grid=fixture();grid.scrollLayout.offsetHeight=700;grid.updateScrollViewport();grid.scrollSurface.scrollTop=100;grid.scrollSurface.scrollLeft=40;
 grid.scrollLayout.offsetHeight=480;assert.equal(grid.updateScrollViewport(),true);
 assert.equal(grid.scrollSurface.scrollTop,0);assert.equal(grid.scrollSurface.scrollLeft,40);assert.equal(grid.scrollSurface.classList.contains('frb-grid-height-capped'),false);
});
test('policy is host opt-in; hidden and disconnected layouts are not measured as real short tables',()=>{
 for(const max of [null,0,-1,Infinity]){const grid=fixture(max);grid.scrollLayout.offsetHeight=999;assert.equal(grid.updateScrollViewport(),false);}
 const grid=fixture(150);grid.scrollLayout.offsetHeight=151;assert.equal(grid.updateScrollViewport(),true);
 grid.root.isConnected=false;grid.scrollLayout.offsetHeight=100;assert.equal(grid.updateScrollViewport(),false);
 grid.root.isConnected=true;grid.scrollLayout.offsetHeight=0;assert.equal(grid.updateScrollViewport(),false);
 assert.equal(grid.scrollSurface.classList.contains('frb-grid-height-capped'),true);
});
test('reveal moves only the table viewport; short tables keep their vertical offset',()=>{
 const grid=fixture(),scroll=grid.scrollSurface;Object.assign(scroll,{clientLeft:0,clientTop:0,clientWidth:200,clientHeight:480,scrollLeft:0,getBoundingClientRect:()=>({left:20,top:30})});
 const target={getBoundingClientRect:()=>({left:260,right:300,top:620,bottom:650,width:40,height:30})};
 Table.revealInViewport(scroll,target);assert.equal(scroll.scrollLeft,80);assert.equal(scroll.scrollTop,0);
 grid.scrollLayout.offsetHeight=800;grid.updateScrollViewport();scroll.scrollLeft=0;
 Table.revealInViewport(scroll,target);assert.equal(scroll.scrollTop,140);assert.equal(scroll.scrollLeft,80);
});
test('table-wide selection preserves the scroll position rather than jumping to the final row',()=>{
 const grid=fixture();let reveal;grid.paint=()=>{};grid.focus=value=>{reveal=value;};
 grid.selectScope('table');assert.equal(reveal,false);assert.deepEqual(grid.getSelection(),{anchor:[0,0],active:[1,1],styleScope:'table'});
});
