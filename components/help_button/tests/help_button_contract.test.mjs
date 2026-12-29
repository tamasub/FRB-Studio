import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const studio=path.resolve(here,'../../..');
const load=(ctx,rel)=>vm.runInContext(fs.readFileSync(path.join(studio,rel),'utf8'),ctx,{filename:rel});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* Fake DOM. ownerDocument is getter-only on real DOM nodes (assigning
 * throws in strict mode); mirror that so components cannot pass here
 * and break on the real machine (BooleanBox combo outage, 2026-12-29). */
const fakeDocument={activeElement:null,defaultView:{innerWidth:1024,innerHeight:768},
 createElement:tag=>fakeElement(tag),createTextNode:text=>({textContent:text})};
function fakeElement(tag){
 const el={tagName:tag.toUpperCase(),children:[],dataset:{},style:{},listeners:{},
  classList:{_set:new Set(),add(...c){c.forEach(x=>this._set.add(x));},
   remove(...c){c.forEach(x=>this._set.delete(x));},contains(c){return this._set.has(c);}},
  attrs:{},setAttribute(name,value){el.attrs[name]=value;},
  getAttribute:name=>el.attrs[name]??null,
  addEventListener(name,fn){(el.listeners[name]??=[]).push(fn);},
  append(...nodes){el.children.push(...nodes);},
  replaceChildren(...nodes){el.children=[...nodes];},
  remove(){el.removed=true;},
  get childElementCount(){return el.children.length;},
  getBoundingClientRect:()=>({left:100,top:100,bottom:129,right:134,width:34,height:29}),
  focus(){el.focused=true;},
  textContent:'',hidden:false};
 Object.defineProperty(el,'ownerDocument',{get:()=>fakeDocument});
 return el;
}
const fire=(el,name,event={})=>{for(const fn of el.listeners[name]||[])fn({preventDefault(){},stopPropagation(){},...event});};

function context({withMarkdown=true}={}){
 const ctx=vm.createContext({console,setTimeout,clearTimeout,document:fakeDocument});
 ctx.globalThis=ctx;
 if(withMarkdown)load(ctx,'components/markdown_core/markdown_core.js');
 load(ctx,'components/help_button/help_button.js');
 return ctx;
}

test('hover opens, mouse away from button and popup closes (no click pin)',async()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{
  guidance:'- **登録フォルダー（registered）**：説明',title:'検索対象の方式について',closeDelay:10});
 const [button,popup]=host.children;
 assert.equal(button.textContent,'?');
 assert.equal(button.attrs['aria-label'],'検索対象の方式について');
 assert.equal(help.isOpen(),false);
 assert.equal(popup.hidden,true);
 fire(button,'mouseenter');
 assert.equal(help.isOpen(),true);
 assert.equal(popup.hidden,false);
 assert.equal(button.attrs['aria-expanded'],'true');
 // Click must not pin it open.
 fire(button,'click');
 fire(button,'mouseleave');
 await sleep(30);
 assert.equal(help.isOpen(),false);
 assert.equal(popup.hidden,true);
 assert.equal(button.attrs['aria-expanded'],'false');
 help.destroy();
});

test('moving from button into popup keeps it open; leaving popup closes',async()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{guidance:'説明',closeDelay:10});
 const [button,popup]=host.children;
 fire(button,'mouseenter');
 fire(button,'mouseleave');
 fire(popup,'mouseenter'); // crossed the gap into the window
 await sleep(30);
 assert.equal(help.isOpen(),true);
 fire(popup,'mouseleave');
 await sleep(30);
 assert.equal(help.isOpen(),false);
 help.destroy();
});

test('guidance renders as read-only Markdown; title shown',()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{
  guidance:'- **甲**：説明\n- 乙',title:'題'});
 const popup=host.children[1];
 assert.equal(popup.children[0].textContent,'題');
 const rendered=popup.children[1].children[0];
 assert.equal(rendered.className,'frb-md-preview');
 help.destroy();
});

test('empty guidance hides the button; update shows and hides',()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{guidance:'',title:'題',closeDelay:10});
 const button=host.children[0];
 assert.equal(button.hidden,true);
 fire(button,'mouseenter');
 assert.equal(help.isOpen(),false);
 help.update({guidance:'説明'});
 assert.equal(button.hidden,false);
 fire(button,'mouseenter');
 assert.equal(help.isOpen(),true);
 help.update({guidance:''});
 assert.equal(help.isOpen(),false);
 assert.equal(button.hidden,true);
 help.destroy();
});

test('focus opens, Escape closes; fallback text without MarkdownCore',()=>{
 const ctx=context({withMarkdown:false});
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{guidance:'素の説明',closeDelay:10});
 const [button,popup]=host.children;
 assert.equal(popup.children[0].children.length,0);
 assert.equal(popup.children[0].textContent,'素の説明');
 fire(button,'focus');
 assert.equal(help.isOpen(),true);
 fire(button,'keydown',{key:'Escape'});
 assert.equal(help.isOpen(),false);
 help.destroy();
});

test('asset manifest loads help_button before combo_box',()=>{
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/\/components\/help_button\/help_button\.js/);
 assert.match(assets,/\/components\/help_button\/help_button\.css/);
 assert.ok(assets.indexOf('help_button/help_button.js')<assets.indexOf('combo_box/combo_box.js'));
});

test('popup right edge aligns to the ? button right edge (no overflow)',()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{guidance:'説明',closeDelay:10});
 const [button,popup]=host.children;
 // Button at the right end of its control, as in option settings.
 button.getBoundingClientRect=()=>({left:900,top:100,bottom:129,right:934,width:34,height:29});
 fire(button,'mouseenter');
 assert.equal(popup.style.width,'520px');
 assert.equal(popup.style.left,'414px'); // 934 - 520: right edges aligned
 assert.equal(parseInt(popup.style.left,10)+parseInt(popup.style.width,10),934);
 help.destroy();
});

test('popup stays inside the viewport when right-aligning would overflow left',()=>{
 const ctx=context();
 const host=fakeElement('span');
 const help=ctx.FRBHelpButton.mount(host,{guidance:'説明',closeDelay:10});
 const [button,popup]=host.children;
 fire(button,'mouseenter'); // default fake rect: right=134, width=520
 assert.equal(popup.style.left,'8px');
 help.destroy();
});
