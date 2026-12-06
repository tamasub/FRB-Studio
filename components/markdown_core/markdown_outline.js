/* Markdown structure adapter: original character offsets, independent of file hosts. */
(function(g){'use strict';
function parse(raw){
 const text=String(raw),bom=text.startsWith('\uFEFF')?1:0,source=text.slice(bom),lines=source.split(/\r\n|\r|\n/),eols=source.match(/\r\n|\r|\n/g)||[];
 const offsets=[bom];for(let i=0;i<lines.length;i++)offsets.push(offsets[i]+lines[i].length+(eols[i]?.length||0));
 const properties=g.FRBDocumentProperties.parse(source),bodyStart=properties?properties.end+1:0;
 const root={kind:'document',label:'文書',start:0,end:text.length,children:[]};
 const body={kind:'body',label:'本文',start:offsets[bodyStart],end:text.length,children:[]};
 const fences=g.FRBMarkdownCore.fenceInfo(lines.slice(bodyStart)),stack=[body];
 // ATX headings only; skip fenced code and HTML comments/raw pre/script/style blocks.
 let htmlEnd=null;
 for(let i=bodyStart;i<lines.length;i++){
  const line=lines[i];if(fences.has(i-bodyStart))continue;
  if(htmlEnd){if(htmlEnd.test(line))htmlEnd=null;continue;}
  if(/^ {0,3}<!--/.test(line)){if(!/-->/.test(line))htmlEnd=/-->/;continue;}
  const html=/^ {0,3}<(pre|script|style|textarea)(?:\s|>|$)/i.exec(line);
  if(html){const end=new RegExp('</'+html[1]+'>','i');if(!end.test(line))htmlEnd=end;continue;}
  const m=/^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*$)/.exec(line);if(!m)continue;
  const level=m[1].length,label=(m[2]||'').replace(/(?:^|[ \t]+)#+[ \t]*$/,'').trim()||'(無題)';
  while(stack.length>1&&stack.at(-1).level>=level)stack.pop().end=offsets[i];
  const child={kind:'section',label,level,start:offsets[i],end:text.length,children:[]};stack.at(-1).children.push(child);stack.push(child);
 }
 const rawOf=n=>text.slice(n.start,n.end);
 if(properties)for(const [i,p] of properties.properties.entries()){
  // Unsupported YAML stays an exact source fragment, not a guessed value.
  const end=properties.properties[i+1]?.line??properties.end;
  root.children.push({kind:'property',label:p.key,value:p.editable?p.value:text.slice(offsets[p.line],offsets[end]),raw:!p.editable});
 }
 root.children.push(body);return {root,rawOf,properties:properties?.properties||[]};
}
const make=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
// Reuse the exact editor in each popup's own DOM realm; the opener's CodeMirror
// must not own a native popup's events, selection or document lifecycle.
async function renderer(f){
 const win=f.doc.defaultView;if(win===g)return g.FRBMarkdownEditor;
 for(const script of g.document.querySelectorAll('script[src]')){
  const url=new URL(script.src,g.location.href);if(url.origin!==g.location.origin||!/^\/(components\/|wwwroot\/js\/)/.test(url.pathname))continue;
  if(f.cancelled)return null;
  try{await new Promise((resolve,reject)=>{const s=f.doc.createElement('script');s.src=url.href;s.onload=resolve;s.onerror=reject;f.doc.head.append(s);});}catch(e){if(!url.pathname.endsWith('/mermaid.min.js'))throw e;}
 }
 return win.FRBMarkdownEditor;
}
function presentation({api,template,hostProperties={}}){
 const known=new WeakMap(),embedded=new Map();
 const register=(n,model)=>{known.set(n,model);for(const c of n.children||[])register(c,model);};
 const parseNode=raw=>{const model=parse(raw);register(model.root,model);return model.root;};
 const registerMarkdown=(path,raw)=>{if(typeof raw==='string'&&embedded.get(path)?.raw!==raw)embedded.set(path,{raw,node:null});};
 // Relational data has no ViewDef. Use explicit format metadata or a general
 // column convention, never an article-specific table/column list. Ordinary
 // TEXT (including Markdown-looking content without a format hint) stays text.
 const registerRecord=(row,path,fields)=>{for(const f of fields){const key=f.field,raw=row[key];if(typeof raw!=='string')continue;const explicit=f.content_format??row[key+'_format'];const isMarkdown=explicit!=null?['markdown','md','text/markdown'].includes(String(explicit).trim().toLowerCase()):/(?:^|_)markdown$/i.test(key);if(isMarkdown)registerMarkdown(path+'['+JSON.stringify(key)+']',raw);}};
 return {loadingLabel:'Markdownを読み込み中…',parse:parseNode,registerMarkdown,registerRecord,adapt(value,path){const entry=embedded.get(path);if(!entry||entry.raw!==value)return value;return entry.node??=parseNode(value);},size(n){if(!n||!known.has(n))return null;return n.kind==='document'?{width:380,height:Math.min(440,Math.max(280,120+n.children.length*24))}:{width:700,height:580};},
 show(air,f,n,path){if(!n||!known.has(n))return false;const model=known.get(n),d=f.doc,tools=make(d,'div','frb-airgrid-tools'),label=make(d,'div','frb-airgrid-path',path);label.title=path;const copy=make(d,'button','',(f.output?.copyMode??air.copyMode)?'この階層の原文をコピー':'この階層の原文を挿入');copy.type='button';copy.onclick=()=>(f.output?.onInsert||air.onInsert)({kind:'literal',text:model.rawOf(n)},d);tools.append(label,copy);f.content.append(tools);
  if(n.children.length){const items=n.children.map(c=>({label:c.label,info:c.kind==='property'?(Array.isArray(c.value)?`${c.value.length}件`:String(c.value??'null')):c.kind==='section'?'#'.repeat(c.level):'Markdown',value:c,searchText:c.kind==='property'?String(c.value):model.rawOf(c)}));
   air.choices(f,items,(item,b)=>{const child=item.value,v=child.kind==='property'?child.value:child;air.frame(f,b,'FRB ちょい掘り！ — '+child.label,air.nodeSize(v),next=>air.showNode(next,v,path+' / '+child.label));});
  }
  if(n.kind!=='document'){
   f.content.classList.add('frb-airgrid-markdown-content');const host=make(d,'div','frb-airgrid-markdown-preview');f.content.append(host);const status=make(d,'small','frb-airgrid-markdown-status','読み取り専用');f.content.append(status);
   const text=model.rawOf(n);let editor,observer;f.dispose=()=>{observer?.disconnect();editor?.destroy();};
   renderer(f).then(Editor=>{if(f.cancelled)return;if(!Editor)throw Error('Markdown描画部品が読み込めません');const props={...hostProperties,...Object.fromEntries(model.properties.filter(p=>p.editable).map(p=>[p.key,p.value]))};editor=new Editor({value:text,readOnly:true,label:'Markdownプレビュー',theme:g.document.documentElement.dataset.theme||'light',depth:0,template:{config:template?.config||{variables:{},image_roots:{}},request:template?.request||api,getHostProperties:()=>props}});editor.mount(host);editor.resize();const Resize=f.doc.defaultView.ResizeObserver;if(Resize){observer=new Resize(()=>{if(!f.cancelled)editor.resize();});observer.observe(host);}}).catch(e=>{if(!f.cancelled){host.replaceChildren(make(d,'pre','frb-json-preview',text));status.textContent='描画エラー：'+(e.message||String(e));}});
  }
  return true;
 }};
}
g.FRBMarkdownOutline={parse,presentation};
// Browser-local registered capability, not a shell/Forger document action.
// Resolve only own record fields, including fields hidden by the grid view.
g.FRBDataExplorer?.rowActionHandlers.set('markdown.preview',{
 enabled:({row,action})=>g.FRBDataExplorer.rowPreviewData(row,action).enabled,
 run:({grid,row,action,anchor})=>{const p=grid.rowActionContext.presentation?.parse?grid.rowActionContext.presentation:presentation(grid.rowActionContext),{raw,label}=g.FRBDataExplorer.rowPreviewData(row,action),root=p.parse(raw);grid.openRowPreview({presentation:p,root:root.children.find(n=>n.kind==='body')||root,label,anchor});}
});
})(typeof window!=='undefined'?window:globalThis);
