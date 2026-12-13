// studio_work_0268: field/value completion + candidate filtering + context-menu trigger.
// 2026-11-17: Non-combo fields can suggest distinct values from the loaded main-grid Data.
// Candidate rows are limited to 50 *after filtering*, not the data itself.
// '/' is an editor command, never part of the query. The Parser remains independent.
var StudioSmartSearchEditor = (function () {
  'use strict';
  const OPERATORS = ['===', '==', '!=', '=!', '>=', '=>', '<=', '=<', '=', '>', '<'];
  const VALUE_CANDIDATE_LIMIT = 50;

  function isSearchTrigger(event, input) {
    // '/' is reserved as a command anywhere in the Smart Search input, even
    // immediately after a value (or with text selected). It is never inserted.
    // Let IME composition, modifier shortcuts and disabled/read-only inputs alone.
    return Boolean(event && input && event.key === '/' && !event.isComposing && event.keyCode !== 229 &&
      !event.ctrlKey && !event.metaKey && !event.altKey && !input.disabled && !input.readOnly);
  }

  function fieldChoices(fields) {
    const list = (Array.isArray(fields) ? fields : []).filter(f => f && f.field);
    const counts = new Map();
    for (const f of list) {
      const name = String(f.caption ?? f.label ?? f.field).trim().toLowerCase();
      counts.set(name,(counts.get(name) ?? 0) + 1);
    }
    const seen = new Set();
    return list.filter(f => {
      const id=String(f.field);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).map(f => {
      const label = String(f.caption ?? f.label ?? f.field);
      const ambiguous = counts.get(label.trim().toLowerCase()) > 1;
      return {field:f, label, id:String(f.field), insertName:ambiguous?String(f.field):label};
    });
  }

  function quoteAtom(text) {
    const value = String(text ?? '');
    if (!/[\s()"'!=<>]/u.test(value) && !/^(and|or)$/i.test(value)) return value;
    const quote = value.includes('"') && !value.includes("'") ? "'" : '"';
    return quote + value.replaceAll('\\','\\\\').replaceAll(quote, '\\'+quote) + quote;
  }

  // A selected Combo/Boolean value prepares the next condition.
  // Reuse existing trailing whitespace, or append one ASCII space when absent.
  function valueInsertion(rawValue, followingText) {
    const reuseSeparator=/^\s/u.test(String(followingText ?? ''));
    return {text:quoteAtom(rawValue)+(reuseSeparator?'':' '), reuseSeparator};
  }

  function loadedFieldValue(row, fieldName) {
    // Same dotted-path / literal-key contract as SmartSearch's matching engine.
    const path = String(fieldName ?? '').replace(/^\$\.?/, '');
    if (row && Object.prototype.hasOwnProperty.call(row, path)) return row[path];
    return path.split('.').reduce((value, key) => value == null ? undefined : value[key], row);
  }

  function dataValueChoices(field, rows) {
    // A data-driven suggestion is only an editing aid; it never changes the
    // meaning of free-text/number/date searches or the stored row values.
    const result = [];
    const seen = new Set();
    if (!field?.field || !Array.isArray(rows)) return result;
    for (const row of rows) {
      const raw = loadedFieldValue(row, field.field);
      for (const value of (Array.isArray(raw) ? raw : [raw])) {
        if (value == null || value === '' || !['string','number','boolean'].includes(typeof value)) continue;
        const label = String(value);
        // Deduplicate by actual string value. Never collapse distinct values
        // merely because their labels resemble one another.
        if (seen.has(label)) continue;
        seen.add(label);
        result.push({label, value:label, insertValue:label});
      }
    }
    return result;
  }

  function valueChoices(field, rows=[]) {
    const family = typeof StudioSmartSearch !== 'undefined' ? StudioSmartSearch.familyFor(field) : String(field?.type ?? '');
    if (family === 'boolean') return [
      {label:'はい（true）',value:'true'}, {label:'いいえ（false）',value:'false'}
    ];
    if (family === 'select' || Array.isArray(field?.options)) {
      const result = [];
      const ids = new Set();
      for (const option of Array.isArray(field?.options) ? field.options : []) {
        const value = typeof optionValue === 'function' ? optionValue(option,field) :
          (option && typeof option==='object' ? option[field.valueField ?? 'cd'] ?? option.cd ?? option.value ?? option.id ?? option.key : option);
        const label = typeof optionLabel === 'function' ? optionLabel(option,field) :
          (option && typeof option==='object' ? option[field.labelField ?? 'name'] ?? option.name ?? option.label ?? option.caption ?? option.text ?? value : option);
        if (value == null || label == null || ids.has(String(value))) continue;
        ids.add(String(value));
        result.push({label:String(label), value:String(value), insertValue:String(label)});
      }
      if (result.length) return result;
    }
    return dataValueChoices(field,rows);
  }

  // The strict operator compares actual scalar values, not display labels.
  function strictValueChoices(field, rows=[]) {
    const seen=new Set(), result=[];
    for(const row of rows){
      const raw=Object.hasOwn(row,field.field)?row[field.field]??null:null;
      if(raw!==null&&!['string','number','boolean'].includes(typeof raw)||typeof raw==='number'&&!Number.isFinite(raw))continue;
      const literal=JSON.stringify(raw);
      if(seen.has(literal))continue;seen.add(literal);
      result.push({label:literal,value:literal,insertValue:literal});
    }
    return result;
  }

  // Filter against *all* distinct values first, then show the first 50.
  // Thus a value hidden in the initial 50 can still be found in the filter box.
  function valueCandidatePage(items, query='', limit=VALUE_CANDIDATE_LIMIT) {
    const needle=String(query??'').trim().toLocaleLowerCase();
    const matches=needle ? (Array.isArray(items)?items:[]).filter(x=>
      [x.label,x.id,x.value].some(v=>String(v??'').toLocaleLowerCase().includes(needle))) : [...(Array.isArray(items)?items:[])];
    const capped=Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : VALUE_CANDIDATE_LIMIT);
    return {items:matches.slice(0,capped), total:matches.length, omitted:Math.max(0,matches.length-capped), limit:capped};
  }

  // Detect a candidate value immediately before caret; no SQL parsing or changes to existing expressions.
  function valueContext(prefix, fields, rows=[]) {
    const match = /(?:^|[\s(])("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s()=!<>]+)(===|==|!=|=!|>=|=>|<=|=<|=|>|<)([^\s()]*)$/u.exec(prefix);
    if (!match) return null;
    const name = match[1];
    const unquoted = ((name[0] === '"' && name.at(-1) === '"') || (name[0] === "'" && name.at(-1) === "'"))
      ? name.slice(1,-1).replace(/\\([\\"'])/g,'$1') : name;
    const exactId = fields.find(f => String(f.field).toLowerCase()===unquoted.toLowerCase());
    const byCaption = fields.filter(f => [f.caption,f.label].some(label=>label!=null&&String(label).toLowerCase()===unquoted.toLowerCase()));
    const field = exactId ?? (byCaption.length===1 ? byCaption[0] : null);
    const strict=match[2]==='===';
    if (!field || !(strict?strictValueChoices(field,rows):valueChoices(field, rows)).length) return null;
    return {field, valueStart:prefix.length - match[3].length, typed:match[3], ...(strict?{strict:true}:{})};
  }

  function setup(args={}) {
    const input = args.input, section = args.section;
    if (!input || !section) return null;
    const document=input.ownerDocument, window=document.defaultView;
    const lifecycle=new window.AbortController();
    const getFields = typeof args.getFields === 'function' ? args.getFields : () => [];
    const getRows = typeof args.getRows === 'function' ? args.getRows : () => [];
    const popup = document.createElement('div');
    popup.id = args.popupId || 'studioSmartSearchSuggestions';
    popup.className = 'studio-smart-search-suggestions';
    popup.setAttribute('role','listbox');
    popup.setAttribute('aria-label','Smart Search 補完候補');
    popup.hidden = true;
    const choiceMode=typeof args.getChoices==='function';
    const floating=choiceMode?document.createElement('div'):null;
    if(floating){floating.className='frb-search-section frb-property-choice-layer';document.body.append(floating);floating.append(popup);}else section.appendChild(popup);
    input.setAttribute('aria-controls',popup.id);
    input.setAttribute('aria-autocomplete','list');
    let state=null;
    let internalChange=false;
    let outsidePointer=false;
    let copyMenu=null;
    const hint=document.createElement('div');
    hint.className='studio-smart-search-hint';
    const filter=document.createElement('input');
    filter.type='text';
    filter.className='studio-smart-search-candidate-filter';
    filter.autocomplete='off';
    filter.setAttribute('aria-label','補完候補を絞り込む');
    filter.placeholder='候補を検索…';
    const summary=document.createElement('div');
    summary.className='studio-smart-search-candidate-summary';
    summary.setAttribute('role','status');
    summary.hidden=true;
    const list=document.createElement('div');
    list.className='studio-smart-search-option-list';
    popup.append(hint,filter,summary,list);
    function filterItems(items, query) {
      const needle=String(query??'').trim().toLocaleLowerCase();
      return needle ? items.filter(x=>[x.label,x.id,x.value].some(v=>String(v??'').toLocaleLowerCase().includes(needle))) : [...items];
    }
    function updateCandidateFilter() {
      if (!state) return;
      state.filter=filter.value;
      const matching=filterItems(state.allItems,state.filter);
      if(choiceMode&&args.allowCustom&&state.filter.trim()&&!state.allItems.some(x=>x.value===state.filter.trim()))matching.push({label:state.filter.trim()+' を使用',value:state.filter.trim()});
      const page=valueCandidatePage(matching);
      state.items=page.items;
      state.total=page.total;
      state.omitted=page.omitted;
      state.index=0;
      draw();
    }
    // FRB Launch navigation contract: Tab / Enter / Right confirm the active suggestion.
    function isConfirmKey(key) {
      return key==='Tab' || key==='Enter' || key==='ArrowRight';
    }
    filter.addEventListener('input',updateCandidateFilter);
    filter.addEventListener('keydown',event=>{
      if (!state || event.isComposing || event.keyCode===229) return;
      if (event.key==='Escape') {event.preventDefault();event.stopPropagation();close();if(choiceMode)args.onCancel?.();else input.focus();return;}
      if ((event.key==='ArrowDown'||event.key==='ArrowUp') && state.items.length) {
        event.preventDefault(); event.stopPropagation();
        state.index=(state.index+(event.key==='ArrowDown'?1:-1)+state.items.length)%state.items.length;
        highlight(); return;
      }
      if (isConfirmKey(event.key) && state.items.length) {
        event.preventDefault();event.stopPropagation();choose(state.index);
      }
    });

    function close() {
      copyMenu?.close();copyMenu=null;
      state=null;
      outsidePointer=false;
      popup.hidden=true;
      section.classList.remove('studio-smart-search-popup-open');
      list.replaceChildren();
      filter.value='';
      summary.hidden=true;
      summary.textContent='';
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
    }
    function place() {
      const i=input.getBoundingClientRect(), s=section.getBoundingClientRect();
      if(choiceMode){const width=Math.min(Math.max(i.width,300),args.maxWidth??520,window.innerWidth-16);popup.style.position='fixed';popup.style.width=width+'px';popup.style.left=Math.max(8,Math.min(i.left,window.innerWidth-width-8))+'px';popup.style.top=Math.max(8,Math.min(i.bottom+4,window.innerHeight-popup.offsetHeight-8))+'px';return;}
      const width=Math.min(Math.max(i.width,300),520);
      popup.style.width=`${width}px`;
      popup.style.left=`${Math.max(4,Math.min(i.left-s.left, s.width-width-4))}px`;
      popup.style.top=`${i.bottom-s.top+4}px`;
    }
    function draw() {
      if (!state) return;
      list.replaceChildren();
      hint.textContent=choiceMode?'候補  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる':state.mode==='field' ? '検索項目を選択  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる' :
        `${state.field.caption ?? state.field.field} の値  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる`;
      summary.hidden=state.mode!=='value' || !state.omitted;
      summary.textContent=summary.hidden ? '' :
        `候補は${state.items.length}件まで表示（該当${state.total}件、残り${state.omitted}件は省略）。候補検索で省略分も探せます。`;
      if (!state.items.length) {
        const empty=document.createElement('div');empty.className='studio-smart-search-empty';
        empty.textContent=choiceMode&&!args.allowCustom?'候補はありません':'候補はありません（自由入力も可能）'; list.appendChild(empty);
      }
      state.items.forEach((item,i)=>{
        const button=document.createElement('div');
        button.className='studio-smart-search-option' + (i===state.index?' is-active':'');
        button.id=`${popup.id}-option-${i}`;
        button.setAttribute('role','option');
        button.setAttribute('aria-selected',i===state.index?'true':'false');
        const title=document.createElement('span');title.textContent=item.label;title.title=item.label;
        const detail=document.createElement('small');detail.textContent=item.detail??(state.mode==='field'?item.id:(item.value===item.label?'':item.value));detail.title=detail.textContent;
        button.append(title,detail);
        button.addEventListener('mousedown',e=>e.preventDefault());
        button.addEventListener('click',()=>choose(i));
        // Use the existing floating context menu, without selecting the candidate.
        button.addEventListener('contextmenu',event=>{
          if(!window.FRBContextMenu||!window.FRBPopupUI?.copyText)return;
          event.preventDefault();event.stopPropagation();copyMenu?.close();
          const menu=new window.FRBContextMenu({owner:filter,onClose:()=>{if(copyMenu===menu)copyMenu=null;}});copyMenu=menu;
          menu.layer.style.zIndex='13000';
          menu.open({anchor:{x:event.clientX,y:event.clientY},items:[{id:'copy',label:'コピー',icon:'copy',run:()=>{filter.focus({preventScroll:true});window.FRBPopupUI.copyText(state?.mode==='field'?item.id:item.value);}}]});
          menu.main?.querySelector('button')?.focus({preventScroll:true});
        });
        button.addEventListener('mousemove',()=>{if (state && state.index!==i){state.index=i;highlight();}});
        if(choiceMode&&item.deletable&&args.onDeleteChoice){
          const row=document.createElement('div');row.className='frb-history-row';
          const remove=window.FRBKeyboarderExWeb.historyDeleteButton(document,item.label+' を削除（登録・履歴）',async()=>{
            const current=state;if(!current||current.deleting)return;current.deleting=true;
            list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=true);
            try{const items=await args.onDeleteChoice(item);if(state!==current)return;current.allItems=items;const scroll=list.scrollTop;updateCandidateFilter();list.scrollTop=scroll;filter.focus({preventScroll:true});}
            catch(e){if(state===current){summary.hidden=false;summary.textContent='削除失敗: '+e.message;}}
            finally{current.deleting=false;if(state===current)list.querySelectorAll('.frb-history-delete').forEach(b=>b.disabled=false);}
          });remove.disabled=!!state.deleting;row.append(button,remove);list.append(row);
        }else list.appendChild(button);
      });
      popup.hidden=false;
      // The search card and grid card each create a stacking context (backdrop-filter).
      // Elevate the card while suggestions are open; a large z-index on the child alone is insufficient.
      section.classList.add('studio-smart-search-popup-open');
      input.setAttribute('aria-expanded','true');
      highlight(); place();
    }
    function highlight() {
      list.querySelectorAll('[role="option"]').forEach((el,i)=>{
        el.classList.toggle('is-active',i===state.index);
        el.setAttribute('aria-selected',i===state.index?'true':'false');
      });
      const el=list.querySelectorAll('[role="option"]')[state.index];
      if (el) { input.setAttribute('aria-activedescendant',el.id); el.scrollIntoView?.({block:'nearest'}); }
      else input.removeAttribute('aria-activedescendant');
    }
    function replace(start,end,text) {
      input.value=input.value.slice(0,start)+text+input.value.slice(end);
      input.setSelectionRange(start+text.length,start+text.length);
      input.focus();
      internalChange=true;
      try { input.dispatchEvent(new Event('input',{bubbles:true})); } finally { internalChange=false; }
    }
    function showFieldList() {
      if (input.disabled) return;
      if (input.disabled || input.readOnly) return;
      close();
      const allItems=fieldChoices(getFields());
      state={mode:'field', allItems,items:allItems,index:0,caret:input.selectionStart,selectionEnd:input.selectionEnd,filter:'',omitted:0,total:allItems.length};
      draw();
      // Slash/right-click are explicit completion commands: focus its dedicated filter.
      filter.focus();
    }
    function showValueList(ctx) {
      const all=ctx.strict?strictValueChoices(ctx.field,getRows()):valueChoices(ctx.field,getRows());
      const needle=ctx.typed.toLocaleLowerCase();
      const matches=all.filter(x=>x.label.toLocaleLowerCase().includes(needle) || x.value.toLocaleLowerCase().includes(needle));
      if (!matches.length) {close();return;}
      const page=valueCandidatePage(matches);
      state={mode:'value',field:ctx.field, allItems:matches,items:page.items,total:page.total,
        omitted:page.omitted,index:0,valueStart:ctx.valueStart,typed:ctx.typed,strict:ctx.strict,filter:''};
      filter.value='';
      draw();
    }
    function choose(i) {
      if (!state || !state.items[i]) return;
      const chosen=state.items[i];
      if(choiceMode){close();args.onChoose(chosen.value);return;}
      if (state.mode==='field') {
        const start=state.caret, end=state.selectionEnd;
        const needsSpace=start>0 && !/[\s(]/u.test(input.value[start-1]);
        const insertion=(needsSpace?' ':'')+quoteAtom(chosen.insertName)+'=';
        close(); replace(start,end,insertion);
        const field=chosen.field;
        if (valueChoices(field,getRows()).length) {
          showValueList({field,valueStart:input.selectionStart,typed:''});
          filter.focus();
        }
      } else {
        const end=input.selectionStart, start=state.valueStart;
        const following=input.value.slice(end);
        const insertion=state.strict?{text:chosen.insertValue+(/^\s/u.test(following)?'':' '),reuseSeparator:/^\s/u.test(following)}:valueInsertion(chosen.insertValue ?? chosen.value,following);
        close(); replace(start,end,insertion.text);
        // Place the caret after an existing separator for the next '/' completion.
        if (insertion.reuseSeparator) {
          const next=input.selectionStart+1;
          input.setSelectionRange(next,next);
        }
      }
    }
    function onKeydown(event) {
      if (event.isComposing || event.keyCode===229) return;
      // The shared multiline search reserves Shift+Enter for a literal newline.
      if(input.tagName==='TEXTAREA'&&event.key==='Enter'&&event.shiftKey){close();return;}
      if (!choiceMode && isSearchTrigger(event,input)) {
        event.preventDefault(); event.stopImmediatePropagation(); args.onOpen?.(); showFieldList(); return;
      }
      if (!state) return;
      if (event.key==='Escape') {
        event.preventDefault(); event.stopImmediatePropagation(); close(); return;
      }
      if ((event.key==='ArrowDown' || event.key==='ArrowUp') && state.items.length) {
        event.preventDefault(); event.stopImmediatePropagation();
        state.index=(state.index+(event.key==='ArrowDown'?1:-1)+state.items.length)%state.items.length;
        highlight(); return;
      }
      if (isConfirmKey(event.key) && state.items.length) {
        event.preventDefault(); event.stopImmediatePropagation(); choose(state.index); return;
      }
      // Normal user input is never swallowed by the completer.
      if (state.mode==='field' && (event.key==='Backspace' || event.key==='Delete')) close();
    }
    input.addEventListener('keydown',onKeydown,true); // capture before the existing Enter→Search handler
    input.addEventListener('input',()=>{
      if (internalChange||choiceMode) return;
      if (state?.mode==='field') {close();return;}
      const ctx=valueContext(input.value.slice(0,input.selectionStart),getFields(),getRows());
      if (ctx) showValueList(ctx);
      else close();
    });
    input.addEventListener('blur',event=>{
      if (outsidePointer || copyMenu || popup.contains(event.relatedTarget) || popup.contains(document.activeElement)) return;
      close();
    });
    // Right-click is the same explicit completion command as '/'. No slash is inserted.
    input.addEventListener('contextmenu',event=>{
      if (choiceMode||input.disabled || input.readOnly) return;
      event.preventDefault();
      args.onOpen?.();
      showFieldList();
    });
    input.addEventListener('compositionstart',close);
    window.addEventListener('resize',()=>{if(state)place();},{signal:lifecycle.signal});
    if(choiceMode)document.addEventListener('scroll',e=>{if(state&&!popup.contains(e.target)){if(!input.isConnected){close();args.onCancel?.();}else place();}},{capture:true,signal:lifecycle.signal});
    document.addEventListener('pointerdown',event=>{
      if(state && event.target!==input && !popup.contains(event.target) && !copyMenu?.layer.contains(event.target)){if(args.flowCompletion)outsidePointer=true;else {close();if(choiceMode)args.onCancel?.();}}
    },{signal:lifecycle.signal});
    if(args.flowCompletion){
      // In-flow completion must not move the clicked control between pointerdown and click.
      document.addEventListener('click',()=>{if(outsidePointer)close();},{capture:true,signal:lifecycle.signal});
      document.addEventListener('pointercancel',()=>{if(outsidePointer)close();},{signal:lifecycle.signal});
    }
    function showChoices(initialFilter=''){
      if(!choiceMode)return;const allItems=args.getChoices().map(v=>typeof v==='string'?{label:v||'（自動）',value:v}:v);const page=valueCandidatePage(allItems);
      state={mode:'choice',field:{caption:'候補'},allItems,items:page.items,total:page.total,omitted:page.omitted,index:0,filter:''};filter.value=initialFilter;updateCandidateFilter();filter.focus({preventScroll:true});
    }
    close();
    return Object.freeze({close,showFieldList,showChoices,isOpen:()=>Boolean(state),destroy(){close();lifecycle.abort();popup.remove();floating?.remove();}});
  }
  return Object.freeze({setup,isSearchTrigger,fieldChoices,valueChoices,dataValueChoices,strictValueChoices,valueCandidatePage,valueContext,quoteAtom,valueInsertion});
})();
