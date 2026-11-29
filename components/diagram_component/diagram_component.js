/* FRB Diagram adapter: reuse Studio's installed Mermaid classic browser bundle. */
(function(g){'use strict';
let initialized=false, serial=Promise.resolve(), sequence=0;
const MAX_TEXT=20000;
function fallback(root,raw,message){root.dataset.state='error';root.replaceChildren();const label=document.createElement('span');label.className='frb-diagram-status';label.textContent=message;const pre=document.createElement('pre');pre.className='frb-diagram-fallback';pre.textContent=raw;root.append(label,pre);notify(root);}
function notify(root){root.dispatchEvent(new CustomEvent('frb-diagram-resize',{bubbles:true}));}
function fenceBlocks(lines,fences){const out=new Map();for(const [i,f] of fences){if(i!==f.block.start||!f.block.closed||!/^ {0,3}(?:`{3,}|~{3,})[ \t]*mermaid[ \t]*$/i.test(lines[i]))continue;const b={start:i,end:f.block.end,kind:'diagram',fenced:true};for(let n=b.start;n<=b.end;n++)out.set(n,b);}return out;}
function render(raw,{legacy=false}={}){raw=String(raw);const root=document.createElement('span');root.className='frb-layout-diagram';root.dataset.state='pending';const status=document.createElement('span');status.className='frb-diagram-status';status.textContent='図を描画中…';root.append(status);
 // Keep configuration and external resources outside the document. Raw source is always preserved.
 if(raw.length>MAX_TEXT||/^\s*---(?:\r?\n|$)/.test(raw)||/%%\s*\{|\burl\s*\(|\b(?:img|image)\s*[:=]|(?:https?|file|javascript|data):|<\/?(?:script|iframe|img|object|embed|link)\b/i.test(raw)){fallback(root,raw,'図の設定・外部資源またはサイズ制限：原文表示');return root;}
 serial=serial.catch(()=>{}).then(async()=>{
  const m=g.mermaid;if(!m?.render){fallback(root,raw,'Mermaidが未読込です：原文表示');return;}
  try{if(!initialized){m.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral',htmlLabels:false,flowchart:{htmlLabels:false},suppressErrorRendering:true,maxTextSize:MAX_TEXT,maxEdges:300});initialized=true;}
   const id='frb-mermaid-'+(++sequence);
   // v0.9 permitted headerless simple graphs in <diagram>; add a header only for rendering.
   const simple=/^[A-Za-z][\w-]*(?:\[[^\[\]\n]+\])?(?:\s*-->\s*[A-Za-z][\w-]*(?:\[[^\[\]\n]+\])?)?$/u;
   const lines=raw.trim().split(/\r?\n/).filter(x=>x.trim());const source=legacy&&lines.length&&lines.every(x=>simple.test(x.trim()))?'flowchart TD\n'+raw:raw;
   const result=await m.render(id,source);
   // Mermaid strict output only; do not bind callback/link handlers or admit remote resources.
   const doc=new DOMParser().parseFromString(result.svg,'image/svg+xml');const svg=doc.documentElement;if(svg.localName!=='svg'||doc.querySelector('parsererror'))throw new Error('Invalid SVG');
   for(const n of svg.querySelectorAll('script,iframe,object,embed,link,image'))n.remove();
   for(const n of [svg,...svg.querySelectorAll('*')])for(const a of [...n.attributes]){const name=a.localName.toLowerCase();if(name.startsWith('on')||(name==='href'&&!a.value.startsWith('#')))n.removeAttributeNode(a);}
   root.replaceChildren(document.importNode(svg,true));root.dataset.state='ready';notify(root);
  }catch(e){fallback(root,raw,'Mermaid構文エラー：原文表示');}
 });return root;}
g.FRBDiagramComponent={render,fenceBlocks};})(window);
