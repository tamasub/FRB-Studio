// Contract test, using real Editor/completion/tools and stub DOM/candidate popup ports.
// Browser layout, focus and native IME are intentionally tested separately by the Console smoke suite.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function harness(){
    let popupSerial=0;
    class Element extends EventTarget{
        constructor(tag,doc){super();this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.childNodes=[];this.attributes={};this.className='';this.value='';this.selectionStart=this.selectionEnd=0;this.disabled=false;this.classList={add:name=>{this.className+=' '+name;},remove:name=>{this.className=this.className.split(' ').filter(v=>v!==name).join(' ');}};}
        append(...nodes){this.childNodes.push(...nodes);}
        replaceChildren(...nodes){this.childNodes=nodes;}
        setAttribute(k,v){this.attributes[k]=v;}
        closest(){return this.ownerDocument.modal??null;}
        querySelector(){return null;}
        focus(){this.ownerDocument.activeElement=this;}
        setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
        setRangeText(value,start,end){this.value=this.value.slice(0,start)+value+this.value.slice(end);this.setSelectionRange(start+value.length,start+value.length);}
    }
    const document={defaultView:{AbortController},createElement:tag=>new Element(tag,document),createTextNode:v=>v};
    const combos=[],trees=[];
    const window={
        FRBChoiceCombo:{setupChoices(options){
            const combo={options,id:options.popupId??'unique-'+(++popupSerial),
                closed:true,destroyed:false,showChoices(filter){this.closed=false;this.items=options.getChoices();this.filter=filter;},
                close(){this.closed=true;},destroy(){this.close();this.destroyed=true;},
                choose(value){this.close();options.onChoose(value);}};
            combos.push(combo);return combo;
        }},
        FRBKeyboarderExWeb:{createPopup(anchor,options){
            const item={anchor,options,panel:document.createElement('div'),isOpen:false,show(){this.isOpen=true;return true;},destroy(){this.isOpen=false;this.destroyed=true;},focus(){}};
            trees.push(item);return item;
        }}
    };
    const sandbox=vm.createContext({window,fetch(){throw Error('Editor must not access network');}});
    for(const file of ['completion.js','command_tools.js','logos_editor.js']){
        vm.runInContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),sandbox,{filename:file});
    }
    const catalog={qiita:{roots:[],definitions:[]},work:{roots:{FRB:'repo'},members:{repo:{'Git.Status':{args:'none',result:'repo'},'Git.Push':{args:'none',result:'repo'}}}},context:{}};
    const mount=(options={})=>{
        const host=document.createElement('div'),editor=window.FRBLogosEditor.mount(host,{catalog,...options});
        const [input,bar]=host.childNodes[0].childNodes;
        return {host,editor,input,plus:bar.childNodes[0],down:bar.childNodes[1],help:bar.childNodes[2],combo:combos.at(-1)};
    };
    return {mount,document,trees,window};
}
function event(target,type,props={}){
    const e=new Event(type,{cancelable:true});
    for(const [key,value] of Object.entries(props))Object.defineProperty(e,key,{value});
    target.dispatchEvent(e);return e;
}
function type(input,value,props={}){
    input.value=value;input.setSelectionRange(value.length,value.length);event(input,'input',props);
}
function store(){
    let data={history:['過去2','過去1'],favorites:[]},calls=[];
    const clone=()=>structuredClone(data);
    return {calls,read:async()=>{calls.push(['read']);return clone();},add:async(kind,command)=>{calls.push(['add',kind,command]);data[kind]=[command,...data[kind].filter(x=>x!==command)];return clone();},
        delete:async command=>{calls.push(['delete',command]);for(const k of Object.keys(data))data[k]=data[k].filter(x=>x!==command);return clone();}};
}
test('value, change, Enter, disabled, and IME: caller owns action',async()=>{
    const {mount}=harness(), changes=[],submits=[];
    const a=mount({initialValue:'初期',onChange:v=>changes.push(v),onSubmit:v=>submits.push(v)});
    await a.editor.ready;
    assert.equal(a.editor.getValue(),'初期');assert.deepEqual(changes,[]);
    a.editor.setValue('外部');assert.deepEqual(changes,[]);
    type(a.input,'入力');assert.deepEqual(changes,['入力']);
    assert.equal(event(a.input,'keydown',{key:'Enter'}).defaultPrevented,true);assert.deepEqual(submits,['入力']);
    event(a.input,'compositionstart');type(a.input,'変換中',{isComposing:true});
    event(a.input,'keydown',{key:'Enter',isComposing:true});assert.deepEqual(submits,['入力']);assert.deepEqual(changes,['入力']);
    event(a.input,'compositionend');assert.deepEqual(changes,['入力','変換中']);
    a.editor.setDisabled(true);assert.equal(a.input.disabled,true);assert.equal(a.help.disabled,true);
    event(a.input,'keydown',{key:'Enter'});assert.deepEqual(submits,['入力']);
    a.editor.setDisabled(false);assert.equal(a.input.disabled,false);
    a.editor.destroy();event(a.input,'input');assert.equal(a.host.childNodes.length,0);assert.equal(a.combo.destroyed,true);
});
test('candidate replacement and tree insertion notify exactly once; multiple instances isolated',()=>{
    const {mount,document,trees}=harness(),first=[],second=[];
    const a=mount({onChange:v=>first.push(v)}),b=mount({onChange:v=>second.push(v)});
    assert.notEqual(a.combo.id,b.combo.id);assert.equal(a.input.id,undefined);assert.equal(b.input.id,undefined);
    type(a.input,'FRB.Git.Statu');event(a.input,'keydown',{ctrlKey:true,code:'Space'});
    assert.equal(a.combo.closed,false);assert.equal(a.combo.items.some(x=>x.label==='Git.Status'),true);
    a.combo.choose('Git.Status');assert.equal(a.editor.getValue(),'FRB.Git.Status');assert.deepEqual(first,['FRB.Git.Statu','FRB.Git.Status']);
    assert.equal(b.editor.getValue(),'');assert.deepEqual(second,[]);
    document.modal=document.createElement('dialog');
    b.help.onclick();assert.equal(trees.at(-1).options.mount,document.modal);
    const treeRoot=trees.at(-1).panel.childNodes[2];
    const details=treeRoot.childNodes[0], statusButton=details.childNodes[1].childNodes[0];
    statusButton.onclick();assert.equal(b.editor.getValue(),'FRB.Git.Status');assert.deepEqual(second,['FRB.Git.Status']);
    a.editor.destroy();b.editor.destroy();assert.equal(a.combo.destroyed,true);assert.equal(b.combo.destroyed,true);
});
test('injected store owns persistence; favorites, history recall/delete, draft and local usage',async()=>{
    const {mount}=harness(),historyStore=store(),notices=[],changes=[];
    const a=mount({historyStore,onNotice:m=>notices.push(m),onChange:v=>changes.push(v)});
    await a.editor.ready;
    type(a.input,'下書き');event(a.input,'keydown',{key:'ArrowUp'});assert.equal(a.editor.getValue(),'過去2');
    event(a.input,'keydown',{key:'ArrowUp'});assert.equal(a.editor.getValue(),'過去1');
    event(a.input,'keydown',{key:'ArrowDown'});event(a.input,'keydown',{key:'ArrowDown'});assert.equal(a.editor.getValue(),'下書き');
    await a.plus.onclick();assert.deepEqual(historyStore.calls.at(-1),['add','favorites','下書き']);assert.equal(notices.at(-1),'コマンドを登録しました');
    a.editor.setValue('');await a.down.onclick();assert.equal(a.combo.closed,false);
    a.combo.choose('下書き');assert.equal(a.editor.getValue(),'下書き');assert.equal(changes.at(-1),'下書き');
    await a.down.onclick();await a.combo.options.onDeleteChoice({value:'下書き'});assert.deepEqual(historyStore.calls.at(-1),['delete','下書き']);
    const before=historyStore.calls.length;
    a.editor.rememberCommand('実行済');event(a.input,'keydown',{key:'ArrowUp'});assert.equal(a.editor.getValue(),'実行済');assert.equal(historyStore.calls.length,before);
    a.editor.destroy();
    const b=mount();assert.equal(b.plus.disabled,true);assert.equal(b.down.disabled,true);
    // No onSubmit: Enter is consumed, not submitted to the surrounding form.
    assert.equal(event(b.input,'keydown',{key:'Enter'}).defaultPrevented,true);
    b.editor.destroy();
});
