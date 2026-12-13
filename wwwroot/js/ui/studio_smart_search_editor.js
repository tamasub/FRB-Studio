// studio_work_0268: field/value completion + candidate filtering + context-menu trigger.
// 2026-11-17: Non-combo fields can suggest distinct values from the loaded main-grid Data.
// Candidate rows are limited to 50 *after filtering*, not the data itself.
// '/' is an editor command, never part of the query. The Parser remains independent.
var StudioSmartSearchEditor = (function () {
  'use strict';
  const OPERATORS = ['===', '==', '!=', '=!', '>=', '=>', '<=', '=<', '=', '>', '<'];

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
    if (value && !/[\s(),"'!=<>]/u.test(value) && !/^(and|or)$/i.test(value)) return value;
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

  function valueCandidatePage(...args) {return FRBChoiceCombo.valueCandidatePage(...args);}
  // Detect a candidate value immediately before caret; no SQL parsing or changes to existing expressions.
  function valueContext(prefix, fields, rows=[]) {
    const ctx=typeof StudioSmartSearch!=='undefined' ? StudioSmartSearch.completionContext(prefix) : null;
    if(!ctx)return null;
    const name=ctx.name;
    const unquoted=((name[0]==='"'||name[0]==="'")&&name.at(-1)===name[0])?name.slice(1,-1).replace(/\\([\\"'])/g,'$1'):name;
    const exactId=fields.find(f=>String(f.field).toLowerCase()===unquoted.toLowerCase());
    const byCaption=fields.filter(f=>[f.caption,f.label].some(label=>label!=null&&String(label).toLowerCase()===unquoted.toLowerCase()));
    const field=exactId??(byCaption.length===1?byCaption[0]:null);
    const strict=ctx.op==='===';
    if(!field)return null;
    if(!ctx.multi&&!(strict?strictValueChoices(field,rows):valueChoices(field,rows)).length)return null;
    const atoms=ctx.atoms;
    return {field,valueStart:ctx.valueStart,valueEnd:ctx.end,conditionStart:ctx.start,typed:strict?atoms.at(-1).raw:atoms.at(-1).value,
      values:atoms.filter(a=>a.raw).map(a=>a.value),multi:ctx.multi,strict};
  }

  function setup(args={}) {
    const {input,section}=args;if(!input||!section)return null;
    const win=input.ownerDocument.defaultView,life=new win.AbortController();
    if(typeof args.getChoices==='function')return FRBChoiceCombo.setupChoices(args);
    const getFields=args.getFields??(()=>[]),getRows=args.getRows??(()=>[]);
    const combo=FRBChoiceCombo.setup({input,section,popupId:args.popupId??'studioSmartSearchSuggestions'});
    let mode=null,internalChange=false;
    function close(){mode=null;combo.close();}
    function replace(start,end,text){input.value=input.value.slice(0,start)+text+input.value.slice(end);input.setSelectionRange(start+text.length,start+text.length);input.focus();internalChange=true;try{input.dispatchEvent(new win.Event('input',{bubbles:true}));}finally{internalChange=false;}}
    function showValueList(ctx,explicit=false,focusFilter=false){
      const all=ctx.strict?strictValueChoices(ctx.field,getRows()):valueChoices(ctx.field,getRows());
      const needle=ctx.typed.toLocaleLowerCase(),matches=all.filter(x=>x.label.toLocaleLowerCase().includes(needle)||x.value.toLocaleLowerCase().includes(needle));
      const multi=!!ctx.multi,values=ctx.values??[];
      const selected=multi?values.filter(v=>values.length>1||explicit||all.some(x=>String(x.insertValue??x.value)===v)):[];
      if(multi&&(explicit||values.length>1))for(const v of selected){if(!all.some(x=>String(x.insertValue??x.value)===v))all.push({label:v,value:v,detail:'保存済みの値（候補外）'});}
      if(!all.length||(!matches.length&&!explicit&&!multi)){close();return;}
      const start=ctx.valueStart,end=ctx.valueEnd??input.selectionStart,conditionStart=ctx.conditionStart??start;
      mode='value';combo.open({items:(multi?all:matches).map(x=>({...x,selectionValue:String(x.insertValue??x.value)})),multiple:multi,selectedValues:selected,multipleActive:multi&&values.length>1,filter:explicit||values.length>1?'':ctx.typed,focusFilter,showSummary:true,emptyText:'候補はありません（自由入力も可能）',hint:`${ctx.field.caption??ctx.field.field} の値  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる`,
        onApply(values){const following=input.value.slice(end);const text=values.length?values.map(quoteAtom).join(',')+(following&&!/^[\s)]/u.test(following)?' ':''):'';close();replace(values.length?start:conditionStart,end,text);},
        onChoose(chosen){const following=input.value.slice(end);const insertion=ctx.strict?{text:chosen.insertValue+(/^\s/u.test(following)?'':' '),reuseSeparator:/^\s/u.test(following)}:valueInsertion(chosen.insertValue??chosen.value,following);close();replace(start,end,insertion.text);if(insertion.reuseSeparator){const next=input.selectionStart+1;input.setSelectionRange(next,next);}}
      });
    }
    function showFieldList(){
      if(input.disabled||input.readOnly)return;close();const caret=input.selectionStart,selectionEnd=input.selectionEnd;mode='field';
      combo.open({items:fieldChoices(getFields()).map(x=>({...x,value:x.id,detail:x.id,copyValue:x.id})),focusFilter:true,hint:'検索項目を選択  ·  ↑↓ 移動 / Tab・Enter・→ 確定 / Esc 閉じる',emptyText:'候補はありません（自由入力も可能）',onAnchorKey(e){if(e.key==='Backspace'||e.key==='Delete')close();},onChoose(chosen){const start=caret,end=selectionEnd;const needsSpace=start>0&&!/[\s(]/u.test(input.value[start-1]);const insertion=(needsSpace?' ':'')+quoteAtom(chosen.insertName)+'=';close();replace(start,end,insertion);const field=chosen.field;if(valueChoices(field,getRows()).length)showValueList({field,valueStart:input.selectionStart,valueEnd:input.selectionStart,conditionStart:start+(needsSpace?1:0),typed:'',multi:true,values:[]},false,true);}});
    }
    function openCompletion(){const ctx=valueContext(input.value.slice(0,input.selectionStart),getFields(),getRows());if(ctx?.multi&&(!input.value[input.selectionStart]||/[\s)]/u.test(input.value[input.selectionStart])))showValueList(ctx,true,true);else showFieldList();}
    const listen=(event,fn,opts={})=>input.addEventListener(event,fn,{...opts,signal:life.signal});
    {
      listen('keydown',event=>{if(isSearchTrigger(event,input)){event.preventDefault();event.stopImmediatePropagation();args.onOpen?.();openCompletion();}},{capture:true});
      listen('input',()=>{if(internalChange)return;if(mode==='field'&&combo.isOpen()){close();return;}const ctx=valueContext(input.value.slice(0,input.selectionStart),getFields(),getRows());if(ctx)showValueList(ctx);else close();});
      listen('contextmenu',event=>{if(input.disabled||input.readOnly)return;event.preventDefault();args.onOpen?.();openCompletion();});
    }
    return Object.freeze({close,showFieldList,isOpen:combo.isOpen,destroy(){life.abort();combo.destroy();}});
  }
  return Object.freeze({setup,isSearchTrigger,fieldChoices,valueChoices,dataValueChoices,strictValueChoices,valueCandidatePage,valueContext,quoteAtom,valueInsertion});
})();
