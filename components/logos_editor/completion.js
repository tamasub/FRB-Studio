/* Logos owns partial-expression context; presentation and keyboard selection are shared. */
(function(g){'use strict';
const normalize=s=>{let quoted=false;return [...s].map(c=>{if(c==="'")quoted=!quoted;return quoted?c:({'（':'(','）':')','．':'.','，':',','、':',','：':':'})[c]||c;}).join('');};
function choices(source, caret, catalog, selectionEnd=caret){
  if(!catalog)return null;
  const text=normalize(source.slice(0,caret));
  const q=catalog.qiita, w=catalog.work, ctx=catalog.context||{};
  const byId=Object.fromEntries(q.definitions.map(d=>[d.id,d]));
  const row=(label,value=label,detail='')=>({label,value,detail});
  const qrows=ids=>ids.map(id=>byId[id]).filter(Boolean).map(d=>row(d.name,d.name+(d.columns?'(':d.next?.some(id=>byId[id])?'.':''),d.columns?'列指定':d.kind));
  const namedSets=Array.isArray(catalog.namedSets)?catalog.namedSets:null;
  const roots=()=>[...(namedSets?[row('超わがままセット','超わがままセット(','名前付き資産')]:[]),...qrows(q.roots),...Object.keys(w?.roots||{}).map(n=>row(n,Object.keys(w.members[w.roots[n]]||{}).length?n+'.':n,w.context_types?.[n]||'能力')), ...(ctx.folders||[]).map(n=>row(n,Object.keys(w.members.folder||{}).length?n+'.':n,'フォルダー'))];
  // Nested comment expressions must be capable of producing a string.
  function reaches(kind,target,seen=new Set()){if(kind===target)return true;if(seen.has(kind))return false;return Object.values(w?.members?.[kind]||{}).some(m=>reaches(m.result,target,new Set([...seen,kind])));}
  const members=kind=>Object.entries(w?.members?.[kind]||{}).map(([n,m])=>row(n+(m.args==='none'?'':'()'),n+(m.args==='none'?(m.result!==kind&&Object.keys(w.members[m.result]||{}).length?'.':''):'('),m.result));
  function parts(s,sep){let depth=0,start=0,out=[],quoted=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==="'"){quoted=!quoted;continue;}if(quoted)continue;if(c==='(')depth++;else if(c===')')depth--;else if(c===sep&&depth===0){out.push({s:s.slice(start,i),at:start});start=i+1;}if(depth<0)return null;}out.push({s:s.slice(start),at:start});return out;}
  function expression(s,offset,onlyWork=false,level=0){
    if(level>8)return null;
    const p=parts(s,'.');if(!p)return null;
    let kind=null, allowed=q.roots, mode='root';
    for(let i=0;i<p.length;i++){
      // Qualified IDs are vocabulary, not multiple CV stages. Keep their token
      // span intact for prefix completion and nested argument expressions.
      if(mode==='work'){
        const ids=Object.keys(w?.members?.[kind]||{});
        while(i+1<p.length&&ids.some(id=>id.startsWith(p[i].s.trim()+'.'))){
          const joined=p[i].s+'.'+p[i+1].s;
          const name=joined.split('(')[0].trim();
          if(!ids.some(id=>id.startsWith(name)||name===id))break;
          p[i]={s:joined,at:p[i].at};p.splice(i+1,1);
        }
      }
      const {s:raw,at}=p[i],trim=raw.trimStart(),start=offset+at+raw.length-trim.length,last=i===p.length-1;
      const candidates=mode==='root'?(onlyWork?roots().filter(r=>reaches(w?.roots?.[r.label]||((ctx.folders||[]).includes(r.label)?'folder':null),'string')):roots()):mode==='qiita'?qrows(allowed):members(kind);
      const open=trim.indexOf('('), name=(open<0?trim:trim.slice(0,open)).trim();
      if(last&&open<0)return {start,needle:trim,items:candidates};
      if(mode==='root'){
        if(open>=0)return null;
        const d=onlyWork?null:allowed.map(id=>byId[id]).find(d=>d?.name===name);
        if(d){mode='qiita';allowed=d.next;}
        else if(w?.roots?.[name]||(ctx.folders||[]).includes(name)){mode='work';kind=w.roots[name]||'folder';}
        else return null;
        continue;
      }
      const d=mode==='qiita'?allowed.map(id=>byId[id]).find(d=>d?.name===name):w?.members?.[kind]?.[name];
      if(!d)return null;
      if(open>=0){
        const inner=trim.slice(open+1), tokens=parts(inner,',');
        if(tokens&&last){ // No closing parenthesis of this call yet.
          const tail=tokens.at(-1),lead=tail.s.length-tail.s.trimStart().length;
          const a=start+open+1+tail.at+lead, needle=tail.s.trimStart();
          const used=tokens.slice(0,-1).map(x=>x.s.trim());
          if(mode==='qiita'&&d.columns)return {start:a,needle,items:d.columns.filter(c=>!used.includes(c.name)).map(c=>row(c.name))};
          // Generic catalog-backed positional arguments. Values are tokens, never executable code.
          if(d.args==='positional_choices'){
            const parameters=d.parameters||[], parameter=parameters[tokens.length-1];
            if(!parameter)return null;
            const optionsOf=p=>p.choice_set?ctx.choice_sets?.[p.choice_set]||[]:p.choices||[];
            if(used.some((value,i)=>!optionsOf(parameters[i]).some(option=>String(option.value??option)===value)))return null;
            const delimiter=tokens.length===parameters.length?')':',';
            return {start:a,needle,positional:true,delimiter,items:optionsOf(parameter).map(option=>{
              const value=String(option.value??option);
              return row(String(option.label??value),value+delimiter,String(option.detail??parameter.name??''));
            })};
          }
          if(d.args==='graph_fields')return {start:a,needle,items:(d.fields||[]).filter(n=>!used.includes(n)).map(n=>row(n))};
          if(d.args==='repositories')return {start:a,needle,items:[...(ctx.groups||[]),...(ctx.repositories||[])].filter(n=>!used.includes(n)).map(n=>row(n))};
          if(d.args==='expression')return expression(inner,start+open+1,true,level+1);
          if(d.args==='filters'){
            const colon=needle.indexOf(':');
            if(colon>=0){const key=needle.slice(0,colon).trim(),val=needle.slice(colon+1),pad=val.length-val.trimStart().length;return {start:a+colon+1+pad,needle:val.trimStart(),items:(d.parameters?.[key]?.examples||[]).map(n=>row(n,n,'入力例・自由入力可'))};}
            return {start:a,needle,items:Object.keys(d.parameters||{}).filter(n=>!used.some(x=>x.split(':')[0].trim()===n)).map(n=>row(n+':'))};
          }
          return null;
        }
        if(!trim.endsWith(')'))return null;
      }else if(d.columns||d.args&&d.args!=='none')return null;
      if(mode==='qiita')allowed=d.next;else kind=d.result;
    }
    return null;
  }
  // Name arguments are opaque references, not general Logos expressions.
  const namedPrefix=namedSets&&/^\s*超わがままセット\s*\(/u.exec(text);
  if(namedPrefix){
    const start=namedPrefix[0].length,needle=source.slice(start,caret),tail=source.slice(selectionEnd);
    if(/[)）]\s*$/.test(needle)&&!needle.startsWith('"'))return null;
    const end=selectionEnd+(tail.match(/^[^）)]*/u)?.[0].length||0),closed=/^[)）]/u.test(source.slice(end));
    return {start,end,needle:needle.replace(/^"/,''),items:namedSets.map(name=>row(name,(g.FRBLogosWagamama?.nameToken(name)??name)+(closed?'':')'),'名前付き資産'))};
  }
  const result=expression(text,0);if(!result)return null;
  // Replace the current token, not the remainder of the command. Preserve existing parentheses.
  const rest=source.slice(selectionEnd);
  if(result.positional){
    // Field paths can contain dots and [] — replace the entire current argument.
    const suffix=rest.match(/^[^,，、)）]*/u)?.[0]||'';
    result.end=selectionEnd+suffix.length;
    if(normalize(source.slice(result.end,result.end+1))===result.delimiter)
      result.items=result.items.map(item=>({...item,value:item.value.slice(0,-1)}));
    return result;
  }
  const suffix=rest.match(/^[^\.．(),（）,，、:：\s]*/u)?.[0]||'';
  result.end=selectionEnd+suffix.length;
  if(/^[（(]/.test(source.slice(result.end)))result.items=result.items.map(x=>({...x,value:x.value.replace(/\($/,'')}));
  if(/^[.．]/.test(source.slice(result.end)))result.items=result.items.map(x=>({...x,value:x.value.replace(/\.$/,'')}));
  if(/^[:：]/.test(source.slice(result.end)))result.items=result.items.map(x=>({...x,value:x.value.replace(/:$/,'')}));
  return result;
}
function mount(input,section,catalog,tools,{popupId,onChange=()=>{}}={}){
  if(!catalog)return;
  const life=new input.ownerDocument.defaultView.AbortController();
  const listen=(element,event,handler,options={})=>element.addEventListener(event,handler,{...options,signal:life.signal});
  let active=null, composing=false, historyMode=false;
  const popup=g.FRBChoiceCombo.setupChoices({input,section,popupId,getChoices:()=>active?.items||[],onDeleteChoice:async item=>{if(!historyMode)throw Error('履歴以外は削除できません');const current=active,items=await tools.deleteHistory(item.value);if(active===current)current.items=items;return items;},onCancel:()=>input.focus({preventScroll:true}),onChoose:value=>{
    if(!active)return;
    if(historyMode){historyMode=false;active=null;input.value=value;input.focus();input.setSelectionRange(value.length,value.length);onChange();return;}
    const {start,end,positional}=active;active=null;
    input.setRangeText(value,start,end,'end');input.focus({preventScroll:true});onChange();
    if(/[.(:]$/.test(value)||(positional&&value.endsWith(',')))show();
  }});
  function show(){tools?.close();historyMode=false;if(input.disabled||composing)return;const next=choices(input.value,input.selectionStart,catalog,input.selectionEnd);if(!next?.items.length){popup.close();return;}active=next;popup.showChoices(next.needle);}
  listen(input,'keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.ctrlKey&&!e.altKey&&!e.metaKey&&e.code==='Space'){e.preventDefault();e.stopImmediatePropagation();show();}},{capture:true});
  listen(input,'contextmenu',e=>{if(input.disabled)return;e.preventDefault();show();});
  listen(input,'compositionstart',()=>{composing=true;popup.close();});listen(input,'compositionend',()=>{composing=false;});
  listen(input,'input',e=>{if(!composing&&!e.isComposing&&e.inputType==='insertText'&&/^[.．(（:：,，、]$/.test(e.data||''))show();});
  return {close:()=>{active=null;historyMode=false;popup.close();},destroy(){life.abort();active=null;historyMode=false;popup.destroy();},showHistory(items){historyMode=true;active={items};popup.showChoices();}};
}
g.FRBLogosCompletion={choices,mount};
})(window);
