(function(g){'use strict';
// A host owns one command surface; each document binds/unbinds independently.
class DocumentCommands {
 constructor(registry){
  this.explorer=new g.FRBDataExplorer.DataExplorer(registry);
  this.slash=new g.FRBSlashMenu([{id:'table',label:'表を挿入'},{id:'box',label:'Boxを挿入'},{id:'row',label:'横並びを挿入'},{id:'column',label:'縦並びを挿入'},{id:'mermaid',label:'Mermaidを挿入'},{id:'codeblock',label:'コードブロックを挿入'},{id:'data',label:'データソースを探索 ›'},{id:'/',label:'文字 / を入力'}]);this.slash.bind();
  this.slash.menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();this.slash.close();this.active?.focus();}});
 }
 bind(editor){
  const cm=editor.cm,input=cm.getInputField();
  const insert=(anchor,original,text,block=false)=>{if(editor.cm!==cm||editor.getValue()!==original||cm.getOption('readOnly'))return false;cm.replaceRange((block&&anchor.ch>0?'\n\n':'')+text+(block?'\n\n':''),anchor,anchor,'+input');cm.focus();return true;};
  const listener=e=>{if(e.key!=='/'||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||cm.getOption('readOnly'))return;const anchor=cm.getCursor(),line=cm.getLine(anchor.line);if(cm.somethingSelected()||anchor.ch>0&&!/\s/.test(line[anchor.ch-1]))return;const original=editor.getValue(),properties=g.FRBDocumentProperties.parse(original);if(properties&&anchor.line<=properties.end||g.FRBMarkdownCore.fenceInfo(cm.getValue().split('\n')).has(anchor.line))return;e.preventDefault();e.stopImmediatePropagation();this.active=editor;
   this.slash.open(cm.cursorCoords(anchor,'window'),id=>{if(id==='data'){try{this.explorer.open(g.FRBDocumentProperties.source(original),result=>{const cell=v=>result.sourceType==='json'&&v===null?'null':g.FRBDataExplorer.toCell(v);if(result.kind==='literal'){if(result.structured){const runs=result.text.match(/`+/g)||[];const fence='`'.repeat(Math.max(3,...runs.map(x=>x.length+1)));insert(anchor,original,fence+'json\n'+result.text+'\n'+fence,true);}else insert(anchor,original,result.text);return;}if(result.kind==='value'){insert(anchor,original,cell(result.rows[0][result.fields[0].field]));return;}const rows=[result.fields.map(f=>f.caption),...result.rows.map(r=>result.fields.map(f=>cell(r[f.field])))];const model={version:1,rows,align:result.fields.map(f=>f.type==='number'?'right':'left')};insert(anchor,original,'```frb-table\n'+JSON.stringify(model,null,2)+'\n```',true);},()=>editor.focus());}catch(err){alert(err.message);editor.focus();}return;}
    const templates={table:'|  |  |\n| --- | --- |\n|  |  |',box:g.FRBLayoutCore.templates.box,row:g.FRBLayoutCore.templates.row,column:g.FRBLayoutCore.templates.column,mermaid:'```mermaid\nflowchart TD\nA[開始] --> B[完了]\n```',codeblock:'```text\n\n```','/':'/'};insert(anchor,original,templates[id],id!=='/');});};
  input.addEventListener('keydown',listener,true);
  return ()=>{input.removeEventListener('keydown',listener,true);if(this.active===editor){this.slash.close();this.explorer.close(false);this.active=null;}};
 }
}
g.FRBDocumentCommands=DocumentCommands;
})(window);
