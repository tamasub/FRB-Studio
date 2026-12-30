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
 load(ctx,'components/string_array/string_array.js');
 ctx.FRBMarkdownCore={componentControls:(...buttons)=>{
  const el=fakeElement('div');el.append(...buttons);return el;}};
 return ctx;
}
function fakeElement(tag){
 const listeners={};
 const el={tagName:tag.toUpperCase(),children:[],dataset:{},style:{},listeners,
  classList:{add(){},toggle(){},contains:()=>false},
  setAttribute(k,v){this[k]=v;},getAttribute:()=>null,removeAttribute(k){delete this[k];},
  addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
  append(...nodes){this.children.push(...nodes);},
  get childElementCount(){return this.children.length;},
  focus(){},blur(){this.blurred=true;},
  textContent:'',value:'',title:'',disabled:false,readOnly:false};
 // ownerDocument is getter-only in the real DOM (2026-12-29 lesson).
 Object.defineProperty(el,'ownerDocument',{get:()=>fakeDocument});
 return el;
}
const fakeDocument={createElement:tag=>fakeElement(tag),activeElement:null};
function fakeHost(){return fakeElement('div');}
const fire=(el,type,event={})=>{for(const fn of el.listeners[type]||[])fn(event);};

test('StringArray registers as type stringArray / fence string-array',()=>{
 const K=context().FRBFieldRegistry;
 const strategy=K.get('stringArray');
 assert.equal(strategy.fence,'string-array');
 assert.equal(strategy.valueKind,'stringArray');
 assert.deepEqual([...strategy.emptyValue],[]);
 assert.equal(K.fence('string-array'),strategy);
});

test('string-array fence parses and round-trips through source()',()=>{
 const K=context().FRBFieldRegistry;
 const spec={type:'stringArray',dataPath:'$.data',field:'extensions',caption:'対象拡張子',size:'M'};
 assert.deepEqual({...K.parse(K.source(spec))},{...spec});
 const rowed={type:'stringArray',dataPath:'$',field:'folders',rows:5};
 assert.equal(K.parse(K.source(rowed)).rows,5);
});

test('conversion: newline text <-> string array, legacy gather semantics',()=>{
 const {parseText,toText}=context().FRBStringArray;
 assert.deepEqual([...parseText('a\n b \n\n c\r\nd')],['a','b','c','d']);
 assert.deepEqual([...parseText('')],[]);
 assert.deepEqual([...parseText('  \n\n')],[]);
 assert.equal(toText(['a','b']),'a\nb');
 assert.equal(toText([]),'');
 assert.equal(toText(null),'');
 // Duplicates survive: the legacy branch never deduplicated.
 assert.deepEqual([...parseText('x\nx')],['x','x']);
});

test('validateConfig / validateValue shapes',()=>{
 const K=context().FRBFieldRegistry;
 const base={type:'stringArray',dataPath:'$',field:'x'};
 assert.throws(()=>K.validateConfig({...base,rows:0}));
 assert.throws(()=>K.validateConfig({...base,rows:51}));
 assert.throws(()=>K.validateConfig({...base,rows:'many'}));
 assert.equal(K.validateConfig({...base,rows:5}).rows,5);
 const strategy=K.get('stringArray');
 assert.deepEqual([...strategy.validateValue(['a','b'],{})],['a','b']);
 assert.deepEqual([...strategy.validateValue([],{})],[]);
 assert.throws(()=>strategy.validateValue('a\nb',{}));
 assert.throws(()=>strategy.validateValue(['a',1],{}));
});

test('catalog binds string-array leaves to stringArray',()=>{
 const K=context().FRBFieldRegistry;
 const meta=K.catalog({data:{extensions:['.md','.txt'],name:'x'}},[]);
 assert.equal(meta.kinds['data.extensions'],'stringArray');
 assert.equal(K.assertTarget(meta,'data.extensions','stringArray'),'data.extensions');
 assert.throws(()=>K.assertTarget(meta,'data.name','stringArray'));
});

test('asset manifest loads string_array (Form option settings + Markdown)',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/string_array\/string_array\.js/);
 assert.match(assets,/\/components\/string_array\/string_array\.css/);
});

test('mount: textarea one-per-line, caption port, input emits typed array',()=>{
 const ctx=context();
 let port=null,labelEl=null,changed=null;
 const adapter=ctx.FRBStringArray.mount(fakeHost(),{
  spec:{type:'stringArray',field:'extensions'},
  value:['.md','.txt'],
  onChange:v=>{changed=v;},
  onCaptionEdit:(label,p)=>{labelEl=label;port=p;}});
 assert.equal(adapter.input.tagName,'TEXTAREA');
 assert.equal(adapter.input.value,'.md\n.txt');
 assert.deepEqual([...adapter.getValue()],['.md','.txt']);
 assert.ok(labelEl&&port);
 assert.equal(port.getCaption(),''); // unspecified: start empty
 assert.equal(labelEl.textContent,'extensions'); // fallback display
 labelEl.textContent='編集中';
 port.render();
 assert.equal(labelEl.textContent,'extensions');
 // Typing keeps the raw text; the emitted value is the parsed array.
 adapter.input.value='.md\n\n .json \n';
 fire(adapter.input,'input');
 assert.deepEqual([...changed],['.md','.json']);
 assert.equal(adapter.input.value,'.md\n\n .json \n');
 assert.deepEqual([...adapter.getValue()],['.md','.json']);
 adapter.setValue(['a']);
 assert.equal(adapter.input.value,'a');
 adapter.destroy();
});

test('mount: option-settings Form shape (caption, no caption port) works',()=>{
 const ctx=context();
 let changed=null;
 const adapter=ctx.FRBStringArray.mount(fakeHost(),{
  spec:{type:'stringArray',field:'index_folders',caption:'指定フォルダー（1行に1つ）',edit:{visible:true}},
  value:['F:\\docs'],
  onChange:v=>{changed=v;}});
 assert.equal(adapter.input.value,'F:\\docs');
 adapter.input.value='F:\\docs\nD:\\notes';
 fire(adapter.input,'input');
 assert.deepEqual([...changed],['F:\\docs','D:\\notes']);
 adapter.commit();
 assert.deepEqual([...adapter.getValue()],['F:\\docs','D:\\notes']);
 adapter.destroy();
});

test('mount: checkValue REJECT does not emit; error on commit; readOnly',()=>{
 const ctx=context();
 let changed=null,error=null;
 const adapter=ctx.FRBStringArray.mount(fakeHost(),{
  spec:{type:'stringArray',field:'extensions',caption:'対象拡張子'},
  value:['.md'],
  checkValue:()=>({outcome:'REJECT'}),
  onChange:v=>{changed=v;},
  onError:m=>{error=m;}});
 adapter.input.value='.exe';
 fire(adapter.input,'input');
 assert.equal(changed,null);
 assert.equal(error,null); // no per-keystroke error
 adapter.commit();
 assert.ok(error);
 assert.equal(adapter.checkValidity(),false);
 adapter.setReadOnly(true);
 assert.equal(adapter.input.readOnly,true);
 adapter.destroy();
});

/* Value anchor (2026-12-30): document caret aligns to control row. */
test('StringArray declares the value anchor on its control row',()=>{
 const ctx=context(),host=fakeHost();
 ctx.FRBStringArray.mount(host,{spec:{type:'stringArray',field:'extensions'},value:[]});
 const row=host.children[1];
 assert.equal(row['data-frb-flow-value-anchor'],'true');
});
