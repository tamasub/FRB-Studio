import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const studio=path.resolve(here,'../../..');
const source=fs.readFileSync(path.join(studio,'components/message_toast/message_toast.js'),'utf8');
const css=fs.readFileSync(path.join(studio,'components/message_toast/message_toast.css'),'utf8');

class El{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.className='';this.parentNode=null;this.textContent='';this.listeners={};
  this.classList={_set:new Set(),add:(...c)=>c.forEach(x=>this.classList._set.add(x)),
   remove:(...c)=>c.forEach(x=>this.classList._set.delete(x)),contains:c=>this.classList._set.has(c)};}
 setAttribute(k,v){this[k]=v;}
 append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
 click(){for(const fn of this.listeners.click||[])fn();}
 querySelector(sel){const cls=sel.slice(1);return this.children.find(c=>c.className.split(' ').includes(cls))||null;}
 get firstElementChild(){return this.children[0]||null;}
}
function context(){
 const timers=[];let seq=0;
 const body=new El('body');
 const document={body,createElement:tag=>new El(tag),querySelector:()=>null};
 const ctx=vm.createContext({console,document,
  setTimeout:(fn,ms)=>{const t={id:++seq,fn,ms,cleared:false};timers.push(t);return t.id;},
  clearTimeout:id=>{const t=timers.find(t=>t.id===id);if(t)t.cleared=true;},
  requestAnimationFrame:fn=>fn()});
 ctx.window=ctx;ctx.globalThis=ctx;
 vm.runInContext(source,ctx,{filename:'message_toast.js'});
 const fire=ms=>{for(const t of timers.filter(t=>!t.cleared&&t.ms===ms))t.fn();};
 return {ctx,body,timers,fire,toast:ctx.FRBMessageToast};
}

test('durations follow the Studio practice: error 6.8s, others 4.2s, floor 1.2s',()=>{
 const {toast}=context();
 assert.equal(toast.durationFor('error'),6800);
 for(const kind of ['info','success','warn'])assert.equal(toast.durationFor(kind),4200);
 assert.equal(toast.durationFor('error',100),1200);
 assert.equal(toast.durationFor('info',9000),9000);
});

test('classify uses the Studio vocabulary',()=>{
 const {toast}=context();
 assert.equal(toast.classify('保存に失敗しました'),'error');
 assert.equal(toast.classify('入力できない値です'),'error');
 assert.equal(toast.classify('確認してください'),'warn');
 // Progress notices are not warnings: 「確認 実行確認待ち…」never toasts.
 assert.equal(toast.classify('実行確認待ち…'),'info');
 assert.equal(toast.classify('実行準備中…'),'info');
 assert.equal(toast.classify('保存しました。'),'success');
 assert.equal(toast.classify('読み込み中…'),'info');
});

test('show stacks at right-bottom, auto-closes, click closes sooner',()=>{
 const {toast,body,fire}=context();
 const el=toast.show('入力できない値です',{kind:'error'});
 assert.ok(el);assert.equal(body.children[0].className,'frb-message-toast-stack');
 assert.equal(el.dataset.kind,'error');
 assert.equal(el.querySelector('.frb-message-toast-title').textContent,'エラー');
 assert.equal(el.querySelector('.frb-message-toast-body').textContent,'入力できない値です');
 assert.ok(el.classList.contains('visible'));
 fire(6800);assert.ok(!el.classList.contains('visible'));
 const el2=toast.show('保存しました。',{kind:'success'});
 el2.click();assert.ok(!el2.classList.contains('visible'));
});

test('sticky stays until the person closes it',()=>{
 const {toast,timers}=context();
 const el=toast.show('保存が拒否されました',{kind:'error',sticky:true});
 assert.equal(timers.filter(t=>t.ms===6800).length,0);
 assert.ok(el.classList.contains('visible'));
 el.click();assert.ok(!el.classList.contains('visible'));
});

test('same notice refreshes instead of stacking copies; empty/suppressed show nothing',()=>{
 const {toast,body}=context();
 const a=toast.show('入力できない値です',{kind:'error'});
 const b=toast.show('入力できない値です',{kind:'error'});
 assert.equal(a,b);assert.equal(body.children[0].children.length,1);
 assert.equal(toast.show('  '),null);
 assert.equal(toast.show('x',{toast:false}),null);
});

test('font is measured against the surroundings and kinds keep Studio edges',()=>{
 assert.match(css,/font:12px\/1\.35 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif/);
 assert.match(css,/\.frb-message-toast\.error\{border-color:rgba\(239,68,68,\.42\)/);
 // Above the document footer, and a flowing toast never intercepts
 // clicks, so it cannot cover the save button and make it unpressable.
 assert.match(css,/right:18px;bottom:76px/);
 assert.match(css,/\.frb-message-toast\{pointer-events:none;/);
 assert.match(css,/\.frb-message-toast\[data-sticky\]\{pointer-events:auto;/);
 assert.match(css,/\.frb-message-toast:not\(\[data-sticky\]\) \.frb-message-toast-close\{display:none;\}/);
});

test('editor delegates status to the common component and assets are registered',()=>{
 const editor=fs.readFileSync(path.join(studio,'components/generic_editor/editor.js'),'utf8');
 assert.match(editor,/FRBMessageToast\?\.show\(text/);
 assert.match(editor,/statusDefaultText\(\)/);
 assert.doesNotMatch(editor,/classList\.toggle\('error',bad\)/);
 assert.doesNotMatch(editor,/実行確認待ち/);
 const assets=fs.readFileSync(path.join(studio,'components/generic_editor/markdown_assets.mjs'),'utf8');
 assert.match(assets,/message_toast\/message_toast\.js/);
 assert.match(assets,/message_toast\/message_toast\.css/);
});
