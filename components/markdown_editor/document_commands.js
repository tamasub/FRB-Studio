(function(g){'use strict';
// A host owns one command surface; each document binds/unbinds independently.
class DocumentCommands {
 static selectedDescriptor(text){const value=String(text||'').trim();if(!value||/[\r\n\0]/.test(value)||!(/^[a-z]:[\\/]/i.test(value)||/^\\\\[^\\]+\\[^\\]+\\/.test(value)||value.startsWith('/')))return null;const type=/\.json$/i.test(value)?'json':/\.(db|sqlite|sqlite3)$/i.test(value)?'sqlite':null;return type?{type,path:value}:null;}
 constructor(registry,{api}={}){
  this.api=api;
  this.explorer=new g.FRBWagamamaListSet.ListSet(registry);

 }
 bind(editor){
  const cm=editor.cm,input=cm.getInputField();
  editor._pickDatasource=(anchor,onSelected)=>{
   editor._propertyPopup?.destroy();
   const controller=new AbortController(),kex=g.FRBKeyboarderExWeb,adapter=this.explorer.registry.get('json');let opened=true;
   const handle={get isOpen(){return opened;},destroy(){opened=false;controller.abort();}};editor._propertyPopup=handle;
   kex.select({anchor,provider:kex.jsonProvider(adapter),mode:'file_and_folder',initial:{type:'Files_Exp_Root'},filter:'*.json',selectFolders:false,signal:controller.signal,label:'JSONデータソースを選択'}).then(result=>{
    if(opened&&editor._propertyPopup===handle&&result&&anchor.isConnected)onSelected(result.path);
   }).catch(e=>{if(opened)g.alert(e.message);}).finally(()=>{opened=false;if(editor._propertyPopup===handle)editor._propertyPopup=null;});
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
