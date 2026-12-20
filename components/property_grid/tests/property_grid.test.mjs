import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');

// Minimal DOM boundary: exercises real render/edit/commit handlers, not a
// copy of the component algorithm. Browser-specific behavior has a separate smoke test.
function setup(){
 let doc,activePopup;
 const event=(extra={})=>Object.assign({preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}},extra);
 class E{
  constructor(tag){this.tag=tag;this.tagName=tag.toUpperCase();this.children=[];this.parent=null;this.style={};this.dataset={};this.attributes={};this.className='';this.value='';this.textContent='';this.listeners=new Map();this.validity={valid:true};this.classList={add:n=>{if(!this.classList.contains(n))this.className+=' '+n;},remove:n=>{this.className=this.className.split(' ').filter(x=>x!==n).join(' ');},contains:n=>this.className.split(' ').includes(n)};}
  get childNodes(){return this.children;}get firstElementChild(){return this.children[0]||null;}
  get isConnected(){return this===doc.body||!!this.parent?.isConnected;}
  append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n);}}
  replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];this.append(...nodes);}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}}
  contains(other){return other===this||this.children.some(n=>n.contains(other));}
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='class')this.className=String(v);}
  getAttribute(k){return this.attributes[k];}
  getBoundingClientRect(){return {height:24,left:0,top:0,width:300};}
  matches(s){if(s.startsWith('.'))return this.classList.contains(s.slice(1));if(s==='dialog[open]')return this.tag==='dialog'&&this.open;return this.tag===s;}
  closest(s){return this.matches(s)?this:this.parent?.closest(s)||null;}
  querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  addEventListener(k,fn){if(!this.listeners.has(k))this.listeners.set(k,[]);this.listeners.get(k).push(fn);}
  dispatchEvent(e){if(!e.target)e.target=this;for(const fn of this.listeners.get(e.type)||[])fn(e);this['on'+e.type]?.(e);return true;}
  click(){if(!this.disabled)this.dispatchEvent(event({type:'click',target:this}));}
  focus(){doc.activeElement=this;}
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatchEvent(event({type:'close'}));}
  setCustomValidity(s){this.customError=s;this.validationMessage=s;}
  checkValidity(){return !this.customError&&this.validity.valid;}
  reportValidity(){this.reported=true;return this.checkValidity();}
 }
 doc={createElement:t=>new E(t),createElementNS:(_,t)=>new E(t),body:new E('body')};
 const context=vm.createContext({document:doc,Event:class{constructor(type){this.type=type;}},structuredClone,console,getSelection:()=>null});
 context.FRBKeyboarderExWeb={
  createPopup(anchor,{mount,onClose}={}){const panel=new E('div');let opened=false;const popup={panel,show(){opened=true;(mount||doc.body).append(panel);activePopup=popup;return true;},focus(n){n?.focus();},close(){if(!opened)return;opened=false;panel.remove();onClose?.();if(activePopup===popup)activePopup=null;},destroy(){this.close();},get isOpen(){return opened;}};return popup;},
  bindList(){}
 };
 vm.runInContext(source('../property_grid.js'),context);
 vm.runInContext(source('../../document_properties/document_properties.js'),context);
 vm.runInContext(source('../../markdown_editor/document_layout.js'),context);
 const byKey=(parent,key)=>parent.querySelectorAll('.frb-doc-property').find(r=>r.dataset.propertyKey===key);
 const findButton=(parent,label)=>parent.querySelectorAll('button').find(b=>b.getAttribute('aria-label')===label||b.textContent===label);
 const grid=()=>doc.body.querySelector('.frb-property-grid');
 return {context,doc,event,byKey,findButton,grid,popup:()=>activePopup};
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('document grid preserves YAML, standard fields, unknown raw rows and add/remove policy',()=>{
 const r=setup(),api=r.context.FRBDocumentProperties;
 const raw=['---','title: "before"','# keep comment','other: !unsupported raw','count: 2','---','body'];
 const def=[{key:'title',type:'text',standard:true},{key:'count',type:'number'},{key:'enabled',type:'boolean'}];
 const applied=[];
 const start=(host,prepare,restore,focus)=>{focus();return {finish(save){const commit=save?prepare():null;restore();commit?.();}};};
 const model=api.parse(raw.join('\n'));
 const render=(readOnly=false,block=model)=>{const el=api.render(block,()=>{},{definitions:def,readOnly,start,apply:v=>applied.push(v)});r.doc.body.append(el);return el;};
 let el=render();
 assert.ok(el.classList.contains('frb-property-grid'));
 const title=r.byKey(el,'title'),unknown=r.byKey(el,'other');
 assert.ok(!r.findButton(title,'title を削除'));
 assert.ok(!unknown.querySelector('.frb-doc-property-value').onclick);
 const value=title.querySelector('.frb-doc-property-value');value.click();
 const input=value.querySelector('input');input.value='after';
 input.onkeydown(r.event({key:'Enter',target:input}));
 assert.deepEqual(applied,[['---','title: "after"','# keep comment','other: !unsupported raw','count: 2','---'].join('\n')]);
 r.findButton(r.byKey(el,'count'),'count を削除').click();
 assert.equal(applied.at(-1),['---','title: "before"','# keep comment','other: !unsupported raw','---'].join('\n'));
 r.findButton(el,'プロパティを追加').click();
 assert.ok(el.propertyComboOpen());r.findButton(r.popup().panel,'enabled').click();
 assert.equal(applied.at(-1),['---','title: "before"','# keep comment','other: !unsupported raw','count: 2','enabled: false','---'].join('\n'));
 assert.equal(el.propertyComboOpen(),false);
 el=render(true);assert.ok(!r.findButton(el,'プロパティを追加'));assert.ok(!r.findButton(r.byKey(el,'count'),'count を削除'));
 el=render(false,{...model,canAdd:false});assert.ok(!r.findButton(el,'プロパティを追加'));
});
test('document combo projection and typed boolean still commit through document adapter',()=>{
 const r=setup(),api=r.context.FRBDocumentProperties,applied=[];
 const defs=[{key:'image_storage_id',type:'text',editor:'combo',choices:['%title%']},{key:'title',type:'text'},{key:'flag',type:'boolean'}];
 let combo;
 r.context.FRBChoiceCombo={setupChoices(options){combo=options;return {showChoices(){},destroy(){},isOpen(){return true;}};}};
 const model=api.parse('---\nimage_storage_id: "previous"\ntitle: "article"\nflag: false\n---');
 const el=api.render(model,()=>{},{definitions:defs,start(){throw Error('combo and boolean should not mount a text editor');},apply:s=>applied.push(s)});
 r.doc.body.append(el);
 r.byKey(el,'image_storage_id').querySelector('.frb-doc-property-value').click();
 assert.deepEqual(plain(combo.getChoices()),['%title%','%flag%']);
 combo.onChoose('%flag%');assert.match(applied.at(-1),/image_storage_id: "%flag%"/);
 const check=r.byKey(el,'flag').querySelector('input');check.checked=true;check.dispatchEvent(r.event({type:'change'}));assert.match(applied.at(-1),/flag: true/);
});
test('existing layout dialog delegates to the same compact grid, validates and applies strings',()=>{
 const r=setup(),applied=[];
 const fields=[{key:'width',label:'表示幅（px または %）',value:'267px',validate:r.context.FRBDocumentLayout.width},
  {key:'align',label:'画像の配置',value:'center',options:r.context.FRBDocumentLayout.alignmentOptions},
  {key:'column',label:'列幅',type:'number',value:100}];
 const dialog=r.context.FRBDocumentLayout.dialog('画像のサイズ・配置',fields,v=>applied.push(plain(v)));
 assert.ok(dialog.classList.contains('frb-property-grid-dialog'));
 assert.ok(r.grid().classList.contains('frb-property-grid-draft'));
 assert.ok(!r.findButton(dialog,'プロパティを追加'));
 const input=r.byKey(dialog,'width').querySelector('input');assert.equal(input.value,'267px');
 const select=r.byKey(dialog,'align').querySelector('select');assert.equal(select.value,'center');
 const numeric=r.byKey(dialog,'column').querySelector('input');assert.equal(numeric.type,'number');assert.equal(numeric.min,'1');
 input.value='invalid';dialog.querySelector('form').onsubmit(r.event());assert.equal(applied.length,0);assert.ok(input.reported);assert.ok(dialog.open);
 input.value='50%';input.dispatchEvent(r.event({type:'input'}));select.value='right';numeric.value='120';
 dialog.querySelector('form').onsubmit(r.event());assert.deepEqual(applied,[{width:'50%',align:'right',column:'120'}]);assert.ok(!dialog.isConnected);
 const cancelled=r.context.FRBDocumentLayout.dialog('画像のサイズ・配置',fields,v=>applied.push(v));
 r.byKey(cancelled,'width').querySelector('input').value='400px';r.findButton(cancelled,'キャンセル').click();assert.equal(applied.length,1);
 assert.ok(!cancelled.isConnected);
});
test('generic draft grid supports adding/removing only when explicitly enabled and preserves other draft edits',()=>{
 const r=setup(),applied=[];
 const fixed={key:'title',type:'text',value:'original'},extra={key:'extra',type:'text',defaultValue:'new',removable:true};
 const open=canAdd=>r.context.FRBPropertyGrid.dialog('設定',[fixed],v=>applied.push(plain(v)),{canAdd,available:[extra]});
 const blocked=open(false);assert.ok(!r.findButton(blocked,'プロパティを追加'));blocked.close();
 const editable=open(true);r.byKey(editable,'title').querySelector('input').value='edited';
 r.findButton(editable,'プロパティを追加').click();r.findButton(r.popup().panel,'extra').click();
 assert.equal(r.byKey(editable,'title').querySelector('input').value,'edited');
 assert.equal(r.byKey(editable,'extra').querySelector('input').value,'new');
 assert.equal(r.findButton(editable,'プロパティを追加').disabled,true);
 assert.ok(!r.findButton(r.byKey(editable,'title'),'title を削除'));
 r.findButton(r.byKey(editable,'extra'),'extra を削除').click();assert.ok(!r.byKey(editable,'extra'));
 r.findButton(editable,'プロパティを追加').click();r.findButton(r.popup().panel,'extra').click();
 r.byKey(editable,'extra').querySelector('input').value='final';
 assert.equal(applied.length,0);editable.querySelector('form').onsubmit(r.event());assert.deepEqual(applied,[{title:'edited',extra:'final'}]);
});
