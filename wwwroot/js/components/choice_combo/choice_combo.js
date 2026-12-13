/* FRB Choice Combo: generic candidate selection, no query/Def dependency. */
(function(g){
  'use strict';
  const VALUE_CANDIDATE_LIMIT=50;
  function valueCandidatePage(items, query='', limit=VALUE_CANDIDATE_LIMIT) {
    const needle=String(query??'').trim().toLocaleLowerCase();
    const matches=needle ? (Array.isArray(items)?items:[]).filter(x=>
      [x.label,x.id,x.value].some(v=>String(v??'').toLocaleLowerCase().includes(needle))) : [...(Array.isArray(items)?items:[])];
    const capped=Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : VALUE_CANDIDATE_LIMIT);
    return {items:matches.slice(0,capped), total:matches.length, omitted:Math.max(0,matches.length-capped), limit:capped};
  }

  let serial=0;
  function setup(args={}) {
    const {input,section}=args;
    if(!input||!section)throw new TypeError('Choice Combo requires input and section');
    const doc=input.ownerDocument, win=doc.defaultView;
    const life=new win.AbortController(), listen=(el,event,fn,opts={})=>el.addEventListener(event,fn,{...opts,signal:life.signal});
    // Placement is an invariant, not a caller option. Legacy layout/density/maxWidth inputs are ignored.
    const create=(tag,cls,text)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
    const popup=create('div','frb-choice-combo studio-smart-search-suggestions');
    popup.id=args.popupId||`frb-choice-combo-${++serial}`;
    popup.setAttribute('role','listbox');popup.setAttribute('aria-label','Smart Search 補完候補');popup.hidden=true;
    // A floating popup inside a modal dialog must remain within its top layer.
    const floating=create('div','frb-choice-combo-layer frb-property-choice-layer');
    floating.append(popup); // Attach only while open, outside the caller's layout.

    input.setAttribute('aria-controls',popup.id);input.setAttribute('aria-autocomplete','list');
    const hint=create('div','studio-smart-search-hint'), filter=create('input','studio-smart-search-candidate-filter'), summary=create('div','studio-smart-search-candidate-summary'), list=create('div','studio-smart-search-option-list');
    filter.type='text';filter.autocomplete='off';filter.placeholder='候補を検索…';filter.setAttribute('aria-label','補完候補を絞り込む');summary.setAttribute('role','status');
    const tools=create('div','studio-smart-search-multi-tools'),count=create('span'),clear=create('button','','解除'),apply=create('button','','複数選択を確定');
    count.setAttribute('role','status');clear.type=apply.type='button';tools.append(count,clear,apply);popup.append(hint,filter,summary,list,tools);
    let state=null,copyMenu=null,frame=0,lastGeometry=null;
    const keyOf=item=>String(item.selectionValue??item.value);
    function updateMulti(){
      tools.hidden=!state?.multiple;popup.setAttribute('aria-multiselectable',String(!!state?.multiple));
      if(!state?.multiple)return;
      count.textContent=`${state.selected.size}件選択`;
      list.querySelectorAll('[data-multi-value]').forEach(el=>{const checked=state.selected.has(el.dataset.multiValue);el.querySelector('input').checked=checked;el.setAttribute('aria-selected',String(checked));});
    }
    function highlight(){
      if(!state)return;
      const options=list.querySelectorAll('[role="option"]');options.forEach((el,i)=>{el.classList.toggle('is-active',i===state.index);el.setAttribute('aria-selected',String(state.multiple?state.selected.has(el.dataset.multiValue):i===state.index));});
      const el=options[state.index];if(el){input.setAttribute('aria-activedescendant',el.id);const r=el.getBoundingClientRect(),b=list.getBoundingClientRect();if(r.top<b.top)list.scrollTop-=b.top-r.top;else if(r.bottom>b.bottom)list.scrollTop+=r.bottom-b.bottom;}else input.removeAttribute('aria-activedescendant');
    }
    function toggle(item){if(!state?.multiple||!item)return;state.multipleActive=true;const value=keyOf(item);if(state.selected.has(value))state.selected.delete(value);else state.selected.add(value);updateMulti();}
    function close(){copyMenu?.close();copyMenu=null;state=null;win.cancelAnimationFrame(frame);frame=0;lastGeometry=null;popup.hidden=true;floating.remove();tools.hidden=true;list.replaceChildren();filter.value='';summary.hidden=true;summary.textContent='';input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
    function cancel(restore=false){close();if(restore&&input.isConnected)input.focus({preventScroll:true});args.onCancel?.();}
    function confirmMulti(){if(!state?.multiple)return;const current=state, values=[...current.selected];close();current.onApply?.(values);}
    function choose(i){const current=state,item=current?.items[i];if(!item)return;if(current.multiple&&current.toggleOnChoose){toggle(item);return;}close();current.onChoose?.(item);}
    listen(clear,'click',()=>{if(state?.multiple){state.selected.clear();state.multipleActive=true;updateMulti();}});listen(apply,'click',confirmMulti);listen(tools,'mousedown',e=>e.preventDefault());
    // Fit to the available viewport, not the search section. A modal must keep
    // the portal in its own top layer; ordinary panels use the document body.
    function attach(){
      const parent=input.closest('dialog[open]')||doc.body;
      if(floating.parentNode!==parent)parent.append(floating);
      const theme=win.getComputedStyle(input);
      for(const name of ['--panel','--text','--muted','--line']){
        const value=theme.getPropertyValue(name).trim();if(value)floating.style.setProperty(name,value);else floating.style.removeProperty(name);
      }
      floating.classList.toggle('dark',!!input.closest('.dark'));
    }
    function place(force=false){
      if(!state)return;
      if(!input.isConnected||!input.getClientRects().length){close();return;}
      const i=input.getBoundingClientRect(),v=win.visualViewport;
      const vw=Math.min(doc.documentElement.clientWidth,v?.width??win.innerWidth),vh=Math.min(doc.documentElement.clientHeight,v?.height??win.innerHeight);
      const left=(v?.offsetLeft??0)+Math.min(8,vw/10),top=(v?.offsetTop??0)+Math.min(8,vh/10),right=(v?.offsetLeft??0)+vw-Math.min(8,vw/10),bottom=(v?.offsetTop??0)+vh-Math.min(8,vh/10);
      const geom=[i.left,i.top,i.right,i.bottom,left,top,right,bottom].join(',');
      if(!force&&geom===lastGeometry)return;lastGeometry=geom;
      const clamp=(n,min,max)=>Math.max(min,Math.min(n,Math.max(min,max)));
      const width=Math.max(1,Math.min(Math.max(i.width,300),480,right-left)),height=Math.max(1,bottom-top);
      const below=Math.max(0,bottom-Math.max(top,i.bottom+4)),above=Math.max(0,Math.min(bottom,i.top-4)-top);
      const set=(name,value)=>popup.style.setProperty(name,value,'important');
      set('width',width+'px');set('left',clamp(i.left,left,right-width)+'px');
      // Measure the normal chrome, then choose density/placement internally.
      // Keep a useful list rather than selecting an arbitrarily short side.
      popup.removeAttribute('data-density');popup.removeAttribute('data-cramped');
      set('max-height',Math.min(350,height)+'px');
      const chrome=()=>{const css=win.getComputedStyle(popup);return [hint,filter,summary,tools].reduce((n,el)=>{if(el.hidden)return n;const c=win.getComputedStyle(el);return n+el.offsetHeight+parseFloat(c.marginTop||0)+parseFloat(c.marginBottom||0);},0)+['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((n,k)=>n+parseFloat(css[k]||0),0);};
      const desired=()=>Math.min(350,chrome()+Math.min(list.scrollHeight,250));
      const natural=desired(), side=below>=natural?'below':above>=natural?'above':below>=above?'below':'above';
      const space=side==='below'?below:above;
      let capacity=space;
      // Prefer overlaying the anchor to hiding all but one row in a tiny gap.
      if(space<Math.min(natural,chrome()+Math.min(list.scrollHeight,72)))capacity=height;
      if(capacity<Math.min(natural,chrome()+Math.min(list.scrollHeight,72)))popup.dataset.density='compact';
      if(capacity<chrome()+Math.min(list.scrollHeight,24))popup.dataset.cramped='true';
      set('max-height',Math.max(1,Math.min(350,capacity))+'px');
      const h=popup.offsetHeight;
      const y=capacity===height?clamp(i.bottom+4,top,bottom-h):side==='above'?clamp(i.top-4-h,top,bottom-h):clamp(i.bottom+4,top,bottom-h);
      set('top',y+'px');
    }
    function track(){frame=0;if(!state)return;place();if(state)frame=win.requestAnimationFrame(track);}
    function draw(){
      if(!state)return;list.replaceChildren();
      hint.textContent=state.multiple?'値を選択 · クリック / Space：チェック · 確定 / Esc：閉じる':state.hint??'候補  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる';
      summary.hidden=!state.showSummary||!state.omitted;summary.textContent=summary.hidden?'':`候補は${state.items.length}件まで表示（該当${state.total}件、残り${state.omitted}件は省略）。候補検索で省略分も探せます。`;
      if(!state.items.length)list.append(create('div','studio-smart-search-empty',state.emptyText??'候補はありません'));
      state.items.forEach((item,i)=>{
        const row=create('div','studio-smart-search-option'+(i===state.index?' is-active':''));row.id=`${popup.id}-option-${i}`;row.setAttribute('role','option');
        const label=create('span','',item.label);label.title=item.label;const detail=create('small','',item.detail??(item.value===item.label?'':item.value));detail.title=detail.textContent;
        if(state.multiple){row.dataset.multiValue=keyOf(item);const check=create('input');check.type='checkbox';check.tabIndex=-1;check.setAttribute('aria-label',item.label+' を複数選択');check.checked=state.selected.has(row.dataset.multiValue);check.addEventListener('click',e=>{e.stopPropagation();state.index=i;toggle(item);highlight();});row.append(check);}
        row.append(label,detail);row.addEventListener('mousedown',e=>e.preventDefault());row.addEventListener('click',()=>{if(state?.multiple){state.index=i;toggle(item);highlight();}else choose(i);});
        row.addEventListener('mousemove',()=>{if(state&&state.index!==i){state.index=i;highlight();}});
        row.addEventListener('contextmenu',event=>{if(!win.FRBContextMenu||!win.FRBPopupUI?.copyText)return;event.preventDefault();event.stopPropagation();copyMenu?.close();const menu=new win.FRBContextMenu({owner:filter,onClose:()=>{if(copyMenu===menu)copyMenu=null;}});copyMenu=menu;menu.layer.style.zIndex='13000';menu.open({anchor:{x:event.clientX,y:event.clientY},items:[{id:'copy',label:'コピー',icon:'copy',run:()=>{filter.focus({preventScroll:true});win.FRBPopupUI.copyText(item.copyValue??item.value);}}]});menu.main?.querySelector('button')?.focus({preventScroll:true});});
        if(item.deletable&&state.onDeleteChoice){const wrap=create('div','frb-history-row');const remove=win.FRBKeyboarderExWeb.historyDeleteButton(doc,item.label+' を削除（登録・履歴）',async()=>{const current=state;if(!current||current.deleting)return;current.deleting=true;list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=true);try{const items=await current.onDeleteChoice(item);if(state!==current)return;current.allItems=items;const scroll=list.scrollTop;updateCandidateFilter();list.scrollTop=scroll;filter.focus({preventScroll:true});}catch(e){if(state===current){summary.hidden=false;summary.textContent='削除失敗: '+e.message;}}finally{current.deleting=false;if(state===current)list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=false);}});remove.disabled=!!state.deleting;wrap.append(row,remove);list.append(wrap);}else list.append(row);
      });
      attach();popup.hidden=false;input.setAttribute('aria-expanded','true');updateMulti();place(true);highlight();if(!frame)frame=win.requestAnimationFrame(track);
    }
    function updateCandidateFilter(){
      if(!state)return;const query=filter.value;let items=state.allItems;
      if(state.allowCustom&&query.trim()&&!items.some(x=>x.value===query.trim()))items=[...items,{label:query.trim()+' を使用',value:query.trim()}];
      const page=valueCandidatePage(items,query);state.items=page.items;state.total=page.total;state.omitted=page.omitted;state.index=0;draw();
    }
    function open(options={}){
      if(options.multiple!==undefined&&typeof options.multiple!=='boolean')throw new TypeError('multiple must be boolean');
      close();state={...options,allItems:[...(options.items??[])],multiple:options.multiple===true,selected:new Set((options.selectedValues??[]).map(String)),multipleActive:options.multiple===true&&options.multipleActive!==false,index:0};
      filter.value=options.filter??'';updateCandidateFilter();if(options.focusFilter)filter.focus({preventScroll:true});
    }
    function onKeydown(event){
      if(!state||event.isComposing||event.keyCode===229)return;
      const fromFilter=event.currentTarget===filter;
      if(!fromFilter&&input.tagName==='TEXTAREA'&&event.key==='Enter'&&event.shiftKey){close();return;}
      const consume=()=>{event.preventDefault();event.stopImmediatePropagation();};
      if(event.key==='Escape'){consume();cancel(fromFilter);return;}
      if(['ArrowDown','ArrowUp'].includes(event.key)&&state.items.length){consume();state.index=(state.index+(event.key==='ArrowDown'?1:-1)+state.items.length)%state.items.length;highlight();return;}
      if(state.multiple&&state.items.length&&event.key===' '&&!event.shiftKey&&!event.altKey&&!event.metaKey){consume();if(!event.repeat)toggle(state.items[state.index]);return;}
      if(['Tab','Enter','ArrowRight'].includes(event.key)&&(state.items.length||state.multipleActive)){consume();if(state.multipleActive)confirmMulti();else choose(state.index);return;}
      if(!fromFilter)state.onAnchorKey?.(event);
    }
    listen(filter,'input',updateCandidateFilter);listen(filter,'keydown',onKeydown);listen(input,'keydown',onKeydown,{capture:true});
    listen(input,'blur',event=>{if(copyMenu||popup.contains(event.relatedTarget)||popup.contains(doc.activeElement))return;close();});
    listen(input,'compositionstart',close);listen(win,'resize',()=>{if(state)place();});
    listen(doc,'scroll',e=>{if(state&&!popup.contains(e.target))place();},{capture:true});
    listen(doc,'pointerdown',event=>{if(state&&event.target!==input&&!popup.contains(event.target)&&!copyMenu?.layer.contains(event.target))cancel();});
    close();return Object.freeze({open,close,isOpen:()=>!!state,destroy(){close();life.abort();popup.remove();floating?.remove();input.removeAttribute('aria-controls');input.removeAttribute('aria-autocomplete');}});
  }
  // Convenience adapter for a declarative candidate provider. No search parser.
  function setupChoices(args){
    if(args.multiple!==undefined&&typeof args.multiple!=='boolean')throw new TypeError('multiple must be boolean');
    const combo=setup(args);
    function showChoices(initialFilter=''){
      const multiple=args.multiple===true;
      combo.open({items:args.getChoices().map(v=>typeof v==='string'?{label:v||'（自動）',value:v}:v),multiple,selectedValues:args.getSelectedValues?.()??[],multipleActive:multiple,filter:initialFilter,focusFilter:true,allowCustom:!!args.allowCustom,emptyText:args.allowCustom?'候補はありません（自由入力も可能）':'候補はありません',onDeleteChoice:args.onDeleteChoice,onChoose:item=>args.onChoose(item.value),onApply:values=>args.onChoose(values)});
    }
    return Object.freeze({...combo,showChoices});
  }
  g.FRBChoiceCombo=Object.freeze({setup,setupChoices,valueCandidatePage});
})(globalThis);
