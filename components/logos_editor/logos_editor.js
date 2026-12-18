/* FRB Logos Editor: expression authoring only. The caller owns persistence and execution. */
(function(g) {
    'use strict';
    const EMPTY_CATALOG = {qiita:{definitions:[],roots:[]},work:null,context:{}};
    function mount(root, options={}) {
        if(!root || root.childNodes.length) throw new TypeError('Logos Editor requires an empty mount element');
        const doc=root.ownerDocument, life=new doc.defaultView.AbortController();
        const {ids={},historyStore=null,onChange=()=>{},onSubmit,onNotice,catalog=EMPTY_CATALOG,
            placeholder='Logos記述...',initialValue='',disabled=false}=options;
        const normalizedCatalog={...EMPTY_CATALOG,...catalog,qiita:catalog?.qiita??EMPTY_CATALOG.qiita,context:catalog?.context??{}};
        const create=(tag,cls,txt)=>{
            const el=doc.createElement(tag);
            if(cls) el.className=cls;
            if(txt!==undefined) el.textContent=txt;
            return el;
        };
        const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal:life.signal});
        const identify=(el,key)=>{if(ids[key])el.id=ids[key];return el;};
        root.classList.add('frb-logos-editor');
        root.setAttribute('data-frb-editor-enter','true');
        const box=create('div','logos-command-box');
        const input=identify(create('input','logos-editor-input'),'input');
        input.type='text';input.setAttribute('aria-label',options.label??'業務記述');
        input.autocomplete='off';input.spellcheck=false;input.placeholder=placeholder;
        input.value=String(initialValue??'');
        const bar=create('div','logos-command-tools');
        function control(key,text,label) {
            const btn=identify(create('button','',text),key);
            btn.type='button';btn.setAttribute('aria-label',label);btn.title=label;return btn;
        }
        const plus=control('favorite','＋','コマンドを登録');
        const down=control('history','▼','コマンド履歴');
        const help=control('tree','？','能力ツリー');
        bar.append(plus,down,help);box.append(input,bar);root.append(box);
        const notice=onNotice?null:create('div','logos-editor-notice');
        if(notice){notice.setAttribute('role','status');notice.hidden=true;root.append(notice);}
        let lastValue=input.value, commands=[], cursor=0, draft='', disposed=false, composing=false, completion;
        function changed(origin='programmatic') {
            if(disposed||lastValue===input.value)return;
            lastValue=input.value;onChange(lastValue, origin);
        }
        function setValue(value,{notify=false}={}) {
            if(disposed)return;
            closePopups();
            input.value=String(value??'');
            if(notify)changed();else lastValue=input.value;
        }
        function setHistory(saved) {
            commands=[...saved].reverse();cursor=commands.length;draft='';
        }
        const tools=g.FRBLogosCommandTools.mount(input,normalizedCatalog,()=>completion,{
            plus,down,help,historyStore,onHistory:setHistory,onChange:()=>changed('selection'),
            onNotice:message=>{if(onNotice)onNotice(message);else{notice.hidden=!message;notice.textContent=message;}}
        });
        completion=g.FRBLogosCompletion.mount(input,root,normalizedCatalog,tools,{popupId:ids.popup,onChange:()=>changed('selection')});
        function closePopups(){tools.close();completion.close();}
        function setDisabled(flag){
            if(disposed)return;
            input.disabled=!!flag;tools.enable(!flag);if(flag)closePopups();
        }
        listen(input,'input',event=>{if(!composing&&!event.isComposing)changed('input');});
        listen(input,'compositionstart',()=>{composing=true;});
        listen(input,'compositionend',()=>{composing=false;changed('compositionend');});
        listen(input,'keydown',event=>{
            if(event.defaultPrevented||event.isComposing||event.keyCode===229||composing||input.disabled)return;
            if(event.key==='Enter'){
                // Never implicitly submit a host form. The caller chooses what Enter means.
                event.preventDefault();event.stopPropagation();
                closePopups();onSubmit?.(input.value);return;
            }
            if(!['ArrowUp','ArrowDown'].includes(event.key)||!commands.length)return;
            event.preventDefault();
            if(cursor===commands.length)draft=input.value;
            cursor=Math.max(0,Math.min(commands.length,cursor+(event.key==='ArrowUp'?-1:1)));
            setValue(cursor===commands.length?draft:commands[cursor],{notify:true});
            input.setSelectionRange(input.value.length,input.value.length);
        });
        setDisabled(disabled);
        const ready=tools.load();
        return Object.freeze({
            getValue:()=>input.value,getControlElement:()=>input,setValue,setDisabled,closePopups,ready,
            focus:()=>{if(!disposed)input.focus();},
            // A caller reports a used command for local navigation; no execution or history writes occur here.
            rememberCommand(command){if(!disposed){commands.push(String(command));cursor=commands.length;draft='';}},
            destroy(){if(disposed)return;disposed=true;life.abort();tools.destroy();completion.destroy();root.replaceChildren();root.classList.remove('frb-logos-editor');root.removeAttribute('data-frb-editor-enter');}
        });
    }
    g.FRBLogosEditor=Object.freeze({mount});
})(window);
