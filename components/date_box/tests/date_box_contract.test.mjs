import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const studio=path.resolve(here,'../../..');
const load=(ctx,rel)=>vm.runInContext(fs.readFileSync(path.join(studio,rel),'utf8'),ctx,{filename:rel});

function context(){
 const ctx=vm.createContext({console});
 ctx.globalThis=ctx;
 load(ctx,'components/editor_contract/single_item_check.js');
 load(ctx,'components/editor_contract/field_registry.js');
 load(ctx,'components/date_box/date_box.js');
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 return ctx;
}
function fakeElement(tag){
 const listeners={};
 return {tagName:tag.toUpperCase(),children:[],dataset:{},style:{},listeners,
  classList:{add(){},toggle(){},contains:()=>false},
  setAttribute(k,v){this[k]=v;},getAttribute:()=>null,removeAttribute(k){delete this[k];},
  addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
  append(...nodes){this.children.push(...nodes);},
  get childElementCount(){return this.children.length;},
  focus(){},blur(){this.blurred=true;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false};
}
function fakeHost(){
 const host=fakeElement('div');
 host.ownerDocument={createElement:tag=>fakeElement(tag),activeElement:null};
 return host;
}

test('DateBox registers as type date / fence date-box',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('date');
 assert.equal(strategy.fence,'date-box');
 assert.equal(strategy.valueKind,'string');
 assert.equal(strategy.emptyValue,'');
 assert.equal(K.fence('date-box'),strategy);
});

test('date-box fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'date',dataPath:'$.data',field:'created_at',caption:'作成日',size:'S'};
 assert.deepEqual({...K.parse(K.source(spec))},{...spec});
 const ranged={type:'date',dataPath:'$',field:'due',min:'2026-01-01',max:'2026-12-31'};
 assert.equal(K.parse(K.source(ranged)).max,'2026-12-31');
});

test('validateConfig rejects bad min/max shapes',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'date',dataPath:'$',field:'x'};
 assert.throws(()=>K.validateConfig({...base,min:'2026/01/01'}));
 assert.throws(()=>K.validateConfig({...base,min:'2026-02-30'}));
 assert.throws(()=>K.validateConfig({...base,min:'2026-12-31',max:'2026-01-01'}));
 assert.equal(K.validateConfig({...base,min:'2026-01-01'}).min,'2026-01-01');
});

test('validateValue: YYYY-MM-DD real dates and empty only',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('date');
 assert.equal(strategy.validateValue('2026-12-29',{}),'2026-12-29');
 assert.equal(strategy.validateValue('',{}),'');
 assert.throws(()=>strategy.validateValue('2026-2-9',{}));
 assert.throws(()=>strategy.validateValue('2026-02-30',{}));
 assert.throws(()=>strategy.validateValue(20261229,{}));
 assert.throws(()=>strategy.validateValue('2025-12-31',{min:'2026-01-01'}));
 assert.throws(()=>strategy.validateValue('2027-01-01',{max:'2026-12-31'}));
});

test('catalog binds string leaves to date (valueKind string)',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{created_at:'2026-12-29',count:3}},[]);
 assert.equal(meta.kinds['data.created_at'],'string');
 assert.equal(K.assertTarget(meta,'data.created_at','string'),'data.created_at');
 assert.throws(()=>K.assertTarget(meta,'data.count','string'));
});

test('asset manifest loads date_box',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/date_box\/date_box\.js/);
 assert.match(assets,/\/components\/date_box\/date_box\.css/);
});

test('mount: native date input, caption port, change commits YYYY-MM-DD',()=>{
 const ctx=context();
 let port=null,labelEl=null,changed=null;
 const adapter=ctx.FRBDateBox.mount(fakeHost(),{
  spec:{type:'date',field:'created_at'},
  value:'2026-12-29',
  onChange:v=>{changed=v;},
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.equal(adapter.input.type,'date');
 assert.equal(adapter.getValue(),'2026-12-29');
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),''); // unspecified: start empty
 assert.equal(labelEl.textContent,'created_at'); // fallback display
 labelEl.textContent='編集中';
 port.render();
 assert.equal(labelEl.textContent,'created_at');
 adapter.input.value='2027-01-01';
 for(const fn of adapter.input.listeners.change)fn({});
 assert.equal(adapter.getValue(),'2027-01-01');
 assert.equal(changed,'2027-01-01');
 adapter.setValue('not-a-date');
 assert.equal(adapter.getValue(),'');
 adapter.destroy();
});

test('mount: checkValue REJECT keeps the previous value; no port still mounts',()=>{
 const ctx=context();
 let error=null;
 const adapter=ctx.FRBDateBox.mount(fakeHost(),{
  spec:{type:'date',field:'due',caption:'期限'},
  value:'2026-12-29',
  checkValue:()=>({outcome:'REJECT'}),
  onError:m=>{error=m;}});
 adapter.input.value='2027-01-01';
 for(const fn of adapter.input.listeners.change)fn({});
 assert.equal(adapter.getValue(),'2026-12-29');
 assert.ok(error);
 assert.equal(adapter.checkValidity(),false);
 adapter.destroy();
});

/* Value anchor (2026-12-30): document caret aligns to control row. */
test('DateBox declares the value anchor on its control row',()=>{
 const ctx=context(),host=fakeHost();
 ctx.FRBDateBox.mount(host,{spec:{type:'date',field:'created_at'},value:''});
 const row=host.children[1];
 assert.equal(row['data-frb-flow-value-anchor'],'true');
});
