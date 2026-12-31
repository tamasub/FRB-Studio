/* Source structure only. No application, editor, or persistence dependency.
 *
 * Box is the only container (2026-12-31). Row/Column are abolished as
 * tags/concepts: they survive only as insertion definitions (the
 * initial state), expressed with Box + size + break-after. A document
 * that still contains <row>/<column> no longer parses them as layout;
 * the lines stay visible as ordinary source (past JSON is ignored by
 * policy, and the failure is loud, never silent).
 *
 * A Box is a width-changeable document object like a control. Its
 * layout state rides on the opening line with the existing vocabulary
 * only -- size=(XS|S|M|L|FULL), break-after and border-off, the same
 * token family as frb-markdown-flow. No new attribute names, no
 * settings UI: the
 * Component Layout Manager (drag / Enter / Delete at the bar) is the
 * only writer of size/break; border-off is written by the frame's own
 * settings gear through the same withLayout(). Border is a property
 * of that one frame (2026-12-31: an editor-wide preference turned
 * every Box off together, which read as broken). No token means the
 * default (FULL width, no break, border on), which is the
 * pre-2026-12-31 appearance. Any other attribute makes the line not
 * a box at all. Fieldset carries border-off alone (no size/break). */
(function(g){'use strict';
const kinds=['box','diagram','fieldset'];const MAX_DEPTH=12;
const templates={
 fieldset:'<fieldset>\n<legend>動作制約</legend>\n\n- 既存データを変更しない。\n- 未定義項目を補完しない。\n\n</fieldset>',
 box:'<box>\n## 見出し\n\nここに文章を書く。\n</box>',
 /* Row = 上下 as an initial state: first box breaks, second below. */
 row:'<box break-after>\n**上段**\n</box>\n\n<box>\n**下段**\n</box>',
 /* Column = 左右 as an initial state: two sized boxes, no break,
  * so the second sits to the right and wraps only when narrow. */
 column:'<box size=L>\n**左側**\n</box>\n\n<box size=L>\n**右側**\n</box>',
 diagram:'<diagram>\nflowchart TD\nA[共通データ] --> B[人間向け]\nA --> C[AI向け]\n</diagram>'};
const SIZE=/^(?:XS|S|M|L|FULL)$/;
/* Parse the layout tokens of a box opening line. Returns
 * {size, breakAfter} or null when the line is not a box opening. */
function parseBoxLine(line){
 const m=/^\s*<box((?:[ \t]+(?:size=(?:XS|S|M|L|FULL)|break-after|border-off))*)\s*>\s*$/.exec(line||'');
 if(!m)return null;
 const tokens=m[1].trim()?m[1].trim().split(/\s+/):[];
 const sizes=tokens.filter(t=>t.startsWith('size='));
 if(sizes.length>1||tokens.filter(t=>t==='break-after').length>1
  ||tokens.filter(t=>t==='border-off').length>1)return null;
 return{size:sizes[0]?.slice(5),breakAfter:tokens.includes('break-after'),
  borderOff:tokens.includes('border-off')};
}
function layoutLine(size,breakAfter,borderOff){
 const tokens=['<box'];
 if(size&&SIZE.test(size))tokens.push('size='+size);
 if(breakAfter)tokens.push('break-after');
 if(borderOff)tokens.push('border-off');
 return tokens.join(' ')+'>';
}
/* Parse a frame opening line (box or fieldset). Returns
 * {kind,size,breakAfter,borderOff} or null. */
function parseFrameLine(line){
 const box=parseBoxLine(line);
 if(box)return{kind:'box',...box};
 const m=/^\s*<fieldset([ \t]+border-off)?\s*>\s*$/.exec(line||'');
 if(m)return{kind:'fieldset',size:undefined,breakAfter:false,borderOff:!!m[1]};
 return null;
}
/* Rewrite a box source's opening line from a layout-manager patch
 * ({size, break_after}; null clears). Content lines are untouched. */
function withLayout(source,patch={}){
 const lines=String(source).split('\n');
 const current=parseFrameLine(lines[0]);
 if(!current)return source;
 let{size,breakAfter,borderOff}=current;
 if('size' in patch)size=patch.size&&SIZE.test(patch.size)?patch.size:undefined;
 if('break_after' in patch)breakAfter=patch.break_after===true;
 if('border_off' in patch)borderOff=patch.border_off===true;
 lines[0]=current.kind==='fieldset'
  ?'<fieldset'+(borderOff?' border-off':'')+'>'
  :layoutLine(size,breakAfter,borderOff);
 return lines.join('\n');
}
function info(lines,fences=new Map()){
 const result=new Map(),stack=[];let invalid=false;
 for(let i=0;i<lines.length;i++){if(fences.has(i))continue;
  const box=parseBoxLine(lines[i]);
  const m=box?null:/^\s*<(\/)?(box|diagram|fieldset(?:[ \t]+border-off)?)>\s*$/.exec(lines[i]);
  if(!box&&!m)continue;
  const closing=!!m?.[1],kind=box?'box':m[2].startsWith('fieldset')?'fieldset':m[2];
  if(!closing){
   if(!stack.length)invalid=false;
   if(stack.length>=MAX_DEPTH||stack.at(-1)?.kind==='diagram')invalid=true;
   const block={kind,start:i,children:[]};
   if(box){block.size=box.size;block.breakAfter=box.breakAfter;block.borderOff=box.borderOff;}
   if(kind==='fieldset')block.borderOff=/border-off/.test(lines[i]);
   if(kind==='fieldset'){const legend=/^(\s*<legend>)([^<>]*)(<\/legend>\s*)$/.exec(lines[i+1]||'');if(!legend||fences.has(i+1))invalid=true;else{block.legend={line:i+1,prefix:legend[1],value:legend[2],suffix:legend[3]};}}
   stack.push(block);
  }
  else if(stack.length){
   if(stack.at(-1).kind!==kind){stack.length=0;invalid=false;continue;}
   const block=stack.pop();block.end=i;
   if(stack.length)stack.at(-1).children.push(block);
   else if(!invalid){for(let n=block.start;n<=block.end;n++)result.set(n,block);}
  }
 }
 return result;
}
/* renderBox(block,node) is the host port for binding the layout
 * operation (width/break) to each rendered box node; layout_core
 * itself knows no storage and no size pixels. */
function render(block,lines,renderText,renderLegend,renderDiagram,ancestors=[],renderBox=null){
 if(block.kind==='diagram'){const raw=lines.slice(block.start+1,block.end).join('\n');return renderDiagram?renderDiagram(block,raw):g.FRBDiagramComponent.render(raw,{legacy:!block.fenced});}
 const children=[];let start=block.legend?block.legend.line+1:block.start+1;
 const text=end=>{const raw=lines.slice(start,end).join('\n'),value=raw.replace(/^\n+|\n+$/g,'');if(value.trim()||(!block.children.length&&end===block.end))children.push(renderText(value,{start,end,raw,kind:block.kind,ancestors:[...ancestors,block.kind]}));};
 for(const child of block.children){text(child.start);children.push(render(child,lines,renderText,renderLegend,renderDiagram,[...ancestors,block.kind],renderBox));start=child.end+1;}
 text(block.end);
 if(block.kind==='fieldset'){const field=document.createElement('fieldset');field.className='frb-layout-fieldset';field.dataset.frameBorder=block.borderOff?'off':'on';const legend=document.createElement('legend');if(renderLegend)legend.append(renderLegend(block.legend));else legend.textContent=block.legend.value;field.append(legend,...children);return field;}
 const node=g.FRBBoxComponent.render(children);
 node.dataset.frameBorder=block.borderOff?'off':'on';
 if(renderBox)renderBox(block,node);
 return node;
}
function standard(lines,blocks){const out=[];function visit(b){if(b.kind==='diagram'){out.push('```mermaid',...lines.slice(b.start+1,b.end),'```');return;}if(b.kind==='fieldset')out.push(lines[b.start],lines[b.legend.line]);let start=b.legend?b.legend.line+1:b.start+1;for(const child of b.children){out.push(...lines.slice(start,child.start));visit(child);if(child.kind!=='fieldset')out.push('');start=child.end+1;}out.push(...lines.slice(start,b.end));if(b.kind==='fieldset')out.push(lines[b.end]);}for(let i=0;i<lines.length;i++){const b=blocks.get(i);if(b&&i===b.start){visit(b);i=b.end;}else out.push(lines[i]);}return out.join('\n');}
g.FRBLayoutCore={info,render,standard,templates,kinds,parseBoxLine,parseFrameLine,layoutLine,withLayout};})(typeof window!=="undefined"?window:globalThis);
