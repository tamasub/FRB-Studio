/* Read-only HTML presentation on the existing AirGrid. No executable article content. */
(function(g){'use strict';
const nodes=new WeakMap(),wrappers=new WeakMap();
const make=(doc,tag,cls,text)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
function safeDocument(raw,dark){
 if(!g.DOMPurify?.isSupported)throw Error('HTML安全化部品を読み込めません');
 const clean=g.DOMPurify.sanitize(raw,{
  ALLOWED_TAGS:['p','div','span','h1','h2','h3','h4','h5','h6','br','hr','b','strong','em','i','s','del','u','ul','ol','li','blockquote','pre','code','table','thead','tbody','tfoot','tr','td','th','caption','figure','figcaption','img','a','ruby','rt','rp','sup','sub','dl','dt','dd','details','summary'],
  ALLOWED_ATTR:['src','alt','title','width','height','colspan','rowspan','start','open'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false,
  FORBID_TAGS:['script','style','iframe','object','embed','form','svg','math','template'],
  // Links are text in the preview, and images must use HTTPS (also enforced by CSP).
  ALLOWED_URI_REGEXP:/^https:\/\//i
 });
 const theme=dark?'color-scheme:dark;background:#20242c;color:#e4e8ee;':'color-scheme:light;background:#fff;color:#24292f;';
 return '<!doctype html><html lang="ja"><head><meta charset="UTF-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>html{'+theme+'}body{margin:16px;font:15px/1.8 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #888;padding:4px 8px}blockquote{border-left:3px solid #888;margin-left:0;padding-left:12px}hr{border:0;border-top:1px solid #888}a{color:inherit;text-decoration:underline}h1,h2,h3{line-height:1.35}</style></head><body>'+clean+'</body></html>';
}
// Preserve the existing Markdown/record presentation in nested AirGrid use.
function presentation(base){
 if(base&&wrappers.has(base))return wrappers.get(base);
 const p={...base,size(node){return nodes.has(node)?{width:700,height:580}:base?.size?.(node);},show(air,f,node,path){
  if(!nodes.has(node))return base?.show?.(air,f,node,path)??false;
  const raw=nodes.get(node),d=f.doc,tools=make(d,'div','frb-airgrid-tools'),label=make(d,'div','frb-airgrid-path',path),copy=make(d,'button','','HTML原文をコピー');copy.type='button';copy.onclick=()=>(f.output?.onInsert||air.onInsert)({kind:'literal',text:raw},d);tools.append(label,copy);f.content.append(tools);
  const iframe=make(d,'iframe','frb-airgrid-html-preview');iframe.setAttribute('title','HTMLプレビュー');iframe.setAttribute('sandbox','');iframe.referrerPolicy='no-referrer';
  try{iframe.srcdoc=safeDocument(raw,g.document.documentElement.dataset.theme==='dark');f.content.append(iframe);}
  catch(e){f.content.append(make(d,'div','frb-data-message error',e.message));}
  f.content.append(make(d,'small','frb-airgrid-markdown-status','HTML・読み取り専用（リンク無効）'));return true;
 }};
 if(base)wrappers.set(base,p);wrappers.set(p,p);return p;
}
g.FRBDataExplorer?.rowActionHandlers.set('html.preview',{
 enabled:({row,action})=>g.FRBDataExplorer.rowPreviewData(row,action).enabled,
 run:({grid,row,action,anchor})=>{const {raw,label}=g.FRBDataExplorer.rowPreviewData(row,action),root={};nodes.set(root,raw);grid.openRowPreview({presentation:presentation(grid.rowActionContext.presentation||g.FRBMarkdownOutline.presentation(grid.rowActionContext)),root,label,anchor,type:'html'});}
});
})(typeof window!=='undefined'?window:globalThis);
