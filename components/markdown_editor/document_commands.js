(function(g){'use strict';
// A host owns one command surface; each document binds/unbinds independently.
class DocumentCommands {
 static selectedDescriptor(text){const value=String(text||'').trim();if(!value||/[\r\n\0]/.test(value)||!(/^[a-z]:[\\/]/i.test(value)||/^\\\\[^\\]+\\[^\\]+\\/.test(value)||value.startsWith('/')))return null;const type=/\.json$/i.test(value)?'json':/\.(db|sqlite|sqlite3)$/i.test(value)?'sqlite':null;return type?{type,path:value}:null;}
 constructor(registry,{api}={}){
  this.api=api;
  this.explorer=new g.FRBDataExplorer.DataExplorer(registry);

 }
 bind(editor){
  const cm=editor.cm,input=cm.getInputField();
  editor._pickDatasource=(anchor,onSelected)=>{
   editor._propertyPopup?.destroy();const popup=g.FRBKeyboarderExWeb.createPopup(anchor,{width:340});editor._propertyPopup=popup;
   const adapter=this.explorer.registry.get('json'),d=anchor.ownerDocument,stack=[];let generation=0;
   const make=(tag,cls,text)=>{const n=d.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
   const hint=make('div','frb-kex-hint','JSONデータソースを選択');const search=make('input','frb-kex-search');search.placeholder='この階層を検索…';search.setAttribute('aria-label','ファイル候補を検索');const list=make('div','frb-kex-list');popup.panel.append(hint,search,list);
   let entries=[];const back=()=>{if(stack.length){stack.pop();load();}else popup.close();};
   const draw=()=>{list.replaceChildren();if(stack.length){const b=make('button','','‹ 戻る');b.type='button';b.dataset.kexItem='1';b.onclick=back;list.append(b);}const q=search.value.toLocaleLowerCase();for(const item of entries.filter(x=>x.label.toLocaleLowerCase().includes(q)).slice(0,500)){const b=make('button','');b.append(make('span','frb-kex-label',item.label));if(item.kind==='directory')b.append(make('span','frb-kex-arrow','›'));b.type='button';b.dataset.kexItem='1';b.onclick=async()=>{if(item.kind==='directory'){stack.push(item);load();return;}const gen=++generation;try{const path=await adapter.selectedPath(item.id);if(gen!==generation||!popup.isOpen||!anchor.isConnected)return;popup.close(false);onSelected(path);}catch(e){if(popup.isOpen)hint.textContent=e.message;}};list.append(b);}if(!list.children.length)list.append(make('small','','候補なし'));popup.position();};
   async function load(){const gen=++generation;search.value='';hint.textContent=stack.map(x=>x.label).join(' › ')||'JSONデータソースを選択';list.textContent='読み込み中…';try{const result=await adapter.browse(stack.at(-1)?.id);if(gen!==generation||!popup.isOpen)return;entries=result;draw();search.focus({preventScroll:true});}catch(e){if(gen===generation&&popup.isOpen)list.textContent=e.message;}}
   search.oninput=draw;search.onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();const b=list.querySelector('[data-kex-item]');if(e.key==='Enter')b?.click();else b?.focus({preventScroll:true});}};g.FRBKeyboarderExWeb.bindList(list,{next:b=>b.click(),back});if(popup.show())load();
  };
  const insert=(anchor,original,text,block=false)=>{if(editor.cm!==cm||editor.getValue()!==original||cm.getOption('readOnly'))return false;cm.replaceRange((block&&anchor.ch>0?'\n\n':'')+text+(block?'\n\n':''),anchor,anchor,'+input');cm.focus();return true;};
  const accept=(anchor,original,result,direct=false)=>(result=>{const cell=v=>result.sourceType==='json'&&v===null?'null':g.FRBDataExplorer.toCell(v);if(result.kind==='template'){const line=cm.getLine(anchor.line);insert(anchor,original,(anchor.ch>0?'\n':'')+result.text+(line.slice(anchor.ch)?'\n':''));return;}if(result.kind==='literal'){if(result.structured){const runs=result.text.match(/`+/g)||[];const fence='`'.repeat(Math.max(3,...runs.map(x=>x.length+1)));insert(anchor,original,fence+'json\n'+result.text+'\n'+fence,true);}else insert(anchor,original,(direct?"\n":"")+result.text);return;}if(result.kind==='value'){insert(anchor,original,(direct?"\n":"")+cell(result.rows[0][result.fields[0].field]));return;}const rows=[result.fields.map(f=>f.caption),...result.rows.map(r=>result.fields.map(f=>cell(r[f.field])))];const model={version:1,rows,align:result.fields.map(f=>f.type==='number'?'right':'left')};insert(anchor,original,'```frb-table\n'+JSON.stringify(model,null,2)+'\n```',true);})(result);
  editor._openSelectedDatasource=(descriptor,selection,original,origin)=>{if(editor.getValue()!==original)return;this.active=editor;this.explorer.open({...descriptor,direct:true},result=>{if(cm.getOption('readOnly'))return;accept({line:selection.to.line,ch:cm.getLine(selection.to.line).length},original,result,true);},()=>editor.focus(),origin,{api:this.api,template:editor.options.template});};
  if(g.FRBMarkdownOutline)editor._openMarkdownOutline=(original,origin)=>{
   if(editor.cm!==cm||editor.getValue()!==original)return;
   this.active=editor;
   this.explorer.openMarkdown({raw:original,label:editor.options.label||'Markdown',origin,api:this.api,template:editor.options.template,hostProperties:editor._templateProperties(),onClose:()=>editor.focus(),onError:message=>g.alert(message)});
  };
  editor._openDatasource=(anchor,original,origin)=>{if(editor.getValue()!==original)return;this.active=editor;try{this.explorer.open(g.FRBDocumentProperties.source(original),result=>accept(anchor,original,result),()=>editor.focus(),origin,{api:this.api,template:editor.options.template});}catch(err){alert(err.message);editor.focus();}};
  if(this.explorer.registry.adapters.has('treasure'))editor._openTreasureBox=(anchor,original)=>{if(editor.getValue()!==original)return;this.active=editor;this.explorer.rowActionContext={api:this.api,template:editor.options.template};this.explorer.openTreasure(result=>accept(anchor,original,result),()=>editor.focus());};
  const listener=e=>{if(e.key!=='/'||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||cm.getOption('readOnly'))return;const anchor=cm.getCursor(),line=cm.getLine(anchor.line);if(cm.somethingSelected()||anchor.ch>0&&!/\s/.test(line[anchor.ch-1]))return;const original=editor.getValue(),properties=g.FRBDocumentProperties.parse(original);if(properties&&anchor.line<=properties.end||g.FRBMarkdownCore.fenceInfo(cm.getValue().split('\n')).has(anchor.line))return;e.preventDefault();e.stopImmediatePropagation();this.active=editor;const rect=cm.cursorCoords(anchor,'window');editor._openCommandMenu({selection:{from:anchor,to:anchor,text:''},original,anchor:{x:rect.left,y:rect.bottom+5},slash:true});};
  input.addEventListener('keydown',listener,true);editor._dirtyPaint=true;editor._paint();
  return ()=>{editor._propertyPopup?.destroy();editor._pickDatasource=null;editor._openSelectedDatasource=null;editor._openMarkdownOutline=null;editor._openDatasource=null;editor._openTreasureBox=null;input.removeEventListener('keydown',listener,true);if(this.active===editor){editor._contextPopup?.close();this.explorer.close(false);this.active=null;}};
 }
}
g.FRBDocumentCommands=DocumentCommands;
})(window);
