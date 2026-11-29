/* Source structure only. No application, editor, or persistence dependency. */
(function(g){'use strict';
const kinds=['box','row','column','diagram'];const MAX_DEPTH=12;
const templates={box:'<box>\n## 見出し\n\nここに文章を書く。\n</box>',row:'<row>\n<box>\n**左側**\n</box>\n<box>\n**右側**\n</box>\n</row>',column:'<column>\n<box>\n**上段**\n</box>\n<box>\n**下段**\n</box>\n</column>',diagram:'<diagram>\nflowchart TD\nA[共通データ] --> B[人間向け]\nA --> C[AI向け]\n</diagram>'};
function info(lines,fences=new Map()){
 const result=new Map(),stack=[];let invalid=false;
 for(let i=0;i<lines.length;i++){if(fences.has(i))continue;const m=/^\s*<(\/)?(box|row|column|diagram)>\s*$/.exec(lines[i]);if(!m)continue;const closing=!!m[1],kind=m[2];
  if(!closing){if(!stack.length)invalid=false;if(stack.length>=MAX_DEPTH||stack.at(-1)?.kind==='diagram')invalid=true;stack.push({kind,start:i,children:[]});}
  else if(stack.length){if(stack.at(-1).kind!==kind){stack.length=0;invalid=false;continue;}const block=stack.pop();block.end=i;if(stack.length)stack.at(-1).children.push(block);else if(!invalid){for(let n=block.start;n<=block.end;n++)result.set(n,block);}}
 }
 return result;
}
function render(block,lines,renderText){if(block.kind==='diagram')return g.FRBDiagramComponent.render(lines.slice(block.start+1,block.end).join('\n'),{legacy:!block.fenced});const children=[];let start=block.start+1;const text=end=>{const raw=lines.slice(start,end).join('\n'),value=raw.replace(/^\n+|\n+$/g,'');if(value.trim()||(!block.children.length&&end===block.end))children.push(renderText(value,{start,end,raw}));};for(const child of block.children){text(child.start);children.push(render(child,lines,renderText));start=child.end+1;}text(block.end);const renderer={box:g.FRBBoxComponent,row:g.FRBRowComponent,column:g.FRBColumnComponent}[block.kind];return renderer.render(children);}
function standard(lines,blocks){const out=[];function visit(b){if(b.kind==='diagram'){out.push('```mermaid',...lines.slice(b.start+1,b.end),'```');return;}let start=b.start+1;for(const child of b.children){out.push(...lines.slice(start,child.start));visit(child);out.push('');start=child.end+1;}out.push(...lines.slice(start,b.end));}for(let i=0;i<lines.length;i++){const b=blocks.get(i);if(b&&i===b.start){visit(b);i=b.end;}else out.push(lines[i]);}return out.join('\n');}
g.FRBLayoutCore={info,render,standard,templates,kinds};})(window);
