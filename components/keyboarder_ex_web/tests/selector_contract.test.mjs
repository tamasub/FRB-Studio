import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../keyboarder_ex_web.js',import.meta.url),'utf8');
// A minimal DOM boundary, used for contract tests when a real browser is not
// available. It compares the component's actual state, events and chosen values.
function runtime(){
 const eventTarget=()=>({listeners:new Map(),addEventListener(k,fn){(this.listeners.get(k)||this.listeners.set(k,new Set()).get(k)).add(fn);},removeEventListener(k,fn){this.listeners.get(k)?.delete(fn);},emit(k,e){for(const fn of [...(this.listeners.get(k)||[])])fn(e);}});
 const doc=Object.assign(eventTarget(),{documentElement:{clientWidth:1000,clientHeight:800},activeElement:null,currentScript:null});
 class E{
  constructor(tag){Object.assign(this,eventTarget());this.tag=tag;this.ownerDocument=doc;this.children=[];this.parent=null;this.style={};this.dataset={};this.attributes={};this.className='';this.value='';this.selectionStart=this.selectionEnd=0;this.classList={add:c=>{this.className+=' '+c;}};}
  get childElementCount(){return this.children.length;}
  checkValidity(){return true;}
  get isConnected(){return this===doc.body||!!(this.parent?.isConnected||this.host?.isConnected);}
  getRootNode(){if(this.host)return this;return this.parent?.getRootNode()||doc;}
  append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n);}}
  replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];this.append(...nodes);}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}}
  attachShadow(){const s=new E('shadow');s.host=this;this.shadowRoot=s;return s;}
  setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k];}
  getBoundingClientRect(){return {left:20,right:260,top:20,bottom:50,height:30,width:240};}getClientRects(){return this.isConnected?[{}]:[];}
  focus(){doc.activeElement=this;const r=this.getRootNode();r.activeElement=this;}
  click(){if(!this.disabled)this.onclick?.();}
  setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);this.selectionStart=this.selectionEnd=start+text.length;}
  dispatchEvent(e){this['on'+e.type]?.(e);this.emit(e.type,e);return true;}
  contains(target){return target===this||this.children.some(n=>n.contains(target));}
  matches(selector){if(selector==='[data-kex-item]:not(:disabled)')return this.dataset.kexItem!==undefined&&!this.disabled;if(selector==='[data-kex-item]')return this.dataset.kexItem!==undefined;if(selector==='[data-entry-id]')return this.dataset.entryId!==undefined;if(selector==='button:not(:disabled)')return this.tag==='button'&&!this.disabled;if(selector==='input,textarea,select,[contenteditable=true]')return ['input','textarea','select'].includes(this.tag);return selector.split(',').some(c=>c.startsWith('.')&&this.className.split(' ').includes(c.slice(1)));}
  closest(selector){return this.matches(selector)?this:this.parent?.closest(selector)||null;}
  querySelectorAll(selector){return this.children.flatMap(n=>[...(n.matches(selector)?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 }
 doc.createElement=tag=>new E(tag);doc.body=new E('body');
 const win=Object.assign(eventTarget(),{document:doc});doc.defaultView=win;
 let menus=[];
 win.FRBContextMenu=class{
  constructor({onClose}){this.onClose=onClose;this.layer=doc.createElement('div');doc.body.append(this.layer);this.main=doc.createElement('div');this.layer.append(this.main);menus.push(this);}
  open({items}){this.items=items;for(const item of items){const b=doc.createElement('button');b.textContent=item.label;b.onclick=()=>{this.close();item.run();};this.main.append(b);}}
  close(){if(this.closed)return;this.closed=true;this.layer.remove();this.onClose();}
 };
 win.FRBPopupUI={copyText:()=>{}};
 vm.runInNewContext(source,{window:win,URL,Promise,Error,Event});
 const anchor=new E('button');doc.body.append(anchor);
 const popup=()=>doc.body.querySelector('.frb-kex-select-popup'),shadow=()=>popup().shadowRoot;
 const node=c=>shadow().querySelector('.'+c);
 const event=(target,key)=>({target,key,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}});
 return {doc,win,anchor,api:win.FRBKeyboarderExWeb,menus,popup,shadow,node,event};
}
const idle=()=>new Promise(r=>setImmediate(r));
function provider(){
 const folder={kind:'folder',id:'folder',label:'FRB実験',path:'F:/FRB'},file={kind:'file',id:'file',label:'a.zip',path:'F:/a.zip'},child={kind:'file',id:'child',label:'b.zip',path:'F:/FRB/b.zip'};
 const calls=[];
 return {calls,folder,file,child,drives:true,start:async o=>{calls.push(['start',o]);return {rootType:o.initial.type,label:'roots',items:[folder,file]};},browse:async(item,o)=>{calls.push(['browse',item.id,o]);return {folder:item,label:item.path,items:[child]};},choose:async(item,o)=>{calls.push(['choose',item.id,o]);return {kind:item.kind,path:item.path};}};
}
test('select defaults to Drives, sends Files_Exp_Root, isolates markup in shadow root and confirms current folder',async()=>{
 const r=runtime(),p=provider();
 const result=r.api.select({anchor:r.anchor,provider:p,mode:'folder'});await idle();
 assert.equal(p.calls[0][1].initial.type,'Drives');
 assert.ok(r.popup().shadowRoot);assert.equal(r.popup().children.length,0);
 assert.deepEqual(r.shadow().querySelectorAll('[data-entry-id]').map(b=>b.dataset.entryId),['folder']);
 const row=r.shadow().querySelector('[data-entry-id]');row.focus();
 const e=r.event(row,'ArrowRight');r.node('kex-list').emit('keydown',e);assert.equal(e.prevented,true);
 await idle();assert.equal(p.calls[1][1],'folder');
 r.node('kex-pick-current').click();assert.deepEqual(await result,{kind:'folder',path:'F:/FRB'});
 assert.equal(r.popup(),null);
 const second=r.api.select({anchor:r.anchor,provider:p,initial:{type:'Files_Exp_Root'},selectFolders:false});await idle();
 assert.equal(p.calls.at(-1)[1].initial.type,'Files_Exp_Root');
 r.shadow().querySelectorAll('[data-entry-id]').find(b=>b.dataset.entryId==='file').click();
 assert.deepEqual(await second,{kind:'file',path:'F:/a.zip'});
});
test('context menu policy, outside click, Escape and AbortSignal keep selection, not host state',async()=>{
 const r=runtime(),p=provider();
 const no=r.api.select({anchor:r.anchor,provider:p,contextMenu:false});await idle();
 let row=r.shadow().querySelector('[data-entry-id]');row.oncontextmenu(r.event(row));assert.equal(r.menus.length,0);
 r.doc.emit('keydown',r.event(r.anchor,'Escape'));assert.equal(await no,null);
 const yes=r.api.select({anchor:r.anchor,provider:p,contextMenu:true});await idle();
 row=r.shadow().querySelector('[data-entry-id]');row.oncontextmenu(r.event(row));assert.equal(r.menus.length,1);
 assert.ok(r.menus[0].items.some(i=>i.id==='select'));
 r.doc.emit('pointerdown',r.event(r.menus[0].main));assert.ok(r.popup());
 r.menus[0].main.children.find(b=>b.textContent==='このフォルダーを選択').click();
 assert.deepEqual(await yes,{kind:'folder',path:'F:/FRB'});
 const controller=new AbortController();
 let finish;const slow={...p,start:()=>new Promise(resolve=>{finish=resolve;})};
 const cancelled=r.api.select({anchor:r.anchor,provider:slow,signal:controller.signal});
 controller.abort();assert.equal(await cancelled,null);finish({items:[p.file]});await idle();assert.equal(r.popup(),null);
});
test('JSON provider preserves adapter-issued ids and cannot read or change data',async()=>{
 const r=runtime(),calls=[];
 const adapter={browse:async id=>{calls.push(['browse',id]);return id?[{kind:'json',id:'j',label:'one.json'}]:[{kind:'directory',id:'d',label:'Root'}];},selectedPath:async id=>{calls.push(['path',id]);return 'F:/one.json';}};
 const result=r.api.select({anchor:r.anchor,provider:r.api.jsonProvider(adapter),selectFolders:false,initial:{type:'Files_Exp_Root'}});await idle();
 r.shadow().querySelector('[data-entry-id]').click();await idle();assert.equal(r.node('kex-pick-current'),null);
 r.shadow().querySelector('[data-entry-id]').click();assert.deepEqual({...await result},{kind:'file',path:'F:/one.json'});
 assert.deepEqual(calls,[['browse',undefined],['browse','d'],['path','j']]);
});
test('ArrowDown follows visual row order: search, back, current folder, first child',async()=>{
 const r=runtime(),p=provider();
 const plugins={kind:'folder',id:'plugins',label:'plugins',path:'F:/FRB/plugins'};
 const result=r.api.select({anchor:r.anchor,provider:{...p,browse:async item=>({folder:item,label:item.path,items:[plugins,p.child]})},mode:'folder'});await idle();
 r.shadow().querySelector('[data-entry-id]').click();await idle();
 const shadow=r.shadow(),search=r.node('kex-search'),list=r.node('kex-list');
 assert.equal(shadow.activeElement,search);
 const rows=list.querySelectorAll('[data-kex-item]');
 assert.equal(rows[0].textContent,'‹ 戻る');
 assert.equal(rows[1].textContent,'（このフォルダーを選択）');
 assert.equal(rows[2].dataset.entryId,'plugins');
 search.onkeydown(r.event(search,'ArrowDown'));assert.equal(shadow.activeElement,rows[0]);
 list.emit('keydown',r.event(rows[0],'ArrowDown'));assert.equal(shadow.activeElement,rows[1]);
 list.emit('keydown',r.event(rows[1],'ArrowDown'));assert.equal(shadow.activeElement,rows[2]);
 r.doc.emit('keydown',r.event(r.anchor,'Escape'));assert.equal(await result,null);
});
test('Enter in search retains direct first data candidate behavior',async()=>{
 const r=runtime(),p=provider();
 const result=r.api.select({anchor:r.anchor,provider:p});await idle();
 r.shadow().querySelector('[data-entry-id]').click();await idle();
 const search=r.node('kex-search');search.onkeydown(r.event(search,'Enter'));
 assert.deepEqual(await result,{kind:'file',path:'F:/FRB/b.zip'});
});
test('focused slash uses the same selector activation as click, not typing or IME',async()=>{
 const r=runtime(),p=provider();let pending,activations=0;
 r.anchor.onclick=()=>{activations++;pending=r.api.select({anchor:r.anchor,provider:p});};
 const unbind=r.api.bindTrigger(r.anchor);
 const input=r.doc.createElement('input');r.doc.body.append(input);input.focus();
 const send=(opts={})=>{
  const e=Object.assign(r.event(r.anchor,'/'),opts);r.anchor.emit('keydown',e);return e;
 };
 assert.equal(send().prevented,undefined);
 r.anchor.focus();
 for(const opts of [{isComposing:true},{keyCode:229},{ctrlKey:true},{altKey:true},{metaKey:true},{key:'?'},{defaultPrevented:true}]){
  assert.equal(send(opts).prevented,undefined);assert.equal(activations,0);
 }
 r.anchor.disabled=true;assert.equal(send().prevented,undefined);r.anchor.disabled=false;
 const event=send();assert.equal(event.prevented,true);assert.equal(event.stopped,true);
 assert.equal(activations,1);
 // A repeated key while focus remains on the opener must not toggle the popup.
 r.anchor.focus();assert.equal(send({repeat:true}).prevented,true);assert.equal(activations,1);
 await idle();assert.ok(r.popup());r.doc.emit('keydown',r.event(r.anchor,'Escape'));assert.equal(await pending,null);
 unbind();r.anchor.focus();assert.equal(send().prevented,undefined);assert.equal(activations,1);
 r.anchor.click();assert.equal(activations,2);await idle();r.doc.emit('keydown',r.event(r.anchor,'Escape'));await pending;
});

test('typing from folder, file and navigation rows immediately filters current hierarchy',async()=>{
 const r=runtime(),p=provider();
 const entries=[p.folder,p.file,{kind:'file',id:'zero',label:'001 test.zip',path:'F:/001 test.zip'}];
 const result=r.api.select({anchor:r.anchor,provider:{...p,start:async()=>({rootType:'Drives',label:'root',items:entries})}});await idle();
 const search=r.node('kex-search'),list=r.node('kex-list');
 const row=id=>list.querySelectorAll('[data-entry-id]').find(b=>b.dataset.entryId===id);
 const send=(target,key,opts={})=>{target.focus();const e=Object.assign(r.event(target,key),opts);list.emit('keydown',e);return e;};
 const ids=()=>list.querySelectorAll('[data-entry-id]').map(b=>b.dataset.entryId);
 const first=send(row('folder'),'a');
 assert.equal(first.prevented,true);assert.equal(first.stopped,true);assert.equal(search.value,'a');
 assert.equal(r.shadow().activeElement,search);assert.deepEqual(ids(),['file']);
 // Continue the existing query, and delete from it while a file is current.
 send(row('file'),'.');assert.equal(search.value,'a.');assert.deepEqual(ids(),['file']);
 send(row('file'),'Backspace');assert.equal(search.value,'a');assert.deepEqual(ids(),['file']);
 send(row('file'),'Backspace');assert.equal(search.value,'');assert.deepEqual(ids(),['folder','file','zero']);
 // Top-row zero is a search key, not a surprise activation.
 send(row('file'),'0',{code:'Digit0',location:0});assert.equal(search.value,'0');assert.deepEqual(ids(),['zero']);
 send(row('zero'),'Backspace');
 // Existing selection range is respected when redirecting the key.
 search.value='test';search.selectionStart=0;search.selectionEnd=4;search.oninput();
 send(row('zero'),'F',{shiftKey:true});assert.equal(search.value,'F');assert.deepEqual(ids(),['folder']);
 // IME commits are left to the real input; no literal Process/Dead text.
 const ime=send(row('folder'),'Process',{keyCode:229});assert.equal(r.shadow().activeElement,search);assert.equal(search.value,'F');assert.equal(ime.prevented,undefined);
 for(const opts of [{ctrlKey:true},{altKey:true},{metaKey:true},{defaultPrevented:true}]){
  const e=send(row('folder'),'x',opts);assert.equal(e.prevented,undefined);assert.equal(search.value,'F');
 }
 send(row('folder'),'Backspace');
 // Literal spaces belong to the search instead of triggering a row click.
 send(row('zero'),' ');assert.equal(search.value,' ');assert.deepEqual(ids(),['zero']);
 send(row('zero'),'Backspace');
 // The explicit keypad-zero activation still uses the row's click path.
 send(row('folder'),'0',{code:'Numpad0',location:3});await idle();
 const back=r.node('kex-nav');assert.ok(back);
 send(back,'b');assert.equal(search.value,'b');assert.equal(r.shadow().activeElement,search);assert.deepEqual(ids(),['child']);
 r.doc.emit('keydown',r.event(r.anchor,'Escape'));assert.equal(await result,null);
});

test('lists without search retain their previous key contract',()=>{
 const r=runtime(),list=r.doc.createElement('div'),a=r.doc.createElement('button');
 a.dataset.kexItem='1';r.doc.body.append(list);list.append(a);let clicks=0;
 a.onclick=()=>clicks++;r.api.bindList(list,{});a.focus();
 const letter=r.event(a,'a');list.emit('keydown',letter);
 assert.equal(letter.prevented,undefined);assert.equal(clicks,0);
 const zero=Object.assign(r.event(a,'0'),{code:'Digit0'});list.emit('keydown',zero);
 assert.equal(zero.prevented,true);assert.equal(clicks,1);
});

test('Form and Markdown use the same path field: shared controls, mode, settings and selection lifecycle',async()=>{
 const r=runtime(),p=provider();
 vm.runInNewContext(readFileSync(new URL('../../markdown_core/markdown_core.js',import.meta.url),'utf8'),{globalThis:r.win,document:r.doc});
 for(const name of ['../../editor_contract/field_registry.js','../../editor_contract/string_field.js','../path_field.js'])vm.runInNewContext(readFileSync(new URL(name,import.meta.url),'utf8'),{globalThis:r.win,AbortController});
 const K=r.win.FRBKeyboarderExPathField,form=r.doc.createElement('div'),markdown=r.doc.createElement('div');r.doc.body.append(form,markdown);
 const base={type:'file-select',field:'root',caption:'フォルダー',selection_mode:'folder',initial:{type:'Files_Exp_Root'},context_menu:true};
 let changes=[],settings=[],dialog;
 r.win.FRBPropertyGrid={dialog(title,fields,apply,opts){settings.push({title,fields,opts});dialog={apply,open:true,close(){this.open=false;}};return dialog;}};
 const open=(spec)=>K.settings(spec,{form:true,path:'root',apply:n=>changes.push(n)});
 const f=K.mount(form,{spec:base,value:'',provider:p,onChange:v=>changes.push(v),onSettings:open});
 const edit=r.win.FRBMarkdownCore.sourceButton(r.doc.createElement('button'));
 const m=K.mount(markdown,{spec:{...base,dataPath:'$'},value:'F:/FRB',provider:p,onSettings:open,sourceButtons:[edit]});
 assert.equal(form.children[0].textContent,markdown.children[0].textContent);
 assert.equal(f.controls.children.length,1);assert.equal(m.controls.children.length,2);
 assert.ok(f.controls.children[0].className.includes('frb-path-settings'));
 assert.equal(m.controls.children[0],edit);
 f.controls.children[0].onclick({stopPropagation(){}});
 assert.equal(settings[0].opts.canAdd,false);assert.equal(settings[0].fields[0].readOnly,true);
 dialog.apply({caption:'新ラベル',selection_mode:'folder',initial_type:'Drives',initial_path:'',context_menu:false,filter:''});
 assert.equal(changes[0].caption,'新ラベル');assert.equal(changes[0].initial.type,'Drives');
 const picker=form.querySelector('.ge-file-pick');picker.focus();picker.emit('keydown',r.event(picker,'/'));await idle();
 assert.equal(p.calls[0][1].initial.type,'Files_Exp_Root');
 r.shadow().querySelector('[data-entry-id]').click();await idle();r.node('kex-pick-current').click();await idle();
 assert.equal(f.getValue(),'F:/FRB');assert.equal(changes.at(-1),'F:/FRB');
 const sourceInput=m.input;sourceInput.value='F:/changed';sourceInput.emit('input',{});
 assert.equal(f.getValue(),'F:/FRB');m.setReadOnly(true);assert.equal(markdown.querySelector('.ge-file-pick').disabled,true);
 f.destroy();m.destroy();assert.equal(r.popup(),null);
});

test('TextBox is a registered strategy; both hosts use the same frame, settings and value contract',()=>{
 const r=runtime();
 vm.runInNewContext(readFileSync(new URL('../../markdown_core/markdown_core.js',import.meta.url),'utf8'),{globalThis:r.win,document:r.doc});
 for(const name of ['../../editor_contract/field_registry.js','../../editor_contract/string_field.js','../path_field.js','../../text_box/text_box.js'])vm.runInNewContext(readFileSync(new URL(name,import.meta.url),'utf8'),{globalThis:r.win,AbortController});
 const R=r.win.FRBFieldRegistry,form=r.doc.createElement('div'),md=r.doc.createElement('div');r.doc.body.append(form,md);
 const strategy=R.requireType('text'),spec={type:'text',caption:'備考',field:'remarks',dataPath:'$'};
 assert.deepEqual([...strategy.configKeys],['caption','placeholder']);
 let changes=[],applied=[],dialogs=[];
 r.win.FRBPropertyGrid={dialog(title,fields,apply,opts){const dialog={title,fields,apply,opts,open:true,close(){this.open=false;}};dialogs.push(dialog);return dialog;}};
 const f=R.mount(form,{spec,value:'original',id:'form_field',onChange:v=>changes.push(v),onSettings:current=>R.settings(current,{form:true,path:'remarks',apply:v=>applied.push(v)})});
 const sourceButton=r.win.FRBMarkdownCore.sourceButton(r.doc.createElement('button'));
 const m=R.mount(md,{spec,value:'original',sourceButtons:[sourceButton],onSettings:current=>R.settings(current,{apply:v=>applied.push(v)})});
 assert.equal(form.children[0].textContent,md.children[0].textContent);
 assert.equal(form.children[0].htmlFor,'form_field');assert.equal(f.controls.children.length,1);assert.equal(m.controls.children.length,2);
 assert.equal(form.querySelector('.ge-file-pick'),null);
 f.setValue('from host');assert.equal(f.getValue(),'from host');assert.equal(changes.length,0);
 f.input.value='from person';f.input.emit('input',{});assert.deepEqual(changes,['from person']);assert.equal(f.getValue(),'from person');
 f.setReadOnly(true);assert.equal(f.input.readOnly,true);
 f.controls.children[0].onclick({stopPropagation(){}});
 assert.equal(dialogs[0].fields[0].readOnly,true);
 assert.ok(dialogs[0].fields.some(p=>p.key==='placeholder'));
 dialogs[0].apply({binding:'$.remarks',caption:'備考',placeholder:''});assert.equal(applied.length,0);
 dialogs[0].apply({binding:'$.remarks',caption:'内容',placeholder:'入力してください'});
 assert.equal(applied[0].placeholder,'入力してください');assert.equal(applied[0].caption,'内容');
 m.controls.children.at(-1).onclick({stopPropagation(){}});
 dialogs[1].apply({dataPath:'$.incident',field:'note',caption:'備考',placeholder:'詳細'});
 assert.equal(applied[1].dataPath,'$.incident');assert.equal(applied[1].field,'note');
 f.updateSpec(applied[0]);assert.equal(f.input.placeholder,'入力してください');
 f.destroy();m.destroy();assert.equal(dialogs[0].open,false);assert.equal(dialogs[1].open,false);
 // A further strategy is introduced solely by registration, before the host menu loads.
 R.register({type:'trial',fence:'trial-field',label:'Trial Field',defaultField:'trial_value',defaults:{caption:'Trial'},mount:strategy.mount});
 vm.runInNewContext(readFileSync(new URL('../../slash_menu/slash_menu.js',import.meta.url),'utf8'),{window:r.win});
 const items=r.win.FRBMarkdownSnippets.groups.find(x=>x.label==='コンポーネント').items;
 assert.ok(items.some(x=>x.id==='textbox'));assert.ok(items.some(x=>x.id==='keyboarder-ex'));assert.ok(items.some(x=>x.id==='trial-field'));
 const editor={options:{fieldComponentHost:{nextField:(_,base)=>base}},getValue:()=>''};
 const snippet=items.find(x=>x.id==='textbox').template(editor);
 assert.equal(R.parse(snippet).field,'text_value');assert.equal(R.parse(snippet).type,'text');
});
