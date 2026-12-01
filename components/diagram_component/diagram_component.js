/* FRB Diagram adapter: reuse Studio's installed Mermaid classic browser bundle. */
(function(g){'use strict';
let initializedTheme=null, serial=Promise.resolve(), sequence=0;
const MAX_TEXT=20000;
function fallback(root,raw,message){root.dataset.state='error';root.replaceChildren();const label=document.createElement('span');label.className='frb-diagram-status';label.textContent=message;const pre=document.createElement('pre');pre.className='frb-diagram-fallback';pre.textContent=raw;root.append(label,pre);notify(root);}
function notify(root){root.dispatchEvent(new CustomEvent('frb-diagram-resize',{bubbles:true}));}
function fenceBlocks(lines,fences){const out=new Map();for(const [i,f] of fences){if(i!==f.block.start||!f.block.closed||!/^ {0,3}(?:`{3,}|~{3,})[ \t]*mermaid[ \t]*$/i.test(lines[i]))continue;const b={start:i,end:f.block.end,kind:'diagram',fenced:true};for(let n=b.start;n<=b.end;n++)out.set(n,b);}return out;}
const sources=new WeakMap();
function render(raw,{legacy=false,theme=null}={}){raw=String(raw);const root=document.createElement('span');root.className='frb-layout-diagram';root.dataset.state='pending';sources.set(root,{raw,legacy});const status=document.createElement('span');status.className='frb-diagram-status';status.textContent='図を描画中…';root.append(status);
 // Keep configuration and external resources outside the document. Raw source is always preserved.
 if(raw.length>MAX_TEXT||/^\s*---(?:\r?\n|$)/.test(raw)||/%%\s*\{|\burl\s*\(|\b(?:img|image)\s*[:=]|(?:https?|file|javascript|data):|<\/?(?:script|iframe|img|object|embed|link)\b/i.test(raw)){fallback(root,raw,'図の設定・外部資源またはサイズ制限：原文表示');return root;}
 serial=serial.catch(()=>{}).then(async()=>{
  const m=g.mermaid;if(!m?.render){fallback(root,raw,'Mermaidが未読込です：原文表示');return;}
  try{const current=theme||root.closest('[data-theme]')?.dataset.theme||document.documentElement.dataset.theme||'light';root.dataset.diagramTheme=current;const palette=current==='dark'?'dark':'neutral';if(initializedTheme!==palette){m.initialize({startOnLoad:false,securityLevel:'strict',theme:palette,htmlLabels:false,flowchart:{htmlLabels:false},suppressErrorRendering:true,maxTextSize:MAX_TEXT,maxEdges:300});initializedTheme=palette;}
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
function refreshTheme(host,theme){for(const root of host.querySelectorAll('.frb-layout-diagram')){const s=sources.get(root);if(s&&root.dataset.diagramTheme!==theme){const next=render(s.raw,{legacy:s.legacy,theme});root.replaceWith(next);}}}
// Visual label editing is deliberately limited to unambiguous simple flowcharts.
// No SVG-to-Mermaid reconstruction; replace only the matched label's source span.
function simpleLabels(raw,legacy){
 const lines=raw.split('\n'),labels=new Map(),seen=new Set();let offset=0,header=false;
 const node=String.raw`[A-Za-z][\w-]*(?:\[[^\[\]<>"'\x60{}|&]+\])?`;
 const statement=new RegExp('^\\s*'+node+'(?:\\s*-->\\s*'+node+')*\\s*;?\\s*$','u');
 for(const line of lines){const trimmed=line.trim();
  if(!trimmed){offset+=line.length+1;continue;}
  if(!header&&/^(?:flowchart|graph)\s+(?:TD|TB|BT|LR|RL)\s*;?$/.test(trimmed)){header=true;offset+=line.length+1;continue;}
  if(!header&&!legacy)return new Map();header=true;
  if(!statement.test(line))return new Map();
  for(const m of line.matchAll(/([A-Za-z][\w-]*)\[([^\[\]<>"'`{}|&]+)\]/gu)){
   const id=m[1],value=m[2],start=offset+m.index+id.length+1;
   if(seen.has(id))labels.delete(id);else labels.set(id,{id,value,start,end:start+value.length});seen.add(id);
  }offset+=line.length+1;
 }return labels;
}
function visualLabels(root,raw,legacy){
 if(root?.dataset.state!=='ready')return [];
 const labels=simpleLabels(raw,legacy),result=[];
 const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
 for(const group of root.querySelectorAll('g.node')){
  // Mermaid versions differ: flowchart-A-0, id-prefixed flowchart-A-0,
  // direct data-id, and SVG/foreignObject label structures all occur.
  const texts=[...group.querySelectorAll('.nodeLabel,.label,text,tspan')].map(n=>norm(n.textContent));texts.push(norm(group.textContent));
  const candidates=[group.getAttribute('data-id'),group.getAttribute('data-node-id'),group.id,/flowchart-(.+?)-\d+$/.exec(group.id)?.[1]];
  const identified=candidates.map(id=>labels.get(id)).filter(Boolean);let label=identified.find(l=>texts.includes(norm(l.value)));if(identified.length&&!label)continue;
  // If the renderer changed its ID format, a unique visible label in the
  // source AND a unique matching SVG node is sufficient; never guess duplicates.
  if(!label){const matches=[...labels.values()].filter(l=>texts.includes(norm(l.value)));if(matches.length===1)label=matches[0];}
  if(!label)continue;result.push({group,label});
 }return result.filter(({label})=>result.filter(x=>x.label.id===label.id).length===1);
}
function validVisualLabel(value){return !!value.trim()&&!/[\r\n\[\]<>"'`{}|&\\]/.test(value);}
// Draft preview never changes the canonical Markdown. Ignore obsolete async renders,
// and retain the last usable diagram while a partially typed definition is invalid.
function bindDraft(host,input,{raw,legacy,theme,resize}){
 let timer=null,revision=0,closed=false;
 const status=document.createElement('span');status.className='frb-diagram-draft-status';status.hidden=true;host.append(status);
 const show=text=>{status.textContent=text;status.hidden=!text;resize?.();};
 const redraw=()=>{const token=++revision;clearTimeout(timer);show('');timer=setTimeout(()=>{
   if(closed||token!==revision||!input.isConnected)return;
   const candidate=render(input.value,{legacy,theme:theme()});
   const done=()=>{if(closed||token!==revision||!input.isConnected)return;
     if(candidate.dataset.state==='ready'){host.querySelector('.frb-layout-diagram')?.replaceWith(candidate);show('');}
     else show('編集中の図を描画できません（直前の図を保持）');
   };if(candidate.dataset.state==='pending')candidate.addEventListener('frb-diagram-resize',done,{once:true});else done();
 },240);};
 input.addEventListener('input',redraw);
 return (restore=true)=>{closed=true;revision++;clearTimeout(timer);input.removeEventListener('input',redraw);status.remove();if(!restore)return;
   // Cancel/unchanged commit restores the original graph, never an unsaved draft.
   const current=host.querySelector('.frb-layout-diagram');if(current&&sources.get(current)?.raw!==raw)current.replaceWith(render(raw,{legacy,theme:theme()}));
 };
}
g.FRBDiagramComponent={render,fenceBlocks,refreshTheme,bindDraft,visualLabels,validVisualLabel};})(window);
