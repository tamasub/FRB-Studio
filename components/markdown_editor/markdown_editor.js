/* FRB Markdown Editor experimental v0.11. Browser-only; no app or persistence dependency. */
(function (global) {
  'use strict';
  const pos = (line, ch) => ({line, ch});
  // The editor whose document find was last used: F3 resumes there
  // even with focus outside its root, and only it paints the
  // shared CSS highlights.
  let findOwner=null;
  const normalized = s => s.replace(/\r\n|\r/g, '\n');
  const trimAscii=s=>s.replace(/^[ \t]+|[ \t]+$/g,'');
  const {fenceInfo,escaped,inlineTokens,horizontalRule,listInfo,listMarker,listSymbol,columns}=global.FRBMarkdownCore;
  function matchingTicks(s,start,n){
    for(let i=start;i<s.length;i++){if(s[i]!=='`'||escaped(s,i))continue;let k=1;while(s[i+k]==='`')k++;if(k===n)return true;i+=k-1;}return false;
  }
  function tableCells(s){
    const parts=[];let start=0, ticks=0;
    for(let i=0;i<s.length;i++){
      if(s[i]==='`'&&!escaped(s,i)){let n=1;while(s[i+n]==='`')n++;if(!ticks&&matchingTicks(s,i+n,n))ticks=n;else if(ticks===n)ticks=0;i+=n-1;continue;}
      if(s[i]==='|'&&!ticks&&!escaped(s,i)){parts.push({raw:s.slice(start,i),start,end:i});start=i+1;}
    }
    if(!parts.length)return null;
    parts.push({raw:s.slice(start),start,end:s.length});
    if(!trimAscii(parts[0].raw))parts.shift();if(parts.length&&!trimAscii(parts.at(-1).raw))parts.pop();
    return parts.map(c=>({...c,text:trimAscii(c.raw).replace(/\\\|/g,'|'),contentStart:c.start+(c.raw.match(/^[ \t]*/)?.[0].length||0)}));
  }
  function tableInfo(lines,fences){
    const result=new Map();
    for(let i=0;i<lines.length-1;i++){
      if(fences.has(i)||fences.has(i+1))continue;
      const head=tableCells(lines[i]), sep=tableCells(lines[i+1]);
      if(!head||!sep||!head.length||head.length!==sep.length||!sep.every(c=>/^:?-{2,}:?$/.test(c.text)))continue;
      const rows=[head];let end=i+1;
      while(end+1<lines.length&&!fences.has(end+1)){const row=tableCells(lines[end+1]);if(!row||row.length!==head.length)break;rows.push(row);end++;}
      const block={start:i,end,rows,align:sep.map(c=>c.text.endsWith(':')?(c.text.startsWith(':')?'center':'right'):'left')};
      for(let n=i;n<=end;n++)result.set(n,block);i=end;
    }
    for(let i=0;i<lines.length;i++){
      const f=fences.get(i);if(!f?.fence||f.block.start!==i||!f.block.closed||lines[i]!=='```frb-table')continue;
      const end=f.block.end;if(lines[end]!=='```')continue;
      let model;try{model=JSON.parse(lines.slice(i+1,end).join('\n'));}catch{continue;}
      if(!validRichTable(model))continue;
      const block={start:i,end,model,rich:true};for(let n=i;n<=end;n++)result.set(n,block);i=end;
    }
    return result;
  }
  function validRichTable(m){
    const align=a=>['left','center','right'].includes(a),obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
    const style=o=>obj(o)&&Object.entries(o).every(([k,v])=>k==='align'?align(v):['bold','italic','strike'].includes(k)?typeof v==='boolean':['color','background'].includes(k)&&typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v));
    if(!obj(m)||m.version!==1||Object.keys(m).some(k=>!['version','rows','align','styles','sizes'].includes(k))||!Array.isArray(m.rows)||!m.rows.length||!Array.isArray(m.align)||!m.align.length||!m.align.every(align)||!m.rows.every(r=>Array.isArray(r)&&r.length===m.align.length&&r.every(v=>typeof v==='string')))return false;
    if(m.sizes!==undefined){const z=m.sizes,valid=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>x===null||Number.isFinite(x)&&x>0&&x<=100000);if(!obj(z)||!valid(z.rows,m.rows.length)||!valid(z.cols,m.align.length))return false;}const st=m.styles;if(st===undefined)return true;
    return obj(st)&&Object.keys(st).every(k=>['table','rows','cells'].includes(k))&&style(st.table)&&Array.isArray(st.rows)&&st.rows.length===m.rows.length&&st.rows.every(style)&&Array.isArray(st.cells)&&st.cells.length===m.rows.length&&st.cells.every(r=>Array.isArray(r)&&r.length===m.align.length&&r.every(style));
  }
  function richSource(model){return '```frb-table\n'+JSON.stringify({version:1,...model},null,2)+'\n```';}
  const DEFAULT_DOCUMENT_TABLE_SCROLL_HEIGHT=480; // CSS px, including table controls/gutters.
  const MAX_TABLE_DEPTH=3; // outer table plus two nested levels; source is never truncated.
  function blockModel(block){if(block.rich){const {version,...model}=block.model;return model;}return {rows:block.rows.map(row=>row.map(c=>trimAscii(c.raw))),align:block.align.slice()};}
  function flattenNested(raw,depth=0){if(depth>=MAX_TABLE_DEPTH+4)return raw;let lines=normalized(raw).split("\n");if(global.FRBLayoutCore)lines=global.FRBLayoutCore.standard(lines,global.FRBLayoutCore.info(lines,fenceInfo(lines))).split("\n");const tables=tableInfo(lines,fenceInfo(lines));const out=[];for(let i=0;i<lines.length;i++){const t=tables.get(i);if(t&&t.start===i){out.push(...blockModel(t).rows.map(row=>row.map(v=>flattenNested(v,depth+1)).join(" / ")));i=t.end;}else out.push(lines[i]);}return out.join("\n");}
  function standardTable(model){
    const escapeCell=v=>{const text=String(v).replace(/\r\n?|\n/g,'<br>');let out='';for(let i=0;i<text.length;i++)out+=(text[i]==='|'&&!escaped(text,i)?'\\':'')+text[i];return out;};
    const fmt=(r,c)=>({align:model.align[c],...model.styles?.table,...model.styles?.rows?.[r],...model.styles?.cells?.[r]?.[c]});
    const row=(values,r)=>'| '+values.map((v,c)=>{let text=escapeCell(flattenNested(v));const f=fmt(r,c);if(text.trim()){if(f.strike)text='~~'+text+'~~';if(f.italic)text='*'+text+'*';if(f.bold)text='**'+text+'**';}return text;}).join(' | ')+' |';
    // Preserve a column alignment if all cells agree; otherwise use the imported base alignment.
    const align=model.align.map((a,c)=>{const first=fmt(0,c).align;return model.rows.every((_,r)=>fmt(r,c).align===first)?first:a;});
    return [row(model.rows[0],0),'| '+align.map(a=>a==='center'?':---:':a==='right'?'---:':':---').join(' | ')+' |',...model.rows.slice(1).map((r,i)=>row(r,i+1))].join('\n');
  }
  function noteInfo(lines,fences){const map=new Map();let open=null;
    for(let i=0;i<lines.length;i++){if(fences.has(i))continue;const m=/^\s*:::note(?:\s+(info|warn|alert))?\s*$/.exec(lines[i]);
      if(!open&&m){open={start:i,kind:m[1]||'info'};map.set(i,{block:open,boundary:true});}
      else if(open){const close=/^\s*:::\s*$/.test(lines[i]);map.set(i,{block:open,boundary:close});if(close){open.end=i;open=null;}}
    }
    for(const [i,n] of map)if(n.block.end===undefined)map.delete(i);return map;
  }
  // Opt-in HTML blocks; source stays untouched. Only allowlisted nodes are rendered.
  function htmlBlocks(lines,fences){
    const map=new Map();
    for(let i=0;i<lines.length;i++){
      if(fences.has(i))continue;
      const detail=/^\s*<details( open)?>\s*<summary>([^<>]*)<\/summary>\s*$/.exec(lines[i]);
      const dl=/^\s*<dl>\s*$/.test(lines[i]);
      if(!detail&&!dl){
        // README presentation: balanced div or a standalone image. Do not
        // consume unrelated Markdown or fenced code after an unclosed block.
        let end=i;
        if(/^\s*<div(?:\s[^<>]*)?>/i.test(lines[i])){
          let depth=0,closed=false;
          for(;end<lines.length&&!fences.has(end);end++){
            for(const m of lines[end].matchAll(/<\/?div(?:\s[^<>]*)?>/gi))depth+=m[0][1]==='/'?-1:1;
            if(depth===0&&/<\/div>\s*$/i.test(lines[end])){closed=true;break;}
            if(depth<0)break;
          }
          if(!closed)continue;
        }else if(!/^\s*<img\b[^<>]*\/?\s*>\s*$/i.test(lines[i]))continue;
        const block={start:i,end,kind:'readme'};for(let j=i;j<=end;j++)map.set(j,block);i=end;continue;
      }
      let end=i+1;while(end<lines.length&&!(!fences.has(end)&&(detail?/^\s*<\/details>\s*$/:/^\s*<\/dl>\s*$/).test(lines[end])))end++;
      if(end===lines.length)continue;
      const inner=lines.slice(i+1,end);let items=[];
      if(dl){
        items=inner.map(l=>/^\s*<(dt|dd)>(.*?)<\/\1>\s*$/.exec(l));
        if(items.some(x=>!x)||!items.length||items[0][1]!=='dt')continue;
      }else if(inner.some(l=>/<\/?details\b/i.test(l)))continue;
      const block={start:i,end,kind:detail?'details':'dl',summary:detail?.[2],open:Boolean(detail?.[1]),inner,items};
      for(let j=i;j<=end;j++)map.set(j,block);i=end;
    }
    return map;
  }
  // One source range and one block type per line. Parse child blocks in the
  // coordinate system of their enclosing list, never as top-level indentation.
  function documentStructure(lines,{allowTables=true,properties=null}={}){
    const fences=new Map(),tables=new Map(),notes=new Map(),html=new Map(),layouts=new Map(),comments=new Map(),components=new Map();
    const ws=s=>/^[ \t]*/.exec(s)[0];
    const prefixAt=(s,base)=>{const w=ws(s);let n=0;while(n<w.length&&columns(w.slice(0,n))<base)n++;return n;};
    const recognize=(i,owner,base)=>{
      const first=lines[i].slice(prefixAt(lines[i],base)), head=first.replace(/^[ \t]*/, '');
      const fence=/^(`{3,}|~{3,})(.*)$/.exec(head),isNote=/^:::note(?:[ \t]+(?:info|warn|alert))?[ \t]*$/.test(head),isHTML=/^<(?:details|dl|div|img)\b/i.test(head),isQuote=/^>/.test(head);
      // Identification by marker (2026-12-30): '<!-- ' (space) is a real
      // comment; '<!--name' (no space) is a component block -- a field
      // component or a frb-markdown-flow prose object. The old fence
      // forms (```textbox / ```frb-markdown-flow) are ordinary code now.
      const isComment=head.startsWith('<!-- '),componentOpen=/^<!--([a-z][a-z0-9-]*)(?=[ \t\n]|-->|$)/.exec(head),isComponent=!!componentOpen;
      const isTable=allowTables&&i+1<lines.length&&first.includes('|')&&lines[i+1].includes('|')&&tableCells(lines[i+1])?.every(c=>/^:?-{2,}:?$/.test(c.text));
      const isLayout=/^<(?:box(?:[ \t]+(?:size=(?:XS|S|M|L|FULL)|break-after|border-off))*>|fieldset(?:[ \t]+border-off)?>|diagram>)/.test(head);
      if(!fence&&!isNote&&!isHTML&&!isQuote&&!isTable&&!isLayout&&!isComment&&!isComponent)return null;
      if(fence&&fence[1][0]==='`'&&fence[2].includes('`'))return null;
      let limit=i+1;const singleImage=/^<img\b[^<>]*\/?[ \t]*>[ \t]*$/i.test(head);
      const commentClosed=(isComment||isComponent)&&head.includes('-->');
      while(!singleImage&&!commentClosed&&limit<lines.length&&(!lines[limit].trim()||columns(ws(lines[limit]))>=base)){
        const line=lines[limit].slice(prefixAt(lines[limit],base));
        if(isTable&& !fence && (!line.includes('|')||!line.trim()))break;
        if(isQuote&&!/^[ \t]*>/.test(line))break;
        if(fence){const close=/^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);if(close&&close[1][0]===fence[1][0]&&close[1].length>=fence[1].length){limit++;break;}}
        if(isNote&&/^[ \t]*:::[ \t]*$/.test(line)){limit++;break;}
        if((isComment||isComponent)&&line.includes('-->')){limit++;break;}
        limit++;
      }
      const sourceIndent=columns(ws(lines[i]));const local=lines.slice(i,limit).map(l=>l.slice(prefixAt(l,sourceIndent))),lf=fenceInfo(local);
      let type,block;
      if(isQuote){type='quote';block={start:0,end:local.length-1};}
      else if(fence){
        if(allowTables&&(block=tableInfo(local,lf).get(0))?.rich)type='table';
        else if(!base&&(block=global.FRBDiagramComponent?.fenceBlocks?.(local,lf)?.get(0)))type='layout';
        else {block=lf.get(0)?.block;if(!block)return null;type='fence';}
      }else if(isNote){block=noteInfo(local,lf).get(0)?.block;type='note';}
      else if(isComment){block=global.FRBCommentComponent?.parse?.(local);type='comment';}
      else if(isComponent){
        // An unterminated component claim is ordinary text, like an
        // unterminated comment: broken syntax stays visible/editable
        // instead of swallowing the rest of the document.
        const endLine=local.findIndex(l=>l.includes('-->'));
        if(endLine<0)return null;
        block={start:0,end:endLine,closed:true,name:componentOpen[1]};type='component';
      }
      else if(isHTML){block=htmlBlocks(local,lf).get(0);type='html';}
      else if(isLayout){block=global.FRBLayoutCore?.info?.(local,lf)?.get(0);type='layout';}
      else if(isTable){block=tableInfo(local,lf).get(0);type='table';}
      if(!block||block.start!==0)return null;
      // Custom layout internals use absolute source offsets; retain their legacy
      // root-only editing path until the layout adapter supports container offsets.
      if(type==='layout'&&base)return null;
      const end=i+block.end;
      if(type==='layout'){
        const offset=b=>({...b,start:b.start+i,end:b.end+i,...(b.children?{children:b.children.map(offset)}:{}),...(b.legend?{legend:{...b.legend,line:b.legend.line+i,prefix:/^[ \t]*<legend>/.exec(lines[b.legend.line+i])[0]}}:{})});block=offset(block);
      }else block={...block,start:i,end};
      Object.assign(block,{type,owner,base,sourceIndent,local:local.slice(0,end-i+1)});
      for(let j=i;j<=end;j++){
        const n=j-i;
        if(type==='fence')fences.set(j,{block,fence:lf.get(n)?.fence||false});
        // Component lines also sit in the fences map (fence:false) so
        // every occupancy consumer -- paint, tables, notes, images --
        // treats the range as claimed; the field/flow sync replaces
        // the range with widgets when a host is present, and without
        // one the source stays visible like a code block did.
        else if(type==='component'){components.set(j,block);fences.set(j,{block,fence:false,component:true});}
        else if(type==='note')notes.set(j,{block,boundary:j===i||j===end});
        else if(type==='table')tables.set(j,block);
        else if(type==='html')html.set(j,block);
        else if(type==='layout')layouts.set(j,block);
        else if(type==='comment')comments.set(j,block);
      }
      return block;
    };
    const lists=listInfo(lines,new Map(),new Set(Array.from({length:properties?properties.end+1:0},(_,i)=>i)),recognize);
    return {lists,fences,tables,notes,html,layouts,comments,components,prefixAt};
  }
  const indentBlock=(text,base)=>base?text.split('\n').map(l=>l?' '.repeat(base)+l:'').join('\n'):text;
  function appendSafeInline(parent,text){
    // Only literal strong tags receive presentation; everything else is text.
    let last=0;for(const m of text.matchAll(/<strong>([^<>]*)<\/strong>/g)){
      parent.append(document.createTextNode(text.slice(last,m.index)));const b=document.createElement('strong');b.textContent=m[1];parent.append(b);last=m.index+m[0].length;
    }parent.append(document.createTextNode(text.slice(last)));
  }
  // An independent document Markdown run, never a field property.
  // Identification (2026-12-30): '<!--frb-markdown-flow break-after
  // mode=single_line\n本文\n-->' -- metadata on the opening line, the
  // prose inside, '-->' alone on the closing line. The old variable
  // fence form is ordinary code now and is not read back.
  const FLOW_NAME='frb-markdown-flow';
  const SINGLE_LINE='single_line',MULTI_LINE='multi_line';
  // Old runs may have no mode/size metadata. Infer once without losing text.
  const flowMode=text=>normalized(text).includes('\n')?MULTI_LINE:SINGLE_LINE;
  // A literal --> in the prose would close the block early. It is
  // written --&gt; in the source and decoded on read; a literal
  // --&gt; (or &gt; / &amp;gt; chains) in the prose is amp-escaped
  // first, so the round trip is exact in both directions.
  const escapeFlowText=text=>text.replace(/&(?=(?:amp;)*gt;)/g,'&amp;').replaceAll('-->','--&gt;');
  const unescapeFlowText=text=>text.replaceAll('--&gt;','-->').replace(/&amp;(?=(?:amp;)*gt;)/g,'&');
  function flowSource(value,breakAfter=false,settings={}){
    const text=normalized(value),mode=settings.mode||flowMode(text);
    if(![SINGLE_LINE,MULTI_LINE].includes(mode))throw Error('Markdown行モードが不正です');
    if(mode===SINGLE_LINE&&text.includes('\n'))throw Error('単一行Markdownに改行は保存できません');
    const tokens=[FLOW_NAME];
    if(breakAfter)tokens.push('break-after');
    if(settings.mode)tokens.push('mode='+mode);
    /* size=FULL is never written for prose: auto width (no token)
     * is the widest prose state, and a 100% basis would push the
     * next object to the next line (2026-12-31). */
    if(settings.size&&settings.size!=='FULL')tokens.push('size='+settings.size);
    return '<!--'+tokens.join(' ')+'\n'+escapeFlowText(text)+'\n-->';
  }
  // Lines claimed by another block (real comment, layout, note, html,
  // table) are content of that block, not top-level prose objects.
  // The layout frames (box / fieldset; row/column abolished as
  // tags 2026-12-31, they are insertion definitions only)
  // may hold field/prose objects: lines whose innermost layout is
  // one of those frames are not claimed, so scan/flowRuns see the
  // objects and the frame preview mounts them; _syncFieldComponents
  // filters them out of the top level by layout range. Only the
  // frame tag lines (and the fieldset legend line) are claimed;
  // children recurse, so a box inside a box works the same. Diagram
  // still claims its whole range. Keep this rule identical to
  // field_registry.js.
  const FRAME_KINDS=['box','fieldset'];
  function claimedLines(structure){
    const claimed=new Set();
    for(const map of [structure?.comments,structure?.html,structure?.notes,structure?.tables])
      if(map)for(const i of map.keys())claimed.add(i);
    const claimLayout=block=>{
      if(!block||typeof block.start!=='number'||typeof block.end!=='number')return;
      if(!FRAME_KINDS.includes(block.kind)){for(let i=block.start;i<=block.end;i++)claimed.add(i);return;}
      claimed.add(block.start);claimed.add(block.end);
      if(typeof block.legend?.line==='number')claimed.add(block.legend.line);
      for(const child of block.children||[])claimLayout(child);
    };
    for(const block of new Set(structure?.layouts?.values()||[]))claimLayout(block);
    return claimed;
  }
  /* A real comment is an ordinary document object (2026-12-31):
   * the same entry shape as a field component, a prose run and a
   * frame, so every surface -- Body, box, fieldset, nested frame
   * -- mounts it in the layout flow with the shared document
   * caret, selection and deletion. Before this, only the Body
   * paint loop knew comments; inside a frame the segment items
   * were field/prose/frame only, so a comment fell into a prose
   * chunk (or the static preview when alone) and the marker
   * itself showed as literal text. Only a standalone comment at
   * the surface's own level is an object: a comment owned by a
   * list item keeps the paint-widget path, and comments inside a
   * child frame belong to that frame's segment. The break after
   * a comment is inherent (it is a block); there is no token. */
  function commentItems(lines,structure){
    const full=structure?.comments?structure:documentStructure(lines,{});
    return [...new Set(full.comments.values())]
      .filter(block=>!block.owner&&!block.base&&!block.sourceIndent)
      .map(block=>({comment:true,block,
        raw:lines.slice(block.start,block.end+1).join('\n'),
        text:block.text,spec:null,flow:false,breakAfter:true}));
  }
  /* Comment count for the toggle badge: frame interiors are
   * their own surfaces, so their comments count too -- the top
   * structure claims a frame's whole range and never sees them. */
  function countComments(lines,structure){
    const full=structure?.comments?structure:documentStructure(lines,{});
    let count=new Set(full.comments.values()).size;
    const blocks=[...new Set(full.layouts?.values()||[])]
      .filter(b=>FRAME_KINDS.includes(b.kind)
        &&![...new Set(full.layouts?.values()||[])]
          .some(o=>o!==b&&b.start>o.start&&b.end<o.end));
    for(const block of blocks){
      const innerStart=block.legend?block.legend.line+1:block.start+1;
      const inner=lines.slice(innerStart,block.end);
      count+=countComments(inner,documentStructure(inner,{}));
    }
    return count;
  }
  function flowRuns(lines,structure){
    // Accept a full document structure, a {fences} wrapper, or a bare
    // fenceInfo map (legacy callers/tests); upgrade to the full
    // structure so claimed ranges are honoured either way.
    const full=structure?.comments?structure:documentStructure(lines,{});
    const claimed=claimedLines(full),out=[];
    let fenceOpen=null;
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      const fenceMark=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if(fenceOpen){
        if(fenceMark&&fenceMark[1][0]===fenceOpen.char&&fenceMark[1].length>=fenceOpen.length&&!fenceMark[2].trim())fenceOpen=null;
        continue;
      }
      if(claimed.has(i))continue;
      if(fenceMark&&!(fenceMark[1][0]==='`'&&fenceMark[2].includes('`'))){fenceOpen={char:fenceMark[1][0],length:fenceMark[1].length};continue;}
      const isComment=line.startsWith('<!-- ');
      const open=isComment?null:/^<!--([a-z][a-z0-9-]*)(?=[ \t\n]|-->|$)/.exec(line);
      if(!isComment&&!open)continue;
      let end=i;while(end<lines.length&&!lines[end].includes('-->'))end++;
      if(end>=lines.length)break; // unterminated: ordinary text
      if(open?.[1]===FLOW_NAME){
        const m=/^<!--frb-markdown-flow((?:[ \t]+(?:break-after|mode=(?:single_line|multi_line)|size=(?:XS|S|M|L|FULL)))*)[ \t]*$/.exec(line);
        // Metadata must be exactly the known tokens and --> must stand
        // alone on the closing line; anything else stays visible as
        // ordinary source instead of being guessed at.
        if(m&&/^[ \t]*-->[ \t]*$/.test(lines[end])){
          const tokens=m[1].trim()?m[1].trim().split(/\s+/):[];
          const text=unescapeFlowText(lines.slice(i+1,end).join('\n'));
          const declared=tokens.find(t=>t.startsWith('mode='))?.slice(5);
          out.push({block:{start:i,end,closed:true,type:'component',name:FLOW_NAME},
            raw:lines.slice(i,end+1).join('\n'),flow:true,text,
            // A malformed old single-line declaration must not hide a multiline body.
            mode:flowMode(text)===MULTI_LINE?MULTI_LINE:declared||SINGLE_LINE,
            size:tokens.find(t=>t.startsWith('size='))?.slice(5),
            breakAfter:tokens.includes('break-after')||(!declared&&flowMode(text)===MULTI_LINE)});
        }
      }
      i=end;
    }
    return out;
  }
  // Document Cursor Manager: positions belong to the document, not to
  // component inputs. A hard break has a position on each side.
  const DocumentCursorManager=Object.freeze({
    /* Prose between controls is a single-line type, fixed
     * (2026-12-30): a new draft never inherits multi_line, and
     * there is no settings button to change it. An existing run
     * whose text already contains newlines keeps multi_line only
     * so its text is not lost; see _openFlowMarkdown. */
    inheritedMode(){return SINGLE_LINE;},
    hasBreak(entry){return entry?.flow||entry?.box||entry?.comment?!!entry.breakAfter:entry?.spec?.break_after===true;},
    step(entries,index,side,direction){
      if(direction>0){
        if(side==='before')return {index,side:entries[index].flow?'text-start':'after'};
        if(side==='after'&&this.hasBreak(entries[index]))return {index,side:'after-break'};
        return index+1<entries.length?{index:index+1,side:entries[index+1].flow?'text-start':'after'}:{outside:1};
      }
      if(side==='after-break')return {index,side:'after'};
      if(side==='after'&&entries[index].flow)return {index,side:'text-end'};
      if(side==='after'&&index===0)return {index,side:'before'};
      if(side==='before')return {outside:-1};
      return index>0?{index:index-1,side:this.hasBreak(entries[index-1])?'after-break':entries[index-1].flow?'text-end':'after'}:{outside:-1};
    },
    // Backspace consumes the object to the left; Delete consumes the one
    // to the right. An intervening explicit break is itself one unit.
    deletion(entries,index,side,key){
      if(!['Backspace','Delete'].includes(key)||index<0||index>=entries.length)return null;
      const back=key==='Backspace',previous=index-1,next=index+1;
      if(side==='before'){
        if(!back)return {kind:'object',index};
        if(previous<0)return null;
        return {kind:this.hasBreak(entries[previous])?'break':'object',index:previous};
      }
      if(side==='after-break'){
        if(back)return {kind:'break',index};
        return next<entries.length?{kind:'object',index:next}:null;
      }
      if(back)return {kind:'object',index};
      if(this.hasBreak(entries[index]))return {kind:'break',index};
      return next<entries.length?{kind:'object',index:next}:null;
    },
    /* Row movement keeps the goal column (2026-12-30): land directly
     * above/below the caret x on the adjacent visual row. Inside a
     * component object there is no caret position, so land at the
     * object's head ('before'); inside a prose object, land at the
     * column itself (point for coordsChar). Past the row end is
     * after the last object (text end for prose), before the row
     * start is the first object's head. */
    vertical(entries,host,direction,point){
      if(!host.getBoundingClientRect)return null;
      const r=host.getBoundingClientRect();
      const x=point?.x??r.left,y=point?.y??(r.top-Number(host.dataset.flowValueOffset||0));
      const rects=entries.map(e=>{
        const b=e.wrap.getBoundingClientRect?.();if(!b)return null;
        const offset=Number(e.wrap.dataset.flowValueOffset||0);
        return {left:b.left,right:b.right,top:b.top-offset,bottom:b.bottom-offset};
      });
      const target=global.FRBComponentLayoutManager?.verticalRowTarget?.(rects,{x,y},direction);
      if(!target)return null;
      const entry=entries[target.index],rect=rects[target.index];
      if(target.inside&&entry.flow)return {index:target.index,side:'text-start',point:{x,y:rect.top+Number(entry.wrap.dataset.flowValueOffset||0)+10}};
      if(target.side==='before'&&entry.flow)return {index:target.index,side:'text-start'};
      if(target.side==='after'&&entry.flow&&target.atRowEnd)return {index:target.index,side:'text-end'};
      return {index:target.index,side:target.side};
    }
  });
  function flowMigrationPatches(raw,K=global.FRBFieldRegistry){
    if(!K||!raw.includes('text_after'))return [];
    const lines=normalized(raw).split('\n'),structure=documentStructure(lines,{properties:global.FRBDocumentProperties?.parse(raw)});
    const offsets=[];let at=0;for(const line of lines){offsets.push(at);at+=line.length+1;}
    return K.scan(lines.join('\n'),structure).filter(c=>c.spec&&typeof c.spec.text_after==='string').map(({block,spec})=>{
      const {text_after,break_after,...rest}=spec;
      const replacement=text_after!==''?K.source(rest)+'\n\n'+flowSource(text_after,break_after===true):
        K.source({...rest,...(break_after===undefined?{}:{break_after})});
      return {start:offsets[block.start],end:offsets[block.end]+lines[block.end].length,replacement};
    }).sort((a,b)=>b.start-a.start);
  }
  function migrateFlowText(raw,K=global.FRBFieldRegistry){
    const patches=flowMigrationPatches(raw,K);if(!patches.length)return raw;
    let result=normalized(raw);
    for(const {start,end,replacement} of patches)result=result.slice(0,start)+replacement+result.slice(end);
    const eol=raw.match(/\r\n|\r|\n/g)||[];
    return eol.length&&eol.every(x=>x===eol[0])&&eol[0]!=='\n'?result.replace(/\n/g,eol[0]):result;
  }
  // Pure source conversion shared by the browser export and the document host.
  function exportStandardMarkdown(raw){
      let lines=normalized(raw).split('\n');const opts={properties:global.FRBDocumentProperties?.parse(raw)};
      let structure=documentStructure(lines,opts);
      const flow=flowRuns(lines,structure);
      for(const item of flow.reverse())lines.splice(item.block.start,item.block.end-item.block.start+1,...normalized(exportStandardMarkdown(item.text)).split('\n'));
      if(flow.length)structure=documentStructure(lines,opts);
      const layoutBlocks=new Map([...structure.layouts].filter(([,b])=>!b.fenced));
      if(!flow.length&&![...structure.tables.values()].some(t=>t.rich)&&!layoutBlocks.size)return raw;
      if(layoutBlocks.size){lines=global.FRBLayoutCore.standard(lines,layoutBlocks).split('\n');structure=documentStructure(lines,opts);}
      const tables=structure.tables,result=[];
      for(let i=0;i<lines.length;i++){const t=tables.get(i);if(t?.rich&&t.start===i){result.push(indentBlock(standardTable(t.model),t.sourceIndent||0));i=t.end;}else result.push(lines[i]);}
      const eol=raw.match(/\r\n|\r|\n/g)||[];const out=result.join('\n');return eol.length&&eol.every(x=>x===eol[0])&&eol[0]!=='\n'?out.replace(/\n/g,eol[0]):out;
  }
  function analyzeStandardMarkdown(raw){
    const warnings=[];
    const add=(line,message)=>warnings.push({line,message});
    function inspect(text,offset=0,depth=0){
      if(depth>7)return;
      const lines=normalized(text).split('\n'),structure=documentStructure(lines,{properties:global.FRBDocumentProperties?.parse(text)}),{fences,tables,notes}=structure;
      for(const run of flowRuns(lines,structure)){add(offset+run.block.start+1,'コンポーネント間のMarkdown配置は通常の文章になります。');inspect(run.text,offset+run.block.start+1,depth+1);}
      for(const [i,t] of tables){if(i!==t.start||!t.rich)continue;
        const m=t.model,style=(r,c)=>({align:m.align[c],...m.styles?.table,...m.styles?.rows?.[r],...m.styles?.cells?.[r]?.[c]});
        if(m.sizes&&[...m.sizes.rows,...m.sizes.cols].some(x=>x!==null))add(offset+i+1,'テーブルの列幅・行高の指定が失われます。');
        if(m.rows.some((row,r)=>row.some((_,c)=>{const f=style(r,c);return f.color||f.background;})))add(offset+i+1,'テーブルの文字色・背景色が失われます。');
        if(m.align.some((_,c)=>m.rows.some((row,r)=>style(r,c).align!==style(0,c).align)))add(offset+i+1,'セルごとの配置が失われます。');
        if(m.rows.some(row=>row.some(v=>{const l=normalized(v).split('\n');return tableInfo(l,fenceInfo(l)).size>0;})))add(offset+i+1,'入れ子のテーブルが平坦化されます。');
        if(m.rows.some(row=>row.some(v=>/\r|\n/.test(v))))add(offset+i+1,'セル内の複数行・ブロック構造が通常のMarkdown表に変換されます。');
        for(const row of m.rows)for(const v of row)inspect(v,offset+i,depth+1);
        add(offset+i+1,'Forger専用テーブル定義が通常のMarkdown表に変換されます。');
      }
      const visit=b=>{if(b.kind==='box')add(offset+b.start+1,'レイアウト（box）が失われます。');if(b.kind==='diagram')add(offset+b.start+1,'独自の図ブロックがMermaidに変換されます。');for(const child of b.children||[])visit(child);};
      for(const [i,b] of global.FRBLayoutCore?.info(lines,fences)||[])if(i===b.start)visit(b);
      for(const [i,n] of notes)if(i===n.block.start)add(offset+i+1,'独自の注記ブロックは原文を保持しますが、通常のMarkdownでは同じ表示になりません。');
    }
    inspect(raw);
    const markdown=exportStandardMarkdown(raw);
    if(markdown!==raw&&!warnings.length)add(null,'Forger独自の書式が通常のMarkdownに変換されます。');
    return {markdown,warnings:[...new Map(warnings.map(w=>[w.line+':'+w.message,w])).values()]};
  }
  class MarkdownEditor {
    constructor(options={}) {
      this.options={...options};this.depth=options.depth||0; this._raw=''; this._mode='live-preview'; this._events=new Map();
      this._marks=[]; this._findWidgets=[]; this._findMarks=[]; this._findHits=[]; this._findIndex=-1; this._findAssignments=[]; this._findClassed=[]; this._findLastHit=null; this._imageMarks=[]; this._logosMarks=[]; this._classes=[]; this._grids=[]; this._inlineEdit=null; this._readonly=Boolean(options.readOnly); this._enabled=true;
      this._codeFences=new Map();this._detailsState=new Map();this._boxFieldEntries=[];this._boxSurfaces=[];this._commentsVisible=options.commentsVisible!==false;this._commentCount=0;this._propertiesCollapsed=!!options.propertiesCollapsed;this._theme=options.theme||'light'; this._lastKey=null; this._dirtyPaint=true; this._silent=false;
      if (options.value!==undefined) this.setValue(options.value);
      if(options.documentLayout!==undefined&&!this.depth){
        const original=typeof options.value==='string'?options.value:this._raw;
        this._layoutStore=new global.FRBDocumentLayout.Store(options.documentLayout,original);
        if(original!==this._raw){let old=normalized(original);for(const {start,end,replacement} of flowMigrationPatches(original)){
          this._layoutStore.change(start,end,replacement,null,old);old=old.slice(0,start)+replacement+old.slice(end);
        }}
        this._layoutText=normalized(this._raw);this._layoutHistory=new Map();
      }
    }
    mount(container) {
      if (this.cm) throw new Error('Already mounted');
      if (!container || container.nodeType!==1) throw new TypeError('HTMLElement required');
      if (!global.CodeMirror) throw new Error('CodeMirror is not loaded');
      this.root=document.createElement('div'); this.root.className='frb-markdown-editor';if(this.options.compact)this.root.classList.add('frb-markdown-compact'); container.append(this.root);
      if(Number.isFinite(this.options.tableIndent)&&this.options.tableIndent>=0&&this.options.tableIndent<=80)this.root.style.setProperty('--frb-table-indent',this.options.tableIndent+'px');
      this.cm=global.CodeMirror(this.root,{value:normalized(this._raw),mode:null,lineWrapping:!this.options.singleLine,
        viewportMargin:this.options.compact?Infinity:10,inputStyle:'textarea',indentUnit:2,tabSize:4,smartIndent:false,dragDrop:false,
        configureMouse:(cm,repeat,event)=>{const gesture=this._textGesture;if(!gesture)return {};
          // CM counts repeated clicks by document position, not screen position.
          // Several clicks in the blank right margin all map to the same EOL.
          if(gesture.plain&&gesture.blank){gesture.single=true;return {unit:'char',extend:false,addNew:false};}
          gesture.single=gesture.plain&&repeat==='single';return {};},
        extraKeys:{Tab:cm=>this._listKey('Tab'), 'Shift-Tab':cm=>this._listKey('Shift-Tab'), Enter:cm=>this._listKey('Enter'), 'Shift-Enter':cm=>this._listKey('Shift-Enter'), Backspace:cm=>this._listKey('Backspace')},readOnly:this._readonly||!this._enabled});
      this.cm.getInputField().setAttribute('aria-label',this.options.label||'Markdown 編集');
      // Formatting shortcuts are another entry point to the shared snippet commands.
      this.cm.on('keydown',(cm,e)=>{
        if(this._composing||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey))return;
        const id=({b:'bold',i:'italic'})[e.key.toLowerCase()];
        if(!id||!global.FRBMarkdownSnippets)return;
        e.preventDefault();e.stopPropagation();
        if(!cm.getOption('readOnly'))global.FRBMarkdownSnippets.apply(this,id);
      });
      if(this.options.singleLine)this.cm.on('beforeChange',(cm,change)=>{
        if(change.text.length>1){
          // Do not silently discard or flatten multi-line clipboard data.
          change.cancel();this.options.onMultilineInput?.();
        }
      });
      this.cm.on('keydown',(cm,event)=>{
        if(this._mode!=='live-preview'||this._readonly||!this._enabled||this._inlineEdit||this._composing||event.isComposing||event.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||cm.somethingSelected())return;
        const p=cm.getCursor(),all=this._fieldComponentMarks||[];
        if(event.key==='Backspace'||event.key==='Delete'){
          const same=q=>q&&q.line===p.line&&q.ch===p.ch;
          const back=event.key==='Backspace';
          const index=all.findIndex((e,i)=>back?all[i+1]?.groupKey!==e.groupKey&&same(e.range()?.to):all[i-1]?.groupKey!==e.groupKey&&same(e.range()?.from));
          if(index>=0&&all[index].canEdit()){
            event.preventDefault();event.stopPropagation();
            const entry=all[index];
            this._deleteDocumentUnit({kind:back&&DocumentCursorManager.hasBreak(entry)?'break':'object',index:0},index,null,entry.surface);
            return;
          }
          if(this._deleteAtomicAtCursor(p,event.key)){event.preventDefault();event.stopPropagation();return;}
        }
        const prev=event.key==='Backspace'&&p.ch===0?all.find((e,i)=>all[i+1]?.groupKey!==e.groupKey&&e.range()?.to.line===p.line-1):null;
        const next=event.key==='Delete'&&p.ch===cm.getLine(p.line).length?all.find((e,i)=>all[i-1]?.groupKey!==e.groupKey&&e.range()?.from.line===p.line+1):null;
        const target=prev||next;if(!target?.canEdit())return;
        event.preventDefault();event.stopPropagation();this._openFlowMarkdown(target,null,prev?(DocumentCursorManager.hasBreak(prev)?'after-break':'after'):'before');
      });
      // CM's selection layer is normally behind decorated line backgrounds.
      this.cm.display.selectionDiv.classList.add('frb-cm-selection-layer');
      this.cm.on('beforeSelectionChange',(cm,selection)=>{
        if(this._mode!=='live-preview'||this.depth!==0)return;
        const header=global.FRBDocumentProperties?.parse(cm.getValue());if(!header||header.end>=cm.lastLine())return;
        let changed=false;const ranges=selection.ranges.map(range=>{
          if(range.anchor.line!==range.head.line||range.anchor.ch!==range.head.ch||range.head.line>header.end)return range;
          changed=true;const body=pos(header.end+1,0);return {anchor:body,head:body};
        });if(changed)selection.update(ranges);
      });
      this.cm.on('beforeChange',(cm,change)=>{
        if(this._mode!=='live-preview'||this.depth!==0||this._silent||['setValue','undo','redo','frb-properties'].includes(change.origin))return;
        const header=global.FRBDocumentProperties?.parse(cm.getValue());if(!header||change.from.line>header.end)return;
        // A header-only document can grow a body without altering its closing fence.
        if(header.end===cm.lastLine()&&change.from.line===header.end&&change.from.ch===3&&change.to.line===header.end&&change.to.ch===3&&change.text.join('\n')){
          change.update(change.from,change.to,['',...change.text]);return;
        }
        change.cancel();
      });
      // A bare marker is valid Markdown and is rendered as an empty list item.
      // When its body receives text, add the missing separator as part of that
      // same input transaction (not during painting or cursor movement).
      this.cm.on('beforeChange',(cm,change)=>{
        if(this._mode!=='live-preview'||this.options.compact||this._silent||!['+input','paste','*compose'].includes(change.origin))return;
        const {from,to,text}=change;if(from.line!==to.line||from.ch!==to.ch||!text[0]||/^[ \t]/.test(text[0]))return;
        const s=cm.getLine(from.line);if(from.ch!==s.length)return;
        const m=listMarker(s);if(!m)return;
        const bare=m[0].length===s.length&&!m[3];
        const bareTask=/^\[[ xX]\]$/.test(s.slice(m[0].length));
        if(!bare&&!bareTask)return;
        // Only a line already presented as a list gets this assistance.
        // Reuse the paint result, including its code/HTML/widget exclusions.
        if(!cm.lineInfo(from.line)?.textClass?.split(' ').includes('frb-structured-list'))return;
        change.update(from,to,[' '+text[0],...text.slice(1)]);
      });
      // Fenced code stays native CodeMirror text; floating controls are DOM-only.
      this.cm.on('renderLine',(cm,handle,pre)=>this._renderFenceControls(cm,handle,pre));
      this.root.addEventListener('mouseover',e=>this._hoverFence(e.target));
      this.root.addEventListener('mouseout',e=>{if(!this.root.contains(e.relatedTarget))this._hoverFence(null);});
      if(this._layoutStore)this._layoutGen=this.cm.changeGeneration();
      this.cm.on('changes',(cm,changes)=>{this._trackLayout(changes);this._dirtyPaint=true;this._paint();if(!this._silent)this._emit('change',this.getValue());});
      this.cm.on('cursorActivity',()=>{this._paint();this._queueDocumentBoundary();});
      this.cm.on('focus',()=>{this._paint();this._queueDocumentBoundary();this._emit('focus');});
      this.cm.on('blur',()=>{if(!this._gridFocusIntent&&!this._propertyPointer)this._paint();this._emit('blur');});
      // A native text selection in a rendered property must survive CM blur.
      // Keep the widget alive through mousedown -> focus -> click, just as a grid focus handoff.
      this.root.addEventListener('mousedown',e=>{if(e.target.closest('.frb-doc-property-value')){this._propertyPointer=true;setTimeout(()=>{this._propertyPointer=false;},0);}},true);
      // Never change decoration during IME composition; refresh after commitment.
      this._compositionStart=e=>{if(e.target===this.cm?.getInputField())this._composing=true;};
      this._compositionEnd=e=>{if(e.target!==this.cm?.getInputField())return;this._composing=false;this._dirtyPaint=true;queueMicrotask(()=>this._paint());};
      this.root.addEventListener('paste',e=>{
        if(!this.options.template||this.depth!==0||this._readonly||!this._enabled||e.target!==this.cm?.getInputField())return;
        const item=Array.from(e.clipboardData?.items||[]).find(x=>x.kind==='file'&&x.type.startsWith('image/'));
        const blob=item?.getAsFile()||Array.from(e.clipboardData?.files||[]).find(x=>x.type.startsWith('image/'));
        if(blob){e.preventDefault();e.stopImmediatePropagation();this._pasteImage(blob);}
      },true);
      this.root.addEventListener('compositionstart',this._compositionStart,true);
      this.root.addEventListener('compositionend',this._compositionEnd,true);
      // Capture before CodeMirror turns a Ctrl-click into a cursor/selection change.
      const external=e=>e.ctrlKey&&e.button===0&&e.target.closest('[data-frb-link]');
      this.root.addEventListener('mousedown',e=>{if(external(e)){e.preventDefault();e.stopPropagation();}},true);
      this._bindDocumentRowMarginClick();
      // Keep the rendered geometry stable throughout CM's mouse-selection gesture.
      // Otherwise a repaint under the pointer can turn a click into a range and
      // CM scrolls to the unintended selection head. Do not interfere with widgets.
      this.root.addEventListener('mousedown',e=>{
        if(this._textGesture)this._finishTextGesture(this._textGesture,!!this._textGesture.released);
        this._clickRestore=null;
        // A plain click on a rendered list prefix (including CM's wrapper)
        // enters its body instead of focusing the non-editable widget.
        if(e.button===0&&this._mode==='live-preview'&&!this.options.compact&&!this._readonly&&this._enabled&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.closest('input')&&e.target.closest('.frb-markdown-editor')===this.root){
          const prefix=e.target.closest('.CodeMirror-widget')?.querySelector(':scope > [data-frb-list-body]');
          if(prefix){const cm=this.cm,p=cm.coordsChar({left:e.clientX,top:e.clientY},'window');e.preventDefault();e.stopPropagation();cm.focus();cm.setCursor(p.line,Number(prefix.dataset.frbListBody));return;}
        }
        if(e.button!==0||this._mode!=='live-preview'||this._inlineEdit||e.target.closest('.frb-source-object,.frb-doc-properties,button,input,textarea,[cm-ignore-events="true"],[cm-not-content="true"]')||e.target.closest('.frb-markdown-editor')!==this.root)return;
        if(!e.target.closest('.CodeMirror-code'))return;
        const cm=this.cm,p=cm.coordsChar({left:e.clientX,top:e.clientY},'window');
        const plain=!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey;
        const end=cm.cursorCoords(pos(p.line,cm.getLine(p.line).length),'window');
        this._textGesture={x:e.clientX,y:e.clientY,line:p.line,ch:p.ch,top:cm.charCoords(pos(p.line,0),'window').top,raw:cm.getValue(),plain,blank:p.ch===cm.getLine(p.line).length&&e.clientX>end.left+4,single:plain,dragged:false};
      },true);
      this._textMove=e=>{
        const g=this._textGesture;if(!g||g.released)return;
        if(!(e.buttons&1)){if(!g.released)setTimeout(()=>this._finishTextGesture(g,false),0);return;}
        if(Math.abs(e.clientX-g.x)>4||Math.abs(e.clientY-g.y)>4)g.dragged=true;
        // Ignore mouse jitter before an ordinary click becomes an actual drag.
        if(g.single&&!g.dragged)e.stopPropagation();
      };
      this._textUp=e=>{
        const g=this._textGesture;if(!g||e.button!==0)return;
        if(Math.abs(e.clientX-g.x)>4||Math.abs(e.clientY-g.y)>4)g.dragged=true;
        // CM's document mouseup listener must finish before repainting.
        g.released=true;setTimeout(()=>this._finishTextGesture(g,true),0);
      };
      this._cancelClickRestore=()=>{this._clickRestore=null;};
      this.root.addEventListener('wheel',this._cancelClickRestore,true);
      this.root.addEventListener('keydown',this._cancelClickRestore,true);
      this._textWindowBlur=()=>{this._cancelClickRestore();const g=this._textGesture;if(g)this._finishTextGesture(g,false);};
      document.addEventListener('mousemove',this._textMove,true);
      document.addEventListener('mouseup',this._textUp,true);
      global.addEventListener('blur',this._textWindowBlur);
      this.root.addEventListener('click',e=>{const link=external(e);if(link){e.preventDefault();e.stopPropagation();global.FRBMarkdownCore.openLink(link.dataset.frbLink);}},true);
      // The shared menu owns the right-click gesture. Do not let CM's native
      // right mousedown focus its hidden textarea or move the visible viewport.
      const ownsContext=e=>!e.target.closest('.frb-logos-block,.frb-field-widget,[data-document-layout=true],.frb-inline-value-input,.frb-fieldset-legend-input,.frb-image-source-input')&&e.target.closest('.frb-markdown-editor')===this.root&&!this.root.contains(e.target.closest('.frb-grid'))&&!(e.target.closest('.frb-doc-properties')&&!this.options.compact)&&!(e.target.closest('.frb-layout-widget')&&!this.options.compact&&!e.target.closest('.frb-box-field-group'))&&!!global.FRBMarkdownSnippets&&!!global.FRBContextMenu;
      this.root.addEventListener('mousedown',e=>{if(e.button===2&&ownsContext(e)&&!e.target.closest('input,textarea,button,select')){e.preventDefault();e.stopPropagation();}},true);
      this._contextHandler=e=>{if(!ownsContext(e))return;const catalog=global.FRBMarkdownSnippets;e.preventDefault();e.stopImmediatePropagation();if(this._contextPopup)this._contextPopup.close();const cm=this.cm;
        /* Inside a component group the replaced mark is atomic, so
         * coordsChar resolves every gap click to the group mark
         * start -- inserting a Box/Fieldset between controls landed
         * at the head of the text (2026-12-30). Resolve the click
         * (or the open document caret) to the object boundary it
         * means, in source coordinates, before capturing. */
        /* The boundary carries its surface: Body points are document
         * coordinates, frame (box/fieldset) points are
         * segment coordinates and the menu splices into that segment
         * instead of this CodeMirror document (2026-12-30). */
        /* Settle an open document caret before capturing the
         * boundary/original (2026-12-31, Trial v11 still broken):
         * menu buttons preventDefault on mousedown, so focus stays
         * in the caret and the session survived a menu insertion;
         * _paint refuses to repaint while an inline edit is open,
         * so the inserted Box never appeared (stale DOM) and
         * committing the caret afterwards threw "entry changed".
         * Right-clicking the caret itself already settled through
         * _documentCaretBoundary; right-clicking elsewhere in the
         * group must settle too, then resolve the boundary against
         * the repainted DOM at the same click point. */
        let boundary;
        if(e.target.closest?.('.frb-document-markdown-draft,.frb-document-markdown-active')&&this._inlineEdit?.flowEntry)
          boundary=this._documentCaretBoundary();
        else if(this._inlineEdit?.flowEntry){
          try{this.commitPendingEdits();}catch{return;}
          const fresh=document.elementFromPoint?.(e.clientX,e.clientY);
          boundary=this._groupInsertionBoundary(
            {target:fresh||e.target,clientX:e.clientX,clientY:e.clientY});
        }else boundary=this._groupInsertionBoundary(e);
        const groupAt=boundary?.point||null;
        const original=this.getValue();
        // Capture an insertion target without moving the live caret. Moving it
        // now repaints Live Preview, changes widget heights and can close the
        // menu on its own scroll listener. Only an invoked command edits.
        let selection=groupAt?{from:groupAt,to:groupAt,text:'',
          ...(boundary.surface.kind!=='body'?{frameBoundary:{surface:boundary.surface,point:groupAt,
            before:boundary.side==='before'||boundary.side==='text-start'}}:{})}
          :{from:cm.getCursor('from'),to:cm.getCursor('to'),text:cm.getSelection()};
        if(!groupAt&&!cm.somethingSelected()&&!e.target.closest('textarea,input')&&(e.button===2||e.clientX||e.clientY)){
          let at=cm.coordsChar({left:e.clientX,top:e.clientY},'window');const widget=e.target.closest('[data-frb-block-start]');if(widget)at=pos(Number(widget.dataset.frbBlockStart),0);
          const header=this._mode==='live-preview'&&this.depth===0?global.FRBDocumentProperties?.parse(original):null;
          if(header&&header.end<cm.lastLine()&&at.line<=header.end)at=pos(header.end+1,0);
          selection={from:at,to:at,text:''};
        }
        this._openCommandMenu({selection,original,anchor:{x:e.clientX,y:e.clientY}});};this.root.addEventListener('contextmenu',this._contextHandler,true);
      if(!this.options.compact)this._mountFind();
      this.setTheme(this._theme);this.setEnabled(this._enabled);this._paint();return this;
    }
    // Document-local find. Search the full source (not only CM's
    // mounted viewport), without changing the source or undo
    // history. Every hit is painted at character level and the
    // current hit is selected (2026-12-31): a hit inside a widget
    // used to paint the whole widget wrap, which the Box frame's
    // opaque surface covered, so searching prose inside a Box
    // showed 1/1 with nothing visibly marked and F3 looked dead.
    _findRegex(query){return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');}
    _mountFind(){
      const bar=this._findBar=document.createElement('div');bar.className='frb-document-find';bar.hidden=true;bar.setAttribute('role','search');
      const input=this._findInput=document.createElement('input');input.type='text';input.placeholder='文書内を検索…';input.setAttribute('aria-label','文書内検索');
      const status=this._findStatus=document.createElement('span');status.className='frb-find-status';status.setAttribute('aria-live','polite');
      const button=(text,label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.title=label;b.setAttribute('aria-label',label);b.onclick=fn;return b;};
      this._findPrev=button('↑','前の一致',()=>this._stepFind(-1));this._findNext=button('↓','次の一致',()=>this._stepFind(1));
      bar.append(input,status,this._findPrev,this._findNext,button('×','検索を閉じる',()=>this._closeFind()));this.root.prepend(bar);
      input.addEventListener('input',e=>{if(!e.isComposing)this._scanFind(true);});input.addEventListener('compositionend',()=>this._scanFind(true));
      this.root.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;const mod=e.ctrlKey||e.metaKey;
        if(mod&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='f'){e.preventDefault();e.stopPropagation();this.openFind();}
        else if(!bar.hidden&&e.target===input&&e.key==='Enter'){e.preventDefault();e.stopPropagation();this._stepFind(e.shiftKey?-1:1);}
        else if(!bar.hidden&&bar.contains(e.target)&&e.key==='Escape'){e.preventDefault();e.stopPropagation();this._closeFind();}
      },true);
      /* F3 / Shift+F3 step from anywhere -- search bar, editor,
       * a control inside a Box, or a Form field outside this root
       * -- so the handler hears at document capture, before any
       * ancestor or layout-manager handler can take the key, and
       * the browser/WebView find never opens. With the bar closed
       * it resumes the remembered query at the next/previous hit
       * without stealing focus; with no query yet it opens the bar
       * when focus is in this editor. A dialog or the context menu
       * keeps its own keys, and IME composition is never a step. */
      this._findKeyHandler=e=>{
        if(e.key!=='F3'||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
        if(findOwner&&findOwner!==this)return;
        if(this._contextPopup||e.target?.closest?.('dialog,[role="dialog"],[aria-modal="true"]'))return;
        const step=e.shiftKey?-1:1;
        if(!bar.hidden){e.preventDefault();e.stopPropagation();this._stepFind(step);}
        else if(input.value&&findOwner===this){e.preventDefault();e.stopPropagation();this._resumeFind(step);}
        else if(this.root.contains(e.target)){e.preventDefault();e.stopPropagation();this.openFind();}
      };
      document.addEventListener('keydown',this._findKeyHandler,true);
      this.cm.on('changes',()=>{if(!bar.hidden)this._scanFind(false);});
    }
    openFind(){if(!this._findBar)return;try{this.commitPendingEdits();}catch{return;}findOwner=this;const selected=this.cm.getSelection();this._findBar.hidden=false;this.root.classList.add('frb-find-open');if(selected&&!selected.includes('\n'))this._findInput.value=selected;this._findInput.focus({preventScroll:true});this._findInput.select();this.cm.refresh();this._scanFind(true,this.cm.getCursor('from'));}
    _closeFind(){if(!this._findBar||this._findBar.hidden)return;const scroll=this.cm.getScrollInfo();this._findLastHit=this._findHits[this._findIndex]||this._findLastHit;this._findBar.hidden=true;this.root.classList.remove('frb-find-open');this._findHits=[];this._findIndex=-1;this._paintFind();this.cm.refresh();this.focus();this.cm.scrollTo(scroll.left,scroll.top);}
    _resumeFind(step){
      try{this.commitPendingEdits();}catch{return;}
      findOwner=this;this._findBar.hidden=false;this.root.classList.add('frb-find-open');this.cm.refresh();
      const exact=this._scanFind(false,this._findLastHit?.from),n=this._findHits.length;
      if(!n)return;
      if(exact)this._stepFind(step);
      else{/* The remembered hit is gone: the scan already landed
              on the next hit, so only a backward step moves. */
        if(step<0)this._findIndex=(this._findIndex-1+n)%n;
        this._paintFind();this._revealFind();}
    }
    _scanFind(reveal,basePos){if(!this._findBar||this._findBar.hidden)return false;const cm=this.cm,query=this._findInput.value,previous=this._findHits[this._findIndex];this._findHits=[];
      if(query){const re=this._findRegex(query);for(let line=0;line<cm.lineCount();line++){const text=cm.getLine(line);for(const m of text.matchAll(re))this._findHits.push({from:pos(line,m.index),to:pos(line,m.index+m[0].length)});}}
      /* Refining the query stays at the current hit instead of
       * jumping back to the caret, which the selection below has
       * already moved onto that hit. */
      const base=basePos||previous?.from||cm.getCursor();let i=this._findHits.findIndex(h=>h.from.line>base.line||h.from.line===base.line&&h.from.ch>=base.ch);this._findIndex=this._findHits.length?Math.max(0,i):-1;this._paintFind();if(reveal)this._revealFind();
      const hit=this._findHits[this._findIndex];
      return !!hit&&hit.from.line===base.line&&hit.from.ch===base.ch;
    }
    _stepFind(step){
      /* Stepping settles an open prose/segment edit first, like
       * opening find does: painting or selecting inside the edit
       * host would fight the session, and a failed commit must
       * not move the search. */
      if(this._inlineEdit){try{this.commitPendingEdits();}catch{return;}}
      const n=this._findHits.length;if(!n)return;this._findIndex=(this._findIndex+step+n)%n;this._paintFind();this._revealFind();}
    _findWidget(hit){return this._findWidgets.find(w=>hit.from.line>=w.block.start&&hit.from.line<=w.block.end);}
    _findTarget(widget,hit){const {block,wrap}=widget;if(block.rows&&!block.rich){const r=hit.from.line===block.start?0:hit.from.line-block.start-1;if(hit.from.line!==block.start+1){const c=block.rows[r]?.findIndex(v=>hit.from.ch>=v.start&&hit.from.ch<v.end);if(c>=0){const cell=wrap.querySelector(`.frb-grid-table > :is(thead,tbody) > tr > [data-row="${r}"][data-col="${c}"]`);if(cell)return cell;}}}return wrap;}
    /* A hit on a marker/frame line (the flow comment, <box>) has
     * no rendered characters; it must not consume a rendered
     * occurrence that belongs to a later hit in the same widget. */
    _findEligible(widget,hit){
      const {block,entry}=widget;
      if(entry?.flow)return hit.from.line>block.start&&hit.from.line<block.end;
      if(entry?.box||block.kind==='box'||block.kind==='fieldset'){
        if(block.legend&&hit.from.line===block.legend.line)return true;
        return hit.from.line>block.start&&hit.from.line<block.end;
      }
      return true;
    }
    /* Rendered occurrences of the query inside one widget target,
     * in DOM order: text nodes, control values and placeholders.
     * Source hits in the same target are assigned to them in
     * source order, which is the order the surface renders in
     * (caption, value, Box prose...). Chrome that is not document
     * text -- the component cluster, resize bar, caret overlay, a
     * nested editor -- never counts as an occurrence. */
    _findCandidates(root,query){
      const out=[];if(!query||!root)return out;
      const re=this._findRegex(query);
      const excluded=el=>['frb-component-controls','frb-layout-resize-handle',
        'frb-document-find','frb-comment-hidden','frb-flow-caret-overlay',
        'CodeMirror'].some(c=>el.classList?.contains(c));
      const addText=(node,text)=>{if(!text)return;re.lastIndex=0;
        for(const m of text.matchAll(re))
          out.push({kind:'text',node,start:m.index,end:m.index+m[0].length});};
      const walk=node=>{
        if(!node||node===this._findBar)return;
        if(node.nodeType===3){addText(node,node.nodeValue);return;}
        const tag=node.tagName;if(!tag)return;
        if(node!==root&&(excluded(node)||node.hidden||
          node.getAttribute?.('aria-hidden')==='true'))return;
        if(tag==='SCRIPT'||tag==='STYLE')return;
        if(tag==='INPUT'||tag==='TEXTAREA'){
          if(['checkbox','radio','file'].includes(node.type))return;
          re.lastIndex=0;let found=false;
          for(const m of String(node.value??'').matchAll(re)){found=true;
            out.push({kind:'input',el:node,start:m.index,end:m.index+m[0].length});}
          if(!found&&node.placeholder){re.lastIndex=0;
            for(const m of String(node.placeholder).matchAll(re))
              out.push({kind:'input',el:node,start:null,end:null});}
          return;
        }
        if(tag==='SELECT'){
          const text=node.options?.[node.selectedIndex]?.textContent||'';
          re.lastIndex=0;
          for(const m of text.matchAll(re))
            out.push({kind:'input',el:node,start:null,end:null});
          return;
        }
        const children=node.childNodes?.length?node.childNodes:node.children;
        if(children?.length){for(const child of children)walk(child);return;}
        addText(node,node.textContent);
      };
      walk(root);return out;
    }
    _paintFind(){if(!this.cm)return;const cm=this.cm;
      for(const el of this._findClassed||[])el.classList?.remove('frb-find-hit','frb-find-current');
      this._findClassed=[];this._findAssignments=[];
      const registry=global.CSS?.highlights;
      const ownRegistry=!!registry&&(findOwner===this||!findOwner);
      cm.operation(()=>{
        for(const m of this._findMarks)m.clear();this._findMarks=[];
        for(const w of this._findWidgets){w.wrap.classList.remove('frb-find-hit','frb-find-current');w.wrap.querySelectorAll('.frb-find-hit,.frb-find-current').forEach(n=>n.classList.remove('frb-find-hit','frb-find-current'));}
        if(this._findBar?.hidden)return;
        const query=this._findInput.value,groups=new Map();
        this._findHits.forEach((hit,i)=>{
          const w=this._findWidget(hit);
          if(!w){this._findAssignments[i]={kind:'cm',hit};return;}
          const target=this._findTarget(w,hit);
          if(!groups.has(target))groups.set(target,{target,items:[]});
          groups.get(target).items.push({hit,i,eligible:this._findEligible(w,hit)});
        });
        for(const {target,items} of groups.values()){
          const candidates=items.some(x=>x.eligible)?this._findCandidates(target,query):[];
          let next=0;
          for(const {hit,i,eligible} of items){
            const candidate=eligible?candidates[next++]:null;
            this._findAssignments[i]=candidate?{...candidate,hit,target}
              :{kind:'element',hit,target,el:target};
          }
        }
        const canHighlight=!!(ownRegistry&&global.Highlight&&document.createRange);
        const hitRanges=[],currentRanges=[];
        this._findAssignments.forEach((a,i)=>{
          const cls=i===this._findIndex?'frb-find-current':'frb-find-hit';
          if(a.kind==='cm'){this._findMarks.push(cm.markText(a.hit.from,a.hit.to,{className:cls}));return;}
          if(a.kind==='text'&&canHighlight){
            const range=document.createRange();
            range.setStart(a.node,a.start);range.setEnd(a.node,a.end);a.range=range;
            (i===this._findIndex?currentRanges:hitRanges).push(range);return;
          }
          /* No Highlight API (or a control/whole-widget fallback):
           * paint the smallest element that holds the characters,
           * never the whole Box/control wrap when narrower exists. */
          const el=a.kind==='text'?(a.node.parentNode||a.target):a.el;
          el.classList.add(cls);this._findClassed.push(el);
        });
        if(ownRegistry){
          if(hitRanges.length)registry.set('frb-find-hit',new global.Highlight(...hitRanges));
          else registry.delete('frb-find-hit');
          if(currentRanges.length)registry.set('frb-find-current',new global.Highlight(...currentRanges));
          else registry.delete('frb-find-current');
        }
      });
      if(this._findBar?.hidden&&ownRegistry){
        registry.delete('frb-find-hit');registry.delete('frb-find-current');
      }
      if(this._findStatus){const n=this._findHits.length;this._findStatus.textContent=this._findInput.value?`${this._findIndex+1} / ${n}`:'';this._findPrev.disabled=this._findNext.disabled=!n;}
    }
    _revealFind(select=true){
      const hit=this._findHits[this._findIndex];if(!hit)return;
      const w=this._findWidget(hit),a=this._findAssignments?.[this._findIndex];
      this.cm.scrollIntoView(w?pos(w.block.start,0):hit.from,35);
      const target=a?.target||(w?this._findTarget(w,hit):null);
      if(target?.isConnected){
        const inner=target.closest('.frb-grid-scroll');
        if(inner)global.FRBTableEditor.revealInViewport(inner,target);
        const rangeRect=a?.range?.getBoundingClientRect?.();
        const rect=rangeRect&&(rangeRect.width||rangeRect.height)?rangeRect:target.getBoundingClientRect();
        const sc=this.cm.getScrollerElement(),b=sc.getBoundingClientRect();
        if(rect.top<b.top||rect.bottom>b.bottom){
          const info=this.cm.getScrollInfo();
          this.cm.scrollTo(null,info.top+rect.top-b.top-35);
        }
      }
      if(!select)return;
      /* The current hit is really selected, on the surface it
       * lives on, without moving focus out of the search bar:
       * CodeMirror selection for plain text, document selection
       * for rendered widget text, value selection for a control.
       * Number/date inputs reject selection ranges; their paint
       * above still marks the control. */
      try{
        if(a?.kind==='cm'||!w)this.cm.setSelection(hit.from,hit.to);
        else if(a?.kind==='text'&&a.range){
          const selection=global.getSelection?.();
          if(selection){selection.removeAllRanges();selection.addRange(a.range);}
        }else if(a?.kind==='input'&&a.start!=null&&
          (a.el.tagName==='TEXTAREA'||['text','search','url','tel','password'].includes(a.el.type)))
          a.el.setSelectionRange(a.start,a.end);
      }catch{}
    }
    // Capture the selected text's visible geometry before the menu takes focus.
    _selectedPathOrigin(selection){
      const cm=this.cm,a=cm.cursorCoords(selection.from,'window'),b=cm.cursorCoords(selection.to,'window');
      const viewport=cm.getScrollerElement().getBoundingClientRect();
      const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
      const wrapped=Math.abs(a.top-b.top)>1;
      const left=wrapped?viewport.left:clamp(Math.min(a.left,b.left),viewport.left,viewport.right);
      const right=wrapped?viewport.right:clamp(Math.max(a.left,b.left),viewport.left,viewport.right);
      return {left,right,top:clamp(Math.min(a.top,b.top),viewport.top,viewport.bottom),bottom:clamp(Math.max(a.bottom,b.bottom),viewport.top,viewport.bottom),selectedPath:true};
    }
    // Both entry gestures use exactly the same descriptors, renderer and commands.
    _openCommandMenu({selection,original=this.getValue(),anchor,slash=false}){
      if(!this.cm||!global.FRBContextMenu||!global.FRBMarkdownSnippets)return;
      this._contextPopup?.close();const cm=this.cm;
        const catalog=global.FRBMarkdownSnippets;const readOnly=!!cm.getOption('readOnly');const run=id=>{
          /* Safety net for routes that did not settle at menu open:
           * an unchanged document caret (empty draft / unedited
           * prose) commits without touching the source, so the
           * captured selection stays valid and the insertion
           * repaint is not blocked by the open session. A changed
           * draft is settled by the context handler before capture,
           * or by the caret-boundary route itself. */
          const session=this._inlineEdit;
          if(session?.flowEntry){
            const value=session.editor?.getValue?.()??'';
            const unchanged=session.flowSide?.startsWith('text')
              ?value===session.flowEntry.text:value==='';
            if(unchanged)this.commitPendingEdits();
          }
          if(this.cm!==cm||this.getValue()!==original)return;
          /* A block component (Box/Fieldset/...) chosen inside the
           * prose child editor between controls belongs to the
           * parent document at the caret boundary, not inside the
           * single-line prose text. */
          const item=catalog.groups.flatMap(g=>g.items).find(c=>c.id===id);
          if(selection.frameBoundary){
            // Frame segment coordinates: splice the block source into
            // the segment; this document's caret/selection is not the
            // insertion target, so copy/cut/paste stay out of it.
            if(item?.block)this._insertSourceAtBoundary(selection.frameBoundary,
              typeof item.template==='function'?item.template(this):item.template);
            return;
          }
          if(item?.block&&this.options.blockInsertHost&&this.options.blockInsertHost(id))return;
          catalog.apply(this,id,selection);};const restore=()=>{if(selection.frameBoundary||this.cm!==cm||this.getValue()!==original)return false;cm.focus();cm.setSelection(selection.from,selection.to);return true;};const copy=()=>{if(restore()&&selection.text)document.execCommand('copy');};const cut=()=>{if(restore()&&selection.text&&!readOnly)document.execCommand('cut');};const pasteText=()=>{if(!restore()||readOnly)return;const fallback=()=>{if(!restore())return;if(!document.execCommand('paste'))alert('クリップボードを読み取れません。Ctrl+V で貼り付けてください。');};if(navigator.clipboard?.readText)navigator.clipboard.readText().then(text=>{if(this.cm===cm&&this.getValue()===original&&!cm.getOption('readOnly')&&cm.hasFocus()){cm.setSelection(selection.from,selection.to);cm.replaceSelection(text,'end','+input');}}).catch(fallback);else fallback();};const paste=()=>{if(!restore()||readOnly)return;if(!this.options.template||this.depth!==0||!navigator.clipboard?.read)return pasteText();navigator.clipboard.read().then(async entries=>{if(this.cm!==cm||this.getValue()!==original)return;for(const entry of entries){const type=entry.types.find(t=>t.startsWith('image/'));if(type){const blob=await entry.getType(type);if(this.cm===cm&&this.getValue()===original)this._pasteImage(blob,selection);return;}}pasteText();}).catch(()=>pasteText());};const items=[{id:'cut',label:'切り取り',icon:'cut',shortcut:'Ctrl+X',disabled:readOnly||!selection.text,run:cut},{id:'copy',label:'コピー',icon:'copy',shortcut:'Ctrl+C',disabled:!selection.text,run:copy},{id:'paste',label:'貼り付け',icon:'paste',shortcut:'Ctrl+V',disabled:readOnly||!!selection.frameBoundary,run:paste}];const descriptor=global.FRBDocumentCommands?.selectedDescriptor(selection.text);if(descriptor&&this._openSelectedDatasource&&!selection.frameBoundary){const pathOrigin=this._selectedPathOrigin(selection);items.push({separator:true},{id:'quick-dive',label:'ちょい掘り！',icon:'search',run:()=>this._openSelectedDatasource(descriptor,selection,original,pathOrigin)});}if(!slash&&this._openMarkdownOutline&&!selection.frameBoundary){const origin=this._selectedPathOrigin(selection);items.push({separator:true},{id:'markdown-quick-dive',label:descriptor&&this._openSelectedDatasource?'このMarkdownをちょい掘り！':'ちょい掘り！',icon:'search',run:()=>this._openMarkdownOutline(original,origin)});}if(!readOnly&&!slash&&!selection.text&&!selection.frameBoundary){const indent=this._indentCommands(selection.to.line,original);if(indent.length)items.push({separator:true},...indent);}if(!readOnly){const usable=c=>catalog.allowed(this,c)&&(!selection.text||c.wrap)&&(!selection.frameBoundary||c.block);items.push({separator:true},...catalog.groups.filter(group=>group.items.some(usable)).map(group=>({label:group.label,icon:'format',children:group.items.filter(usable).map(c=>({id:c.id,label:c.label,icon:'format',run:()=>run(c.id)}))})));}if(!readOnly&&this.options.template&&!selection.frameBoundary){const props=this._templateProperties(),shared={...this.options.template.config.variables,...this.options.template.config.image_roots};const group=(label,keys)=>({label,icon:'format',children:keys.map(key=>({label:'%'+key+'%',icon:'format',run:()=>{if(restore())cm.replaceSelection('%'+key+'%','end','+input');}}))});const children=[group('文書プロパティ',Object.keys(props)),group('共通変数',Object.keys(shared).filter(k=>!Object.hasOwn(props,k)))].filter(x=>x.children.length);if(children.length)items.push({label:'テンプレート',icon:'format',children});}if(!readOnly&&this._openTreasureBox&&!selection.frameBoundary){items.splice(3,0,{separator:true},{id:'treasure',label:'宝箱から探索',icon:'search',run:()=>this._openTreasureBox(selection.to,original)});}if(!readOnly&&this._openDatasource&&!selection.frameBoundary){let hasDocumentSource=false;try{const source=global.FRBDocumentProperties?.source(original);hasDocumentSource=source?.type==='json'||source?.type==='sqlite';}catch{}if(!this._openTreasureBox||hasDocumentSource)items.push({id:'data',label:'データソースを探索',icon:'search',run:origin=>this._openDatasource(selection.to,original,origin)});}if(slash&&!readOnly)items.push({separator:true},{id:'/',label:'文字 / を入力',icon:'format',run:()=>{if(restore())cm.replaceSelection('/','end','+input');}});const popup=new global.FRBContextMenu({owner:this.root,onClose:()=>{if(this._contextPopup===popup){this._contextPopup=null;if(slash&&this.cm===cm)cm.focus();}}});this._contextPopup=popup;popup.open({items,anchor,toolbar:!readOnly&&selection.text?pop=>global.FRBFormatToolbar.create([{id:'bold',label:'太字',text:'B',run:()=>run('bold')},{id:'italic',label:'斜体',text:'I',run:()=>run('italic')},{id:'strike',label:'打ち消し',text:'S',run:()=>run('strike')},{id:'inlinecode',label:'コード',icon:'code',run:()=>run('inlinecode')}],pop):null});if(slash)popup.main?.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    }
    blockInsertionIndent(from,id){
      if(this._mode==='source'||!['table','codeblock','quote','rule','info','warn','alert','details0','details1','definition','comment','h1','h2','h3','h4','h5','h6'].includes(id))return 0;
      const lines=this.cm.getValue().split('\n'),{lists}=documentStructure(lines,{properties:this.depth===0?global.FRBDocumentProperties?.parse(this.getValue()):null});
      if(from.ch!==lines[from.line]?.length)return 0;
      const li=lists.get(from.line);if(li?.kind==='item')return li.contentCol;
      if(li?.kind==='continuation'&&li.owner)return li.owner.contentCol;
      if(!lines[from.line].trim()&&from.ch){let j=from.line-1;while(j>=0&&!lines[j].trim())j--;let q=lists.get(j),owner=q?.kind==='item'?q:q?.owner;while(owner&&columns(lines[from.line])<owner.contentCol)owner=owner.parent;return owner?.contentCol||0;}
      return 0;
    }
    _indentCommands(line,original){
      if(this._mode==='source'||this.options.compact||this._readonly||!this._enabled)return [];
      const lines=normalized(original).split('\n'),opts={allowTables:this.options.allowTables!==false,properties:this.depth===0?global.FRBDocumentProperties?.parse(original):null};
      if(opts.properties&&line<=opts.properties.end||!lines[line]?.trim())return [];
      const {lists}=documentStructure(lines,opts),li=lists.get(line),block=li?.block;
      if(block?.type==='layout')return [];
      let start=block?.start??line,end=block?.end??line,owner=li?.owner||null;
      if(li?.kind==='item'){
        owner=li.parent;for(let j=line+1;j<lines.length;j++){const q=lists.get(j);if(!q){if(!lines[j].trim())continue;break;}if(q.depth<li.depth||q.kind==='item'&&q.depth===li.depth)break;end=j;}
      }else if(li?.kind==='code')return [];
      else if(!block&&li?.kind==='continuation'){while(end+1<lines.length&&lists.get(end+1)?.kind==='continuation'&&lists.get(end+1)?.owner===owner)end++;}
      const item=li?.kind==='item';const oldBase=item?li.indent:owner?.contentCol||0;
      let previous=null;
      for(let j=start-1;j>=0;j--){const q=lists.get(j);if(q?.kind==='item'&&(item?q.depth===li.depth:q.depth===(owner?owner.depth+1:0))){previous=q;break;}if(q?.kind==='item'&&q.depth<(item?li.depth:owner?owner.depth+1:0)||!q&&lines[j].trim())break;}
      const choices=[['indent-increase','インデントを増やす',previous,item?previous?.contentCol:previous?.contentCol],['indent-decrease','インデントを減らす',owner?.parent,item?owner?.indent:owner?.parent?.contentCol??0]];
      return choices.map(([id,label,targetOwner,target])=>{
        let replacement=null;
        if(target!==undefined&&(id!=='indent-decrease'||owner)&&target!==oldBase){
          const delta=target-oldBase,copy=lines.slice();
          for(let j=start;j<=end;j++){const w=/^[ \t]*/.exec(copy[j])[0];if(copy[j].trim())copy[j]=' '.repeat(Math.max(0,columns(w)+delta))+copy[j].slice(w.length);}
          const next=documentStructure(copy,opts).lists.get(start),actualOwner=item?next?.parent:next?.owner;
          if((actualOwner?.line??null)===(targetOwner?.line??null)&&(!block||next?.block?.type===block.type&&next.block.end===end)&&(!item||next?.kind==='item')&&(!['rule','setext-underline'].includes(li?.kind)||next?.kind===li.kind)&&next?.kind!=='code')replacement=copy.slice(start,end+1).join('\n');
        }
        return {id,label,icon:id==='indent-increase'?'right':'left',disabled:replacement===null,run:()=>{if(replacement===null||this.getValue()!==original||this.cm.getOption('readOnly'))return;const cm=this.cm;cm.replaceRange(replacement,pos(start,0),pos(end,lines[end].length),'frb-indent');cm.focus();}};
      });
    }
    _listKey(key){
      const cm=this.cm,pass=global.CodeMirror.Pass;if(!cm||cm.getOption('readOnly')||this._composing)return pass;
      if(this.options.compact&&key==='Shift-Enter')return pass;
      if(this._mode==='source'||cm.somethingSelected()){if(key==='Tab'){cm.replaceSelection('    ','end','+input');return;}return pass;}
      const p=cm.getCursor(),lines=cm.getValue().split('\n'),{fences:f,lists:all}=documentStructure(lines,{allowTables:this.options.allowTables!==false,properties:this.depth===0?global.FRBDocumentProperties?.parse(cm.getValue()):null}),li=all.get(p.line),s=lines[p.line];
      if(li?.kind!=='item'){if(key==='Tab'&&f.has(p.line)){cm.replaceSelection('    ','end','+input');return;}return pass;}
      const task=/^\[([ xX])\](?:[ \t]+|$)/.exec(s.slice(li.prefix));
      const prefixEnd=li.prefix+(task?.[0].length||0);
      const empty=!s.slice(prefixEnd).trim();
      const structuralBackspace=key==='Backspace'&&!this.options.compact&&cm.listSelections().length===1&&p.ch>=prefixEnd&&!/[^ \t]/.test(s.slice(prefixEnd))&&cm.lineInfo(p.line)?.textClass?.split(' ').includes('frb-structured-list');
      // Empty-item exit is a structure operation, shared by Enter and BS.
      // BS inside source syntax, ordinary text, or a compact cell stays native.
      if(key==='Backspace'&&!structuralBackspace)return pass;
      if(key==='Enter'||key==='Shift-Enter'||structuralBackspace){
        if(p.ch<li.prefix)return pass;
        if((key==='Enter'||structuralBackspace)&&empty){const parent=li.parent;const prefix=parent?' '.repeat(parent.indent)+parent.marker+' ':'';cm.operation(()=>{cm.replaceRange(prefix,pos(p.line,0),pos(p.line,s.length),'+input');cm.setCursor(p.line,prefix.length);});return;}
        const marker=li.number===null?li.marker:(parseInt(li.marker,10)+1)+li.marker.at(-1);
        const prefix=key==='Shift-Enter'?' '.repeat(li.contentCol):' '.repeat(li.indent)+marker+' '+(task?'[ ] ':'');cm.replaceSelection('\n'+prefix,'end','+input');return;
      }
      let target;if(key==='Shift-Tab'){if(!li.parent)return;target=li.parent.indent;}else{
        const map=all;let previous=null;for(let i=p.line-1;i>=0;i--){const q=map.get(i);if(q?.kind==='item'&&q.depth===li.depth){previous=q;break;}if(q?.kind==='item'&&q.depth<li.depth||!q&&lines[i].trim())break;}
        if(!previous)return;target=previous.contentCol;
      }
      const delta=target-li.indent;if(!delta)return;const changes=[];for(let i=p.line;i<lines.length;i++){const q=all.get(i);if(i!==p.line&&!q&&!lines[i].trim())continue;if(i!==p.line&&(!q||q.depth<=li.depth&&q.kind==='item'||q.depth<li.depth))break;const w=/^[ \t]*/.exec(lines[i])[0];changes.push([i,w.length,' '.repeat(Math.max(0,columns(w)+delta))]);}
      cm.operation(()=>{for(const [i,n,v] of changes.reverse())cm.replaceRange(v,pos(i,0),pos(i,n),'+input');cm.setCursor(p.line,Math.max(0,p.ch-li.rawIndent.length+target));});
    }
    static mountCell(host,{value,initial,point,label,theme='light',depth=1,listSymbols}){
      const editor=new MarkdownEditor({value,label,theme,compact:true,depth,listSymbols,allowTables:depth<MAX_TABLE_DEPTH});
      editor.mount(host);
      const cm=editor.cm;cm.refresh();
      if(initial!==undefined)cm.setCursor(cm.lineCount()-1,cm.getLine(cm.lineCount()-1).length);
      else if(point)cm.setCursor(cm.coordsChar({left:point.x,top:point.y},'window'));
      else cm.setCursor(0,0);
      return editor;
    }
    _componentPicker(){const select=document.createElement('select');select.className='frb-component-picker';select.setAttribute('aria-label','コンポーネントを追加');for(const [value,label] of [['','＋ 部品'],['box','Box'],['row','Row（上下Box）'],['column','Column（左右Box）'],['diagram','Diagram'],['fieldset','Fieldset']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.append(opt);}select.disabled=this._readonly||!this._enabled;select.addEventListener('change',()=>{const kind=select.value;select.value='';if(kind)this.insertComponent(kind);});return select;}
    /* The open document caret boundary between objects, committing
     * the prose session first. A draft with text commits as a prose
     * object and the boundary moves past it. The point is in the
     * entry's surface coordinates (Body: this document; Box: the
     * box segment), so callers that need a document position must
     * check surface.kind. Null when no document caret is open. */
    _documentCaretBoundary(){
      const session=this._inlineEdit,entry=session?.flowEntry;
      if(!entry)return null;
      const surface=entry.surface||this._bodySurface();
      const entries=surface.entries(),ordinal=entries.indexOf(entry),side=session.flowSide;
      const value=session.editor?.getValue?.()??'',isDraft=!side.startsWith('text'),before=side==='before';
      this.commitPendingEdits();
      const all=surface.entries();
      if(isDraft&&value!==''){
        const inserted=all[before?ordinal:ordinal+1];
        if(inserted?.flow)return {surface,entry:inserted,side:'after',point:inserted.range()?.to??null};
      }
      const current=all[ordinal];if(!current?.range)return null;
      const range=current.range();if(!range)return null;
      return {surface,entry:current,side,point:before||side==='text-start'?range.from:range.to};
    }
    _documentCaretInsertionPoint(){
      const boundary=this._documentCaretBoundary();
      return boundary?.surface.kind==='body'?boundary.point:null;
    }
    /* Whole-document text for menu field-name uniqueness, chained
     * through nested segment editors: each level adds its own
     * uncommitted text to the body its parent handed down. */
    _fieldComponentBodyText(){
      const whole=this.options.fieldComponentBody?.(),own=this.getValue();
      return typeof whole==='string'&&whole!==own?whole+'\n'+own:own;
    }
    /* Splice a block source at an object boundary of any surface,
     * keeping one blank line between it and the neighbouring object. */
    _insertSourceAtBoundary(boundary,source){
      if(!boundary?.surface||!boundary.point||typeof source!=='string')return false;
      return boundary.surface.replaceRange(boundary.point,boundary.point,
        boundary.before?source+'\n\n':'\n\n'+source,'+input');
    }
    _insertSourceAtDocumentCaret(source){
      const boundary=this._documentCaretBoundary();
      if(!boundary||boundary.surface.kind==='body'||!boundary.point)return false;
      return this._insertSourceAtBoundary({surface:boundary.surface,point:boundary.point,
        before:boundary.side==='before'||boundary.side==='text-start'},source);
    }
    _insertSnippetAtDocumentCaret(id){
      /* A field component or a frame chosen at the document caret
       * belongs to the caret's surface: on the Body the snippet
       * catalog applies at the document point, inside a frame the
       * generated source (registry defaults, unique field name
       * against the whole body) splices into the segment. */
      const item=global.FRBMarkdownSnippets?.groups.flatMap(g=>g.items).find(c=>c.id===id);
      const surface=this._inlineEdit?.flowEntry?.surface;
      /* Every block snippet belongs to the caret's surface, not
       * only field components and frames (2026-12-31): a comment
       * chosen at a frame caret used to fall through to the Body
       * insertion point, which is null inside a frame, and the
       * catalog then applied at the parent cursor -- outside the
       * box, or nowhere. */
      if(item?.block&&surface&&surface.kind!=='body')
        return this._insertSourceAtDocumentCaret(
          typeof item.template==='function'?item.template(this):item.template);
      const at=this._documentCaretInsertionPoint();if(!at)return false;
      return !!global.FRBMarkdownSnippets?.apply(this,id,{from:at,to:at,text:''});
    }
    _allDocumentEntries(){
      return [...(this._fieldComponentMarks||[]),
        ...(this._boxSurfaces||[]).flatMap(surface=>surface?.currentEntries||[])];
    }
    /* Click geometry inside a component group -> the object
     * boundary it means (same midpoint rule as the empty-area
     * click that opens the document caret). Null outside a group. */
    _groupInsertionBoundary(e){
      const container=e.target?.closest?.('.frb-field-widget-group');
      if(!container)return null;
      const items=this._allDocumentEntries()
        .filter(entry=>entry.wrap.parentNode===container)
        .map(entry=>({entry,rect:entry.wrap.getBoundingClientRect?.()}))
        .filter(item=>item.rect&&item.rect.width>=0&&item.rect.height>=0);
      if(!items.length)return null;
      const rows=[];
      for(const item of items){
        const top=item.rect.top-Number(item.entry.wrap.dataset.flowValueOffset||0);
        let row=rows.find(r=>Math.abs(r.top-top)<12);
        if(!row){row={top,bottom:item.rect.bottom,items:[]};rows.push(row);}
        row.bottom=Math.max(row.bottom,item.rect.bottom);row.items.push(item);
      }
      const y=e.clientY;
      const row=rows.find(r=>y>=r.top&&y<=r.bottom)
        ||rows.slice().sort((a,b)=>Math.min(Math.abs(y-a.top),Math.abs(y-a.bottom))-Math.min(Math.abs(y-b.top),Math.abs(y-b.bottom)))[0];
      const sorted=row.items.slice().sort((a,b)=>a.rect.left-b.rect.left),x=e.clientX;
      let target,side;
      if(x<sorted[0].rect.left){target=sorted[0].entry;side='before';}
      else if(x>sorted.at(-1).rect.right){target=sorted.at(-1).entry;side='after';}
      else{
        let placed=false;
        for(let i=0;i<sorted.length;i++){
          const item=sorted[i],next=sorted[i+1];
          if(x>=item.rect.left&&x<=item.rect.right){
            target=item.entry;side=x<(item.rect.left+item.rect.right)/2?'before':'after';placed=true;break;
          }
          if(next&&x>item.rect.right&&x<next.rect.left){
            if(x<(item.rect.right+next.rect.left)/2){target=item.entry;side='after';}
            else{target=next.entry;side='before';}
            placed=true;break;
          }
        }
        if(!placed)return null;
      }
      const range=target.range?.();if(!range||!target.surface)return null;
      return {surface:target.surface,target,side,
        point:side==='before'?range.from:range.to};
    }
    _groupInsertionPoint(e){
      const boundary=this._groupInsertionBoundary(e);
      return boundary?.surface.kind==='body'?boundary.point:null;
    }
    insertComponent(kind){const template=global.FRBLayoutCore?.templates[kind];if(!template||!this.cm||this._readonly||!this._enabled)return false;
      /* Between controls, the document caret is the insertion
       * point; only with no caret open does the picker append. */
      const caretSurface=this._inlineEdit?.flowEntry?.surface;
      if(caretSurface&&caretSurface.kind!=='body')
        return this._insertSourceAtDocumentCaret(template);
      const at=this._documentCaretInsertionPoint();const cm=this.cm;
      if(at){const prefix=at.ch>0?'\n\n':'',suffix=at.ch>0?'\n':'\n\n';
        cm.operation(()=>{cm.replaceRange(prefix+template+suffix,at,at,'+input');cm.setCursor(cm.posFromIndex(cm.indexFromPos(at)+prefix.length+template.length));});
        cm.focus();return true;}
      this.commitPendingEdits();const end=cm.lastLine(),ch=cm.getLine(end).length;cm.operation(()=>{cm.replaceRange((cm.getValue()?'\n\n':'')+template+'\n',pos(end,ch),pos(end,ch),'+input');cm.setCursor(cm.lastLine(),0);});cm.focus();return true;}
    insertTable(){if(!this.cm||this._readonly||!this._enabled||this.options.allowTables===false||this.depth>=MAX_TABLE_DEPTH)return;this.commitPendingEdits();const cm=this.cm,end=cm.lastLine(),ch=cm.getLine(end).length;cm.operation(()=>{cm.replaceRange((cm.getValue()?'\n\n':'')+'|  |  |\n| --- | --- |\n|  |  |\n',pos(end,ch),pos(end,ch),'+input');cm.setCursor(cm.lastLine(),0);});cm.focus();}
    ownsFocus(node){return !!node&&(this._inlineEdit?.editor?.ownsFocus(node)||this.root?.contains(node)||this._contextPopup?.layer.contains(node)||this._grids.some(g=>g.menu?.contains(node)||g.editing?.component?.ownsFocus?.(node)));}
    commitPendingEdits(){this._verticalGoalX=null;if(this._inlineEdit)this._inlineEdit.finish(true);for(const grid of [...this._grids])if(grid.editing)grid.finish(true,null,false);}
    static renderCell(value,options={},depth=1){
      const lines=normalized(value).split('\n'),structure=documentStructure(lines,{allowTables:depth<MAX_TABLE_DEPTH}),{tables,layouts}=structure;
      const blocks=new Map([...tables,...layouts]);
      return global.FRBMarkdownCore.render(value,{...options,structure,tableBlocks:blocks,renderTable:block=>{if(block.kind)return MarkdownEditor.renderLayout(block,lines,depth);const wrap=document.createElement('span');wrap.className='frb-nested-preview';const grid=new global.FRBTableEditor({model:blockModel(block),previewOnly:true,readOnly:true,disabled:true,renderValue:(v,o)=>MarkdownEditor.renderCell(v,{...o,listSymbols:options.listSymbols},depth+1)});grid.mount(wrap);return wrap;}});
    }
    static renderLayout(block,lines,depth){const wrap=document.createElement('span');wrap.className='frb-layout-widget';wrap.append(global.FRBLayoutCore.render(block,lines,v=>MarkdownEditor.renderCell(v,{},depth)));return wrap;}
    // One local editing session, shared by layout text and rich table source. The parent
    // remains the only owner of the canonical Markdown and its undo history.
    _startInline(host,editor,commit,restore,focus){
      if(this._inlineEdit)this._inlineEdit.finish(true);
      const session={host,editor};this._inlineEdit=session;
      /* Inline-edit session marker on the host: an ancestor layout
       * binding (the box this segment/source editor sits inside)
       * must yield every key to the session -- Shift+Enter in the
       * segment editor is a newline there, not the box's break
       * toggle (2026-12-31). Removed when the session ends. */
      if(host.dataset)host.dataset.frbInlineEdit='true';
      const check=()=>queueMicrotask(()=>{if(this._inlineEdit===session&&!host.contains(document.activeElement)&&!editor?.ownsFocus?.(document.activeElement)&&!this._propertyPopup?.isOpen){try{session.finish(true);}catch{/* invalid JSON remains visible for correction */}}});
      const cleanup=()=>{if(host.dataset)delete host.dataset.frbInlineEdit;document.removeEventListener('focusin',check);host.removeEventListener('focusout',check);host.removeEventListener('keydown',key);for(const n of events)host.removeEventListener(n,stop);};
      const key=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();e.stopPropagation();try{session.finish(e.key!=='Escape');}catch{} }};
      const events=['mousedown','mouseup','dblclick','click','keydown','keyup','keypress','contextmenu','copy','cut','paste'];const stop=e=>e.stopPropagation();
      session.finish=save=>{if(this._inlineEdit!==session)return;let apply;if(save){editor?.commitPendingEdits();apply=commit();}this._inlineEdit=null;cleanup();editor?.destroy();restore();if(apply)apply();};
      session.dispose=()=>{this._inlineEdit=null;cleanup();editor?.destroy();session.onDispose?.();};
      document.addEventListener('focusin',check);host.addEventListener('focusout',check);host.addEventListener('keydown',key);for(const n of events)host.addEventListener(n,stop);
      focus();return session;
    }
    // Bounded source editors grow only by explicit action when content overflows.
    // Expansion is transient UI state, not part of Markdown or undo history.
    _sourceExpansion(input,{frame,controls=frame,placement='floating',notify=()=>{},measure=null,multiline=input.tagName==='TEXTAREA',observe=null}){
      /* One button row per component (2026-12-31): an expansion
       * created without explicit controls inside a component that
       * already has a cluster (Box/Fieldset segment editor, legend,
       * details, ...) joins that cluster as [expand][copy][</>][gear]
       * instead of floating above it at top:-26px while the cluster
       * sits inside the frame at top:3px. The nearest enclosing
       * source object owns the row, so nested frames keep their own.
       * No enclosing cluster keeps the floating fallback. */
      if(placement==='floating'){
        const host=controls.closest?.('.frb-source-object');
        const cluster=host&&[...host.children].find(
          child=>child.classList?.contains('frb-component-controls'));
        if(cluster){controls=cluster;placement='cluster';}
      }
      const cm=this.cm,button=document.createElement('button');button.className='frb-source-expand-'+placement;button.hidden=true;
      let expanded=false,disposed=false,previousStyle=null,previousScroll=null;
      const label=()=>global.FRBMarkdownCore.expandButton(button,expanded);label();
      const overflowing=()=>measure?measure():input.clientWidth>0&&input.clientHeight>0&&(input.scrollWidth>input.clientWidth+1||input.scrollHeight>input.clientHeight+1);
      const refresh=()=>{if(!disposed)button.hidden=!(expanded||overflowing());};
      const restore=()=>{if(!expanded)return;expanded=false;frame.classList.remove('frb-source-expanded');if(previousStyle===null)frame.removeAttribute('style');else frame.setAttribute('style',previousStyle);notify();if(this.cm===cm&&previousScroll)cm.scrollTo(previousScroll.left,previousScroll.top);previousScroll=null;};
      const toggle=e=>{e.preventDefault();e.stopPropagation();if(disposed)return;if(expanded){restore();}else{
          if(!overflowing())return;
          const rect=frame.getBoundingClientRect(),available=Math.max(32,cm.getWrapperElement().clientWidth-44),height=Math.max(160,Math.min(340,Math.floor(cm.getWrapperElement().clientHeight*.6)));
          previousStyle=frame.getAttribute('style');previousScroll=cm.getScrollInfo();expanded=true;frame.classList.add('frb-source-expanded');
          Object.assign(frame.style,{boxSizing:'border-box',width:Math.max(rect.width,available)+'px',maxWidth:'100%',height:Math.max(rect.height,multiline?height:rect.height)+'px'});notify();
        }label();refresh();input.focus({preventScroll:true});};
      button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});button.addEventListener('click',toggle);
      if(placement==='bar'||placement==='cluster')controls.prepend(button);else controls.append(button);
      input.addEventListener('input',refresh);const observer=typeof ResizeObserver==='function'?new ResizeObserver(refresh):null;observer?.observe(input);observer?.observe(frame);if(observe)observer?.observe(observe);global.addEventListener('resize',refresh);refresh();
      return {refresh,dispose:()=>{if(disposed)return;disposed=true;observer?.disconnect();global.removeEventListener('resize',refresh);input.removeEventListener('input',refresh);restore();button.remove();}};
    }
    // All editable box parts use the same click / keyboard entry policy. A click on
    // another part commits the existing session first; a stale target is never applied.
    _bindInlineTarget(node,canEdit,begin,identity){
      node.classList.add('frb-inline-target');node.tabIndex=0;
      node.dataset.frbInlineTarget=String(this._inlineTargetSeq++);node._frbInlineIdentity=identity;
      const start=e=>{if(e.ctrlKey||e.metaKey||e.button>0||e.type==='keydown'&&(e.key!=='Enter'||e.target!==node))return;
        if(this._inlineEdit?.host===node||!canEdit())return;
        e.preventDefault();e.stopPropagation();
        if(this._inlineEdit){const key=node.dataset.frbInlineTarget;try{this._inlineEdit.finish(true);}catch{return;}
          const next=this.root.querySelector('[data-frb-inline-target="'+key+'"]');
          if(next&&next._frbInlineIdentity===identity&&next!==node){next.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:e.clientX||0,clientY:e.clientY||0,button:0}));return;}
          if(!node.isConnected||!canEdit())return;
        }
        begin(e);
      };
      node.addEventListener('mousedown',e=>{if(e.button===0&&!e.ctrlKey&&!e.metaKey&&this._inlineEdit?.host!==node&&canEdit()){e.preventDefault();e.stopPropagation();}});
      node.addEventListener('click',start);node.addEventListener('keydown',start);
    }
    // Plain, scoped editing for HTML fields and diagram text; outer syntax stays owned
    // by the parent. The existing inline transaction owns cancellation/undo/save.
    _inlineTextTarget(node,{value,label,identity,canEdit,apply,render,multiline=false,validate,keepPreview=false,after,frame,onDraft,tryVisual,overlay=false,code=false,sourceExpansion=false,sourceExpansionControls=null,autoGrow=false}){
      if(!canEdit())return;
      node.title='クリック / Enter で編集';
      const begin=e=>{if(!canEdit()||this._inlineEdit)return;
        if(tryVisual?.(e))return;
        this._gridFocusIntent=true;
        // Intrinsic inline-block sizing must not be recalculated from an empty/input child.
        const locks=[];const lock=(el,inline=false)=>{const rect=el.getBoundingClientRect(),style=el.getAttribute('style');locks.push(()=>style===null?el.removeAttribute('style'):el.setAttribute('style',style));Object.assign(el.style,{boxSizing:'border-box',width:rect.width+'px',height:rect.height+'px',maxWidth:'100%'});if(inline)el.style.display='inline-block';return rect;};
        if(frame&&!overlay)lock(frame);const rect=frame&&!overlay?lock(node,getComputedStyle(node).display==='inline'):null;
        const input=document.createElement(multiline?'textarea':'input');input.className='frb-inline-value-input';input.setAttribute('aria-label',label);input.value=value;input.spellcheck=false;input.addEventListener('input',()=>input.removeAttribute('aria-invalid'));
        // Inline-edit session marker: ancestor key handlers that own
        // layout keys (component_layout_manager's capture on the
        // component wrap) must yield every key to this session, so
        // Enter confirms the caption instead of breaking the line
        // (2026-12-29) and arrows edit the text instead of jumping
        // the component boundary.
        input.dataset.frbInlineEdit='true';
        if(multiline){input.rows=Math.max(2,Math.min(9,value.split('\n').length+1));}else input.type='text';
        if(rect){input.classList.add('frb-inline-fixed-input');if(multiline&&node.querySelector('.frb-detail-code'))input.classList.add('frb-inline-code-input');}
        if(overlay){const preview=document.createElement('span');preview.className='frb-inline-overlay-preview';preview.append(...node.childNodes);node.append(preview);input.classList.add('frb-inline-overlay-input');if(code){input.classList.add('frb-inline-code-input');input.wrap='off';}node.classList.add('frb-inline-overlay-active');}else if(!keepPreview)node.replaceChildren();node.append(input);node.classList.add('frb-inline-value-active');
        let draftCleanup;if(onDraft)draftCleanup=onDraft(input);
        // Opt-in: the hidden preview mirror follows the draft, so the frame
        // grows the moment a newline lands instead of only after commit.
        if(autoGrow&&overlay&&multiline){const preview=node.querySelector('.frb-inline-overlay-preview');const sync=()=>{if(preview)preview.textContent=(input.value||' ')+(input.value.endsWith('\n')?' ':'');after?.();};input.addEventListener('input',sync);const prev=draftCleanup;draftCleanup=()=>{input.removeEventListener('input',sync);prev?.();};}
        const expansion=sourceExpansion?this._sourceExpansion(input,{frame:node,controls:sourceExpansionControls||node,placement:sourceExpansionControls?'cluster':'floating',notify:after}):null;
        const session=this._startInline(node,null,()=>{const next=input.value;if(validate&&!validate(next)){input.setAttribute('aria-invalid','true');throw Error('入力形式が不正です');}if(!canEdit()||next===value)return;return ()=>apply(next);},()=>{expansion?.dispose();draftCleanup?.();node.classList.remove('frb-inline-value-active','frb-inline-overlay-active');input.remove();for(const unlock of locks.reverse())unlock();if(!keepPreview)render();after?.();},()=>input.focus({preventScroll:true}));
        session.onDispose=()=>{expansion?.dispose();draftCleanup?.(false);};
        if(!multiline)input.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();ev.stopPropagation();try{session.finish(true);}catch{}}});
        this._gridFocusIntent=false;after?.();
      };
      this._bindInlineTarget(node,canEdit,begin,identity);
    }
    /* Document surface (2026-12-30, Body/Box commonisation): the
     * document caret and prose objects work on object entries, not
     * on a particular parent. An entry carries raw/spec-or-flow,
     * wrap, groupKey (blank-gap consecutive objects), range() and
     * canEdit()/replace() in its surface's source coordinates, and
     * a surface that knows how to list its current entries (they
     * are rebuilt on every repaint, so identity is ordinal), splice
     * its source, notify resize, and leave at the edge. Body (the
     * top-level group marks in this CodeMirror document) and Box
     * (a layout segment string spliced back into the block) are
     * the two surfaces; _openFlowMarkdown, deletion, selection,
     * boundary/vertical movement and the empty-area click are
     * written once against this contract. Since 2026-12-30 the
     * frame surface is every layout frame (box / fieldset); the
     * surface kind names the frame. */
    _bodySurface(){
      if(this._bodySurfaceObj)return this._bodySurfaceObj;
      const surface={kind:'body',
        entries:()=>this._fieldComponentMarks||[],
        replaceRange:(from,to,replacement,origin)=>
          this._replaceDocumentObjectRange(from,to,replacement,origin),
        notify:entry=>{if(entry?.mark?.find())entry.mark.changed();},
        outside:(index,side,outside,keepGoal)=>{
          const entry=surface.entries()[index],cm=this.cm,r=entry?.range();
          if(!r||!cm)return;
          const groupRange=entry.mark?.find()||r;
          const line=outside<0?groupRange.from.line-1:groupRange.to.line+1;
          if(line>=0&&line<cm.lineCount()){cm.setCursor(line,outside<0?cm.getLine(line).length:0);cm.focus();}
          else this._openFlowMarkdown(entry,null,outside<0?'before':DocumentCursorManager.hasBreak(entry)?'after-break':'after','',keepGoal);
        },
        leave:from=>{
          const cm=this.cm;if(!cm)return;
          const line=Math.min(from?.line??0,cm.lastLine?.()??from?.line??0);
          cm.setCursor?.(line,Math.min(from?.ch??0,cm.getLine?.(line)?.length??0));cm.focus?.();
        }};
      this._bodySurfaceObj=surface;return surface;
    }
    /* One mount for a field component entry on any surface: same
     * host read/write/subscribe, settings, caption direct edit,
     * source button, layout manager and document-caret callbacks.
     * The caller only supplies wrap/range/canEdit/replace/surface. */
    _mountFieldComponent(entry,host,readOnly){
      const K=global.FRBFieldRegistry,wrap=entry.wrap,spec=entry.spec,raw=entry.raw;
      const canEdit=()=>entry.canEdit(),replace=next=>entry.replace(next);
      const title=K.get(spec?.type)?.label||'コンポーネント';
      const edit=global.FRBMarkdownCore.sourceButton(document.createElement('button'),title+' の原文');
      entry.edit=edit;edit.disabled=readOnly;
      let controls,notice=entry.error||null,path,value='';
      if(spec){const strategy=K.requireType(spec.type);entry.mode=strategy.layout?.lineMode||SINGLE_LINE;wrap.dataset.lineMode=entry.mode;
        try{path=K.binding(spec);value=host.read(path,strategy.valueKind);if(value===undefined)value=strategy.emptyValue;strategy.validateValue(value,spec);}catch(e){notice=e.message;entry.invalid=true;}
        entry.adapter=K.mount(wrap,{spec,value,readOnly:readOnly||entry.invalid,provider:host.provider,checkValue:host.checkValueFor?.(spec,path),itemDefinition:host.itemDefinitionFor?.(spec,path),formatDefinitions:host.formatDefinitions??null,enumDefinitions:host.enumDefinitions??null,onError:host.onError,
          onChange:v=>{if(canEdit()&&!entry.invalid)host.write(path,v,strategy.valueKind);},
          onSettings:current=>K.settings(current,{readOnly:!canEdit(),itemDefinitions:host.itemDefinitions,apply:next=>{host.check(K.binding(next),strategy.valueKind);replace(K.source(next));},onError:host.onError}),onCaptionEdit:(label,captionPort)=>this._bindCaptionEdit(entry,label,captionPort),sourceButtons:[edit]});
        controls=entry.adapter.controls;
        if(!entry.invalid)entry.unsubscribe=host.subscribe(path,v=>{if(entry.adapter.getValue()!==v)entry.adapter.setValue(v);});
      }else{controls=global.FRBMarkdownCore.componentControls(edit);wrap.append(controls);}
      if(notice){const message=document.createElement('div');message.className='frb-field-error';message.textContent=notice;wrap.append(message);}
      this._bindBlockSource(wrap,edit,{original:raw,canEdit,apply:replace,label:title+' の原文',validate:next=>{try{const parsed=K.parse(next);host.check(K.binding(parsed),K.requireType(parsed.type).valueKind);return true;}catch{return false;}},controls});
      wrap.addEventListener('frb-diagram-resize',()=>entry.surface.notify(entry));
      if(spec&&global.FRBComponentLayoutManager){
        const strategy=K.requireType(spec.type);
        entry.layout=global.FRBComponentLayoutManager.bind(wrap,{spec,commonViewDefs:host.viewDefinitions??null,sizeDefinitions:host.sizeDefinitions??null,defaultSize:strategy.layout?.defaultSize,resizable:strategy.layout?.resizable,readOnly:readOnly||entry.invalid,
          onDocumentBoundary:direction=>this._fieldBoundary(entry,direction),
          onDocumentVertical:(direction,goalX)=>this._fieldVertical(entry,direction,goalX),
          onDocumentText:text=>this._openFlowMarkdown(entry,null,'after',text),
          onResizeLive:()=>entry.surface.notify(entry),
          onLayout:patch=>this._applyFlowLayout(entry,patch)});
        /* Legacy text_after stays visible and migrates on click,
         * on either surface (see _openFlowMarkdown). */
        if(typeof spec.text_after==='string'&&spec.text_after!==''){
          const legacy=document.createElement('div');legacy.className='frb-document-markdown-run frb-document-markdown-legacy';
          legacy.textContent=spec.text_after;legacy.setAttribute('cm-ignore-events','true');
          wrap.parentNode.insertBefore(legacy,wrap.nextSibling);
          legacy.addEventListener('click',e=>{if(!entry.canEdit())return;e.preventDefault();e.stopPropagation();
            const {text_after,break_after,...rest}=spec;
            entry.replace(K.source(rest)+'\n\n'+flowSource(text_after,break_after===true));});
        }
      }
      return entry;
    }
    /* One prose-object binding on any surface: no frame, no
     * settings button; clicking edits it in place through the
     * shared document caret. Width is the common layout bar:
     * no size token is auto width to the row end, a size token
     * (XS..L) fixes it like a control (2026-12-31). */
    _bindFlowEntry(entry){
      const wrap=entry.wrap;
      wrap.className='frb-document-markdown-run';
      wrap.dataset.lineMode=entry.mode;
      const preview=()=>{
        const content=document.createElement('div');content.className='frb-flow-markdown-content';
        content.append(MarkdownEditor.renderCell(entry.text,{listSymbols:this.options.listSymbols},entry.previewDepth??1));
        wrap.replaceChildren(content);
      };
      entry.preview=preview;preview();
      this._bindMarkdownRunLayout(entry);
      /* A blank prose row has no text to select, so a drag that
       * starts on it is an object-row drag from its head boundary
       * (2026-12-31): the caret above the next prose row often
       * stands on this blank row, and dragging down from there
       * selected nothing. A plain click still opens the blank row
       * for editing through the click handler below; only a drag
       * past the threshold converts to object selection. Prose
       * with text keeps its text click/selection untouched. */
      if(entry.text==='')wrap.addEventListener('mousedown',e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||this._readonly||!this._enabled||this._mode!=='live-preview')return;
        if(e.target.closest?.('button,.frb-layout-resize-handle,.frb-component-controls,input,textarea,select'))return;
        if(!entry.canEdit())return;
        this._armObjectDrag({surface:entry.surface||this._bodySurface(),entry,side:'before',x:e.clientX,y:e.clientY});
      });
      wrap.addEventListener('click',e=>{if(!entry.canEdit()||e.target.closest?.('.frb-markdown-editor')!==this.root||e.target.closest?.('button')||e.target.closest?.('.frb-layout-resize-handle'))return;
        e.preventDefault();e.stopPropagation();this._openFlowMarkdown(entry,{x:e.clientX,y:e.clientY});});
      return entry;
    }
    _disposeBoxFieldEntry(entry){
      if(!entry||entry.disposed)return;entry.disposed=true;
      entry.unsubscribe?.();entry.adapter?.destroy();
      const all=this._boxFieldEntries||[],i=all.indexOf(entry);
      if(i>=0)all.splice(i,1);
    }
    /* Frame as a parent (2026-12-30; recursive objects 2026-12-31):
     * a frame interior (box / fieldset) is one document surface
     * (see _bodySurface) whose children are ordinary document
     * objects -- field components, prose objects and child frames
     * (a box inside a box, a box inside a fieldset) alike. A box is
     * a simple object in the same layout flow as a control; the
     * rounded frame border is its only difference. Entries carry
     * interior coordinates and splice back into the layout block,
     * so the shared document caret, typing, arrows, object
     * selection and deletion work between nested boxes exactly as
     * between controls at the top level. Ordinary prose chunks keep
     * the click-to-edit interior editor and separate object groups,
     * like a paragraph between top-level controls. Returns false
     * when the interior holds no object, so plain frame prose keeps
     * the existing static preview exactly. Without a field host,
     * only child frames mount as objects (their width/break needs
     * no host); controls stay static prose, as before. */
    _boxSegmentPreview(node,value,{canEdit,enter,replaceSegment,notify,kind='box'}){
      const host=this.options.fieldComponentHost,K=global.FRBFieldRegistry;
      const nested=this.options.nestedFieldComponents===true;
      if(this._mode==='source'||((this.depth||this.options.compact)&&!nested))return false;
      const segLines=value.split('\n'),structure=documentStructure(segLines,{});
      const layoutBlocks=[...new Set(structure.layouts?.values()||[])];
      const frameItems=layoutBlocks
        .filter(b=>!layoutBlocks.some(o=>o!==b&&b.start>o.start&&b.end<b.end))
        .map(block=>({frame:block.kind,block,
          raw:segLines.slice(block.start,block.end+1).join('\n'),
          size:block.size,breakAfter:block.breakAfter===true,
          borderOff:block.borderOff===true,spec:null,flow:false}));
      const inFrame=item=>frameItems.some(f=>
        item.block.start>f.block.start&&item.block.end<f.block.end);
      const objects=host&&K?[...K.scan(value,structure),...flowRuns(segLines,structure)]
        .filter(item=>!inFrame(item)):[];
      /* Comments mount with or without a field host, like child
       * frames: they need no host, and leaving them to the prose
       * chunk is what showed the marker as literal text. */
      const comments=commentItems(segLines,structure)
        .filter(item=>!inFrame(item));
      const items=[...objects,...comments,...frameItems]
        .sort((a,b)=>a.block.start-b.block.start);
      if(!items.length)return false;
      const readOnly=this._readonly||!this._enabled;
      const container=document.createElement('div');
      container.className=(global.FRBComponentLayoutManager?'frb-layout-flow ':'')+'frb-field-widget-group frb-box-field-group';
      container.dataset.frameKind=kind;
      container.setAttribute('cm-ignore-events','true');
      node.replaceChildren(container);
      const entries=[];
      /* Surface identity is the segment's ordinal among
       * object-bearing frame segments: a repaint rebuilds
       * node/entries, and the caret code re-resolves its entry by
       * ordinal after a source write. */
      this._boxSurfaces??=[];
      const ordinal=node._boxSurfaceOrdinal??this._boxSurfaces.length;
      node._boxSurfaceOrdinal=ordinal;
      const segmentIndex=point=>segLines.slice(0,point.line)
        .reduce((n,line)=>n+line.length+1,0)+point.ch;
      const surface={kind,ordinal,node,currentEntries:entries,
        entries:()=>this._boxSurfaces?.[surface.ordinal]?.currentEntries||[],
        replaceRange:(from,to,replacement)=>{
          if(!canEdit())return false;
          const next=value.slice(0,segmentIndex(from))+replacement+value.slice(segmentIndex(to));
          return next!==value&&replaceSegment(next);
        },
        notify:()=>notify?.(),
        /* The caret does not escape into the frame source lines:
         * at the segment edge it stays on the boundary. */
        outside:(index,side,outside,keepGoal)=>{
          const entry=surface.entries()[index];
          if(entry?.canEdit())this._openFlowMarkdown(entry,null,side,'',keepGoal);
          else node.focus?.();
        },
        leave:()=>node.focus?.()};
      this._boxSurfaces[ordinal]=surface;node._boxSurface=surface;
      this._bindDocumentRowEmptyClick(container,surface);
      const proseChunk=text=>{
        if(!text.trim())return;
        const chunk=document.createElement('div');chunk.className='frb-box-prose';
        chunk.append(MarkdownEditor.renderCell(text,{listSymbols:this.options.listSymbols},this.depth+1));
        container.append(chunk);
        if(canEdit()&&this.depth<MAX_TABLE_DEPTH){
          chunk.title='クリック / Enter で編集';
          this._bindInlineTarget(chunk,canEdit,enter,'frame-prose:'+text);
        }
      };
      const bindSource=(entry,item)=>{
        entry.range=()=>({from:pos(item.block.start,0),
          to:pos(item.block.end,segLines[item.block.end].length)});
        entry.canEdit=()=>canEdit()&&
          segLines.slice(item.block.start,item.block.end+1).join('\n')===entry.raw;
        entry.replace=next=>{
          if(!entry.canEdit()||next===entry.raw)return false;
          const segment=[...segLines.slice(0,item.block.start),...next.split('\n'),
            ...segLines.slice(item.block.end+1)].join('\n');
          return replaceSegment(segment);
        };
        return entry;
      };
      let cursor=0,groupKey={},previous=null;
      for(const item of items){
        proseChunk(segLines.slice(cursor,item.block.start).join('\n'));
        if(previous&&segLines.slice(previous.block.end+1,item.block.start)
            .some(line=>line.trim()))groupKey={};
        previous=item;cursor=item.block.end+1;
        const wrap=document.createElement('div');container.append(wrap);
        if(item.frame){
          /* A child frame is an entry on this surface, rendered by
           * the same _layoutPreview as a top-level box: its interior
           * is the next surface down. No special nested binding. */
          const entry=bindSource({box:item.frame==='box',frame:item.frame,wrap,
            raw:item.raw,spec:null,readOnly,breakAfter:item.breakAfter,
            borderOff:item.borderOff,
            size:item.size,specKey:item.frame+':'+item.raw,surface,groupKey},item);
          entries.push(entry);(node._boxEntries??=[]).push(entry);
          wrap.className='frb-source-object frb-layout-widget '+
            (item.frame==='box'?'frb-box-object':'frb-frame-object');
          this._layoutPreview(item.block,segLines,entry);
          continue;
        }
        if(item.comment){
          const entry=bindSource({comment:true,wrap,raw:item.raw,spec:null,
            readOnly,text:item.text,breakAfter:true,
            specKey:'comment:'+item.raw,surface,groupKey},item);
          entries.push(entry);(node._boxEntries??=[]).push(entry);
          this._bindCommentObject(entry);
          continue;
        }
        if(item.flow){
          const entry=bindSource({flow:true,wrap,raw:item.raw,spec:null,readOnly,
            text:item.text,breakAfter:item.breakAfter,mode:item.mode,size:item.size,
            specKey:null,surface,groupKey,previewDepth:this.depth+1},item);
          entries.push(entry);(node._boxEntries??=[]).push(entry);
          this._bindFlowEntry(entry);
          continue;
        }
        const {raw,spec,error}=item;
        wrap.className='frb-source-object frb-field-widget frb-component-hover-host '+(K.get(spec?.type)?.widgetClass||'');
        wrap.setAttribute('cm-ignore-events','true');wrap.setAttribute('data-frb-editor-enter','true');
        const entry=bindSource({raw,wrap,adapter:null,invalid:!!error,error,spec,readOnly,flow:false,
          specKey:spec?`${spec.dataPath??'$'}|${spec.field??''}|${spec.type??''}`:null,
          surface,groupKey},item);
        entries.push(entry);(node._boxEntries??=[]).push(entry);
        (this._boxFieldEntries??=[]).push(entry);
        this._mountFieldComponent(entry,host,readOnly);
      }
      proseChunk(segLines.slice(cursor).join('\n'));
      const align=()=>global.FRBComponentLayoutManager?.alignDocumentRows?.(container);
      /* Align on insertion and on later size changes, not only on the
       * next frame (2026-12-31): a segment preview is built for every
       * frame in the document, including lines CodeMirror has not
       * rendered yet, so at rAF time the container may still be
       * disconnected and alignDocumentRows measures nothing. When the
       * widget is inserted on scroll, prose beside a captioned control
       * then sat at caption height until a cursor placement aligned
       * it. The Body surface already watches its group this way; the
       * frame segment (Box / Fieldset, any depth) is the same surface
       * and gets the same watcher. Height growth after aligning must
       * reach the parent mark, hence notify on a real size change. */
      node._frbSegmentRowObserver?.disconnect();
      node._frbSegmentRowObserver=null;
      if(global.ResizeObserver){
        let previousWidth=-1,previousHeight=-1;
        const observer=new global.ResizeObserver(records=>{
          const width=records[0]?.contentRect?.width;
          const height=records[0]?.contentRect?.height;
          if(width===previousWidth&&height===previousHeight)return;
          previousWidth=width;previousHeight=height;
          align();
          const cursor=this._inlineEdit;
          if(cursor?.host?.parentNode===container&&cursor.host.classList.contains('frb-flow-caret-overlay'))
            global.FRBComponentLayoutManager?.positionDocumentCaret?.(cursor.host,cursor.flowEntry.wrap,cursor.flowSide);
          if(container.isConnected)notify?.();
        });
        node._frbSegmentRowObserver=observer;
        observer.observe(container);
      }
      if(global.requestAnimationFrame)global.requestAnimationFrame(align);else align();
      notify?.();
      return true;
    }
    /* A frame with a flow entry is a document object in its parent
     * surface's layout flow (2026-12-31): the entry wrap is the
     * layout item, a box's width and break-after are the common
     * layout operation, and the document caret stands before/after
     * it like beside a control -- at the top level and nested
     * alike, because the parent surface hands every child frame
     * here as an entry. Without an entry (a standalone widget in
     * the CodeMirror paint) the same rendering binds the box
     * operation on the widget wrap; only the document-caret ports
     * are absent, since there is no parent surface. */
    /* A frame is a Markdown editor surface too (2026-12-31): its
     * top-right cluster carries the same editor-settings gear as
     * the Body bar. The dialog itself stays owned by the host
     * (markdown_field); the gear hands it a frame-scoped port, so
     * the border toggle in that dialog writes this frame's
     * border-off token only -- never an editor-wide preference
     * that turns every Box off together. */
    _editorSettingsButton(framePort=null){
      if(typeof this.options.onOpenSettings!=='function')return null;
      const button=document.createElement('button');button.type='button';
      button.className='frb-markdown-settings-button';button.textContent='⚙';
      button.title='マークダウンエディターの設定';
      button.setAttribute('aria-label',button.title);
      button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
      button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();
        this.options.onOpenSettings(framePort);});
      return button;
    }
    /* Resolve this frame's current source at dialog-apply time:
     * opening the dialog commits pending edits, which can repaint
     * and rebuild entries, so the captured original may be stale.
     * A flow entry re-resolves by surface ordinal (identity is
     * ordinal across repaints); a standalone frame re-resolves by
     * its ordinal among top-level layout blocks. */
    _frameBorderPort(block,flowEntry,original,replaceWhole,canEdit){
      const surface=flowEntry?.surface||null;
      const index=surface?surface.entries().indexOf(flowEntry):-1;
      let ordinal=-1;
      if(!flowEntry&&this.cm){
        const lines=this.cm.getValue().split('\n');
        const blocks=[...new Set(documentStructure(lines,{}).layouts.values())];
        ordinal=blocks.findIndex(b=>b.start===block.start&&b.kind===block.kind);
      }
      const resolve=()=>{
        if(surface){
          const current=surface.entries()[index];
          if(current?.frame===block.kind&&current.canEdit?.())
            return{raw:current.raw,replace:next=>current.replace(next)};
          if(flowEntry.canEdit())return{raw:flowEntry.raw,replace:replaceWhole};
          return null;
        }
        if(this.cm&&ordinal>=0&&!this._readonly&&this._enabled){
          const lines=this.cm.getValue().split('\n');
          const blocks=[...new Set(documentStructure(lines,{}).layouts.values())];
          const current=blocks[ordinal];
          if(current?.kind===block.kind){
            const raw=lines.slice(current.start,current.end+1).join('\n');
            return{raw,replace:next=>{
              if(next===raw)return false;
              this.cm.replaceRange(next,pos(current.start,0),
                pos(current.end,lines[current.end].length),'frb-frame-border');
              return true;}};
          }
        }
        return canEdit()?{raw:original,replace:replaceWhole}:null;
      };
      return{kind:block.kind,
        border:()=>{
          const current=resolve();
          if(!current)return block.borderOff!==true;
          return global.FRBLayoutCore.parseFrameLine(
            current.raw.split('\n')[0])?.borderOff!==true;},
        setBorder:on=>{
          const current=resolve();if(!current)return false;
          const next=global.FRBLayoutCore.withLayout(current.raw,
            {border_off:on!==true});
          return next!==current.raw&&current.replace(next)!==false;}};
    }
    _layoutPreview(block,lines,flowEntry=null){
      const wrap=flowEntry?flowEntry.wrap:document.createElement('span');
      if(!flowEntry)wrap.className='frb-layout-widget frb-source-object';
      /* Height growth inside a frame (a Box inserted into a Box
       * that already holds controls, 2026-12-31) must reach the
       * CodeMirror mark, or the lines below keep the old height
       * and the document paints overlapped. Field wraps already
       * forward this signal; a frame entry does the same, chaining
       * through each parent surface to the Body mark. Standalone
       * widgets forward in _markWidget instead. */
      if(flowEntry)wrap.addEventListener('frb-diagram-resize',
        ()=>flowEntry.surface?.notify(flowEntry));
      const cm=this.cm;
      const original=lines.slice(block.start,block.end+1).join('\n');const from=pos(block.start,0),to=pos(block.end,lines[block.end].length);
      const canEdit=flowEntry?()=>flowEntry.canEdit()
        :()=>!this._readonly&&this._enabled&&cm.getRange(from,to)===original;
      const replaceWhole=next=>{
        if(flowEntry)return flowEntry.replace(next);
        if(canEdit()&&next!==original)cm.replaceRange(next,from,to,'frb-layout');
        return true;};
      /* One rendering for every frame, at any depth (2026-12-31):
       * the frame node is only the rounded border; its interior is
       * one document surface (_boxSegmentPreview) whose children
       * are controls, prose and child boxes as ordinary objects.
       * There is no nested-box special case: a child box arrives
       * here again as an entry on its parent surface, exactly like
       * a top-level box on the Body surface. Diagram keeps its own
       * rendering (its body is Mermaid source, not a surface). */
      const renderDiagram=(diagram,raw)=>{
        const node=document.createElement('span');node.className='frb-diagram-inline';
        node.append(global.FRBDiagramComponent.render(raw,{legacy:!diagram.fenced}));
        const resize=()=>wrap.dispatchEvent(new Event('frb-diagram-resize'));
        const adapter=global.FRBDiagramComponent,legacy=!diagram.fenced;
        const apply=next=>{const all=lines.slice(block.start,block.end+1);all.splice(diagram.start+1-block.start,diagram.end-diagram.start-1,...next.split('\n'));replaceWhole(all.join('\n'));};
        const labelTargets=()=>adapter.visualLabels(node.querySelector('.frb-layout-diagram'),raw,legacy);
        node.addEventListener('frb-diagram-resize',()=>{if(!canEdit()||this._inlineEdit?.host===node)return;for(const {group} of labelTargets())group.classList.add('frb-diagram-label-editable');});
        const tryVisual=e=>{
          if(e.type!=='click')return false;
          const target=e.target===node?document.elementFromPoint(e.clientX,e.clientY):e.target;
          const targets=labelTargets();let hit=targets.find(({group})=>target&&group.contains(target));if(!hit){const matches=targets.filter(({group})=>{const r=group.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});if(matches.length===1)hit=matches[0];}if(!hit)return false;
          const {group,label}=hit,rect=group.getBoundingClientRect(),hostRect=node.getBoundingClientRect();if(!rect.width||!rect.height)return false;
          this._gridFocusIntent=true;
          const input=document.createElement('input');input.type='text';input.className='frb-inline-value-input frb-diagram-label-input';input.value=label.value;input.spellcheck=false;input.setAttribute('aria-label','ノード名');
          const text=group.querySelector('.nodeLabel text, text, .nodeLabel');const style=getComputedStyle(text||group),textRect=text?.getBoundingClientRect();const height=Math.min(rect.height,Math.max(16,(textRect?.height||parseFloat(style.fontSize)||13)+4));const pad=Math.min(5,rect.width/8);
          Object.assign(input.style,{left:(rect.left-hostRect.left+pad)+'px',top:(rect.top-hostRect.top+(rect.height-height)/2)+'px',width:(rect.width-pad*2)+'px',height:height+'px',fontSize:style.fontSize,fontFamily:style.fontFamily});group.classList.add('frb-diagram-node-active');
          node.append(input);input.addEventListener('input',()=>input.removeAttribute('aria-invalid'));
          const session=this._startInline(node,null,()=>{const next=input.value;if(next===label.value||!canEdit())return;if(!adapter.validVisualLabel(next)){input.setAttribute('aria-invalid','true');throw Error('ノード名の形式が不正です。複雑な構文は原文で編集してください。');}return ()=>apply(raw.slice(0,label.start)+next+raw.slice(label.end));},()=>{input.remove();group.classList.remove('frb-diagram-node-active');resize();},()=>{input.focus({preventScroll:true});input.select();});
          input.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();ev.stopPropagation();try{session.finish(true);}catch{}}});this._gridFocusIntent=false;return true;
        };
        // Diagram backgrounds/unsupported nodes never open a source editor.
        // The explicit block source button is the only definition editor.
        if(canEdit())this._bindInlineTarget(node,canEdit,e=>{tryVisual(e);},'diagram:'+raw);
        return node;
      };
      if(block.kind==='diagram'){
        wrap.append(global.FRBLayoutCore.render(block,lines,
          value=>MarkdownEditor.renderCell(value,{},this.depth),
          legend=>{const label=document.createElement('span');label.className='frb-fieldset-legend';label.textContent=legend.value||' ';return label;},
          renderDiagram));
      }else{
        const node=document.createElement('span');
        node.className='frb-layout-text';
        if(block.kind==='fieldset')node.classList.add('frb-fieldset-body');
        const innerStart=block.legend?block.legend.line+1:block.start+1;
        const rawInterior=lines.slice(innerStart,block.end).join('\n');
        const value=rawInterior.replace(/^\n+|\n+$/g,'');
        /* Splice a rewritten interior back into the frame source.
         * The interior value is trimmed; leading/trailing blank
         * lines of the raw interior are preserved exactly. */
        const replaceSegment=nextValue=>{
          if(!canEdit()||nextValue===value)return false;
          const leading=rawInterior.match(/^\n*/)[0],
            trailing=rawInterior.slice(leading.length).match(/\n*$/)[0];
          const all=original.split('\n');
          all.splice(innerStart-block.start,block.end-innerStart,
            ...(leading+nextValue+trailing).split('\n'));
          return replaceWhole(all.join('\n'))!==false;
        };
        let boxItems=false;
        const disposeInterior=()=>{
          node._frbSegmentRowObserver?.disconnect();
          node._frbSegmentRowObserver=null;
          for(const entry of [...(this._boxFieldEntries||[])])
            if(node.contains?.(entry.wrap))this._disposeBoxFieldEntry(entry);
          node._boxEntries=[];
        };
        const preview=()=>{
          disposeInterior();
          boxItems=this._boxSegmentPreview(node,value,{canEdit,enter,replaceSegment,
            kind:block.kind,notify:()=>wrap.dispatchEvent(new Event('frb-diagram-resize'))});
          if(!boxItems)node.replaceChildren(MarkdownEditor.renderCell(value,{},this.depth));
        };
        const enter=e=>{if(e.type==='keydown'&&(e.key!=='Enter'||e.target!==node))return;if(!canEdit()||this._inlineEdit||e.ctrlKey)return;e.preventDefault();e.stopPropagation();
          this._gridFocusIntent=true;const rect=node.getBoundingClientRect();const oldStyle=node.getAttribute('style');Object.assign(node.style,{boxSizing:'border-box',width:rect.width+'px',height:rect.height+'px',position:'relative'});
          disposeInterior();
          if(node._boxSurface)node._boxSurface.currentEntries=[];
          node.replaceChildren();
          /* The interior editor is a field-component surface, so a
           * pasted or menu-inserted <!--textbox ...--> (or a nested
           * box) becomes a live object inside the frame while
           * editing, exactly as at the top level. fieldComponentBody
           * lets the menu judge a unique field name against the
           * whole document, not only this interior. */
          const boxHost=this.options.fieldComponentHost?{fieldComponentHost:this.options.fieldComponentHost,nestedFieldComponents:true,fieldComponentBody:()=>this._fieldComponentBodyText()}:{};
          const editor=new MarkdownEditor({value,theme:this._theme,compact:true,depth:this.depth+1,label:'レイアウト内の文章',onOpenSettings:this.options.onOpenSettings,...boxHost});editor.mount(node);editor.root.classList.add('frb-layout-fixed-editor');const nestedResize=()=>{editor.resize();wrap.dispatchEvent(new Event('frb-diagram-resize'));};const expansion=this._sourceExpansion(editor.cm.getInputField(),{frame:node,multiline:true,measure:()=>{const x=editor.cm.getScrollInfo();return x.height>x.clientHeight+1||x.width>x.clientWidth+1;},observe:editor.cm.getScrollerElement(),notify:nestedResize});const unsub=editor.on('change',()=>queueMicrotask(expansion.refresh));
          const session=this._startInline(node,editor,()=>{const next=editor.getValue();if(next===value)return;return ()=>replaceSegment(next);},()=>{unsub();expansion.dispose();if(oldStyle===null)node.removeAttribute('style');else node.setAttribute('style',oldStyle);preview();wrap.dispatchEvent(new Event('frb-diagram-resize'));},()=>{editor.resize();editor.focus();if(e.type==='click')editor.cm.setCursor(editor.cm.coordsChar({left:e.clientX,top:e.clientY},'window'));});session.onDispose=()=>{unsub();expansion.dispose();};expansion.refresh();
          this._gridFocusIntent=false;wrap.dispatchEvent(new Event('frb-diagram-resize'));
        };
        preview();
        if(this.depth<MAX_TABLE_DEPTH&&canEdit()){
          node.tabIndex=0;node.title='クリック / Enter で編集';
          if(boxItems){
            /* Objects own their clicks; only the empty surface
             * (and the prose chunks, bound in the preview) opens
             * the interior editor. The empty-area mousedown opens
             * the document caret first, and enter() then yields to
             * that caret session instead of replacing it. */
            node.addEventListener('click',e=>{if(e.target===node||e.target.classList?.contains('frb-box-field-group'))enter(e);});
            node.addEventListener('keydown',enter);
          }else this._bindInlineTarget(node,canEdit,enter,'layout:'+block.kind+':'+value);
        }
        if(block.kind==='fieldset'){
          const field=document.createElement('fieldset');
          field.className='frb-layout-fieldset';
          field.dataset.frameBorder=block.borderOff?'off':'on';
          const legendEl=document.createElement('legend');
          const label=document.createElement('span');
          label.className='frb-fieldset-legend';
          label.textContent=block.legend.value||' ';
          if(canEdit()){label.tabIndex=0;label.title='クリック / Enter でタイトル編集';
            this._inlineTextTarget(label,{value:block.legend.value,label:'枠のタイトル',identity:'legend:'+block.legend.value,canEdit,overlay:true,sourceExpansion:true,validate:v=>!/[<>]/.test(v),render:()=>{label.textContent=block.legend.value||' ';},apply:next=>{const all=original.split('\n');all[block.legend.line-block.start]=block.legend.prefix+next+block.legend.suffix;replaceWhole(all.join('\n'));},after:()=>wrap.dispatchEvent(new Event('frb-diagram-resize'))});}
          legendEl.append(label);field.append(legendEl,node);wrap.append(field);
        }else{const frameNode=global.FRBBoxComponent.render([node]);
          frameNode.dataset.frameBorder=block.borderOff?'off':'on';
          wrap.append(frameNode);}
      }
      if(flowEntry&&block.kind==='box'){
        /* Clicking the frame itself (border / padding, not an object
         * inside it) stands the document caret after the box, like
         * clicking a control frame focuses its value: the box is an
         * object, and Enter there breaks after it. Interior objects
         * and prose chunks keep their own clicks. */
        wrap.addEventListener('click',e=>{
          if(e.target!==wrap&&!e.target.classList?.contains('frb-layout-box'))return;
          if(!flowEntry.canEdit())return;
          e.preventDefault();e.stopPropagation();
          this._openFlowMarkdown(flowEntry,null,
            DocumentCursorManager.hasBreak(flowEntry)?'after-break':'after');
        });
      }
      const edit=document.createElement('button');edit.className='frb-layout-edit';global.FRBMarkdownCore.sourceButton(edit,'部品の原文を編集');edit.disabled=!this._enabled||this._readonly;wrap.append(edit);
      const settings=FRAME_KINDS.includes(block.kind)
        ?this._editorSettingsButton(
          this._frameBorderPort(block,flowEntry,original,replaceWhole,canEdit))
        :null;
      this._bindBlockSource(wrap,edit,{original,canEdit,apply:next=>replaceWhole(next),trailing:settings?[settings]:[]});
      if(block.kind==='box')this._bindBoxLayout(wrap,block,
        patch=>flowEntry?this._applyFlowLayout(flowEntry,patch)
          :replaceWhole(global.FRBLayoutCore.withLayout(original,patch)),
        canEdit,flowEntry);
      if(!flowEntry)this._markWidget(block,lines,wrap);
    }
    /* One width/break binding for a box, on any surface: same layout
     * manager, same bar, same Enter/Delete/drag as a control. The
     * spec handed to the manager is the box's opening-line tokens;
     * persistence is the caller's patch route. Default size FULL is
     * the historical box width, so a token-less box is unchanged. */
    _bindBoxLayout(node,block,onLayout,canEdit,flowEntry=null){
      const manager=global.FRBComponentLayoutManager;if(!manager)return;
      const host=this.options.fieldComponentHost;
      const layout=manager.bind(node,{
        spec:{size:block.size,break_after:block.breakAfter===true},
        sizeDefinitions:host?.sizeDefinitions??null,defaultSize:'FULL',
        resizable:{width:true,height:false},
        readOnly:this._readonly||!this._enabled||!canEdit(),
        onResizeLive:()=>flowEntry?flowEntry.surface.notify(flowEntry)
          :node.dispatchEvent(new Event('frb-diagram-resize')),
        ...(flowEntry?{
          onDocumentBoundary:direction=>this._fieldBoundary(flowEntry,direction),
          onDocumentVertical:(direction,goalX)=>this._fieldVertical(flowEntry,direction,goalX),
          onDocumentText:text=>this._openFlowMarkdown(flowEntry,null,'after',text)}:{}),
        onLayout});
      if(flowEntry)flowEntry.layout=layout;
      return layout;
    }
    _richTableSource(block,lines,wrap,grid){
      if(!this._enabled||this._inlineEdit)return;
      const cm=this.cm,from=pos(block.start,0),to=pos(block.end,lines[block.end].length),original=lines.slice(block.start,block.end+1).join('\n');
      const rect=wrap.getBoundingClientRect();const panel=document.createElement('span');panel.className='frb-grid-source-panel';panel.style.width=rect.width+'px';panel.style.height=rect.height+'px';
      const input=document.createElement('textarea');input.className='frb-grid-source-input';input.setAttribute('aria-label',block.rich?'テーブルのJSON原文':'テーブルのMarkdown原文');input.spellcheck=false;input.readOnly=this._readonly;input.wrap='off';input.value=block.rich?(block.local||lines.slice(block.start,block.end+1)).slice(1,-1).join('\n'):(block.local||lines.slice(block.start,block.end+1)).join('\n');const initial=input.value;
      // Same common cluster as every other component: [expand][copy][book].
      // The book confirms and returns to the table; Esc cancels.
      const bar=document.createElement('span');bar.className='frb-grid-source-bar';
      const accept=global.FRBMarkdownCore.previewButton(document.createElement('button'),'表に戻る（確定）');
      const controls=global.FRBMarkdownCore.componentControls(accept);bar.append(controls);panel.append(bar,input);grid.root.hidden=true;wrap.append(panel);
      this._addSourceCopy(panel,()=>original,controls);
      const resize=()=>wrap.dispatchEvent(new Event('frb-diagram-resize'));const expansion=this._sourceExpansion(input,{frame:panel,controls,placement:'cluster',notify:resize});
      const restore=()=>{expansion.dispose();panel.remove();grid.root.hidden=false;resize();};
      const session=this._startInline(panel,null,()=>{if(input.value===initial)return;try{if(block.rich){if(!validRichTable(JSON.parse(input.value)))throw Error('表の定義が不正です');}else{const ls=input.value.split('\n'),parsed=tableInfo(ls,fenceInfo(ls)).get(0);if(!parsed||parsed.end!==ls.length-1||parsed.rich)throw Error('表の定義が不正です');}}catch{input.setAttribute('aria-invalid','true');input.title='JSONまたは表の定義が不正です';throw Error(input.title);}if(this._readonly||!this._enabled||cm.getRange(from,to)!==original)throw Error('表が変更されました');const text=block.rich?'```frb-table\n'+input.value+'\n```':input.value;return ()=>cm.replaceRange(indentBlock(text,block.sourceIndent||0),from,to,'frb-table');},restore,()=>input.focus({preventScroll:true}));
      session.onDispose=()=>expansion.dispose();accept.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});accept.onclick=()=>{try{session.finish(true);}catch{input.focus({preventScroll:true});}};input.oninput=()=>{input.removeAttribute('aria-invalid');input.title='';};wrap.dispatchEvent(new Event('frb-diagram-resize'));
    }
    // Explicit source is a local overlay, never an uncollapsed CodeMirror block.
    // The preview remains in flow; its measured border box is locked until close.
    _addSourceCopy(wrap,getSource,controls=null){
      const copy=global.FRBMarkdownCore.sourceCopyButton(document.createElement('button'),getSource);if(controls)controls.prepend(copy);else wrap.append(copy);return copy;
    }
    _renderFenceControls(cm,handle,pre){
      const line=cm.getLineNumber(handle),block=this._codeFences.get(line);
      const existing=pre.querySelector(':scope > .frb-fence-controls');
      if(!block||this._mode!=='live-preview'){existing?.remove();delete pre.dataset.frbFence;pre.classList.remove('frb-fence-controls-visible');return;}
      if(existing&&pre.dataset.frbFence===String(block.start)){existing.querySelector('.frb-source-button').disabled=!this._enabled||this._readonly;return;}
      existing?.remove();pre.dataset.frbFence=String(block.start);
      const controls=global.FRBMarkdownCore.componentControls();controls.classList.add('frb-fence-controls');controls.setAttribute('cm-ignore-events','true');controls.setAttribute('cm-not-content','true');controls.contentEditable='false';
      const current=()=>this.cm===cm&&this._mode==='live-preview'?this._codeFences.get(cm.getLineNumber(handle)):null;
      const raw=()=>{const b=current();return b?cm.getRange(pos(b.start,0),pos(b.end,cm.getLine(b.end).length)):null;};
      this._addSourceCopy(controls,raw);
      const edit=global.FRBMarkdownCore.sourceButton(document.createElement('button'),'コードの原文を編集');edit.disabled=!this._enabled||this._readonly;controls.append(edit);
      edit.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});edit.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const b=current();if(!b||!this._enabled||this._readonly)return;cm.setCursor(pos(b.start,0));cm.focus();});
      pre.append(controls);
    }
    _hoverFence(target){
      const pre=target?.closest?.('pre[data-frb-fence]');const own=pre?.closest('.frb-markdown-editor')===this.root;const key=own?pre.dataset.frbFence:null;
      const shown=Array.from(this.root.querySelectorAll('pre.frb-fence-controls-visible')).find(p=>p.closest('.frb-markdown-editor')===this.root);if(shown?.dataset.frbFence===key&&shown.isConnected)return;
      shown?.classList.remove('frb-fence-controls-visible');if(!own)return;
      const top=this.cm.getScrollerElement().getBoundingClientRect().top;
      const first=Array.from(this.root.querySelectorAll('pre[data-frb-fence]')).find(p=>p.closest('.frb-markdown-editor')===this.root&&p.dataset.frbFence===key&&p.getBoundingClientRect().top>=top-1);
      (first||pre).classList.add('frb-fence-controls-visible');
    }
    _bindBlockSource(wrap,edit,{original,canEdit,apply,label='部品のMarkdown原文',readOnly=false,validate,controls=null,trailing=[]}){
      const cm=this.cm;
      // One cluster for every bounded-source component, as confirmed on the
      // comment component: [expand][copy][source/preview][gear]. Callers
      // that already built a cluster (comment) pass it in; everyone else
      // gets one here and their edit button moves into it.
      if(!controls){controls=global.FRBMarkdownCore.componentControls(edit,...trailing);wrap.append(controls);}
      this._addSourceCopy(wrap,()=>wrap.isConnected?original:null,controls);
      const stop=e=>{e.preventDefault();e.stopPropagation();};
      edit.addEventListener('mousedown',stop);
      edit.addEventListener('click',e=>{stop(e);
        if(this._inlineEdit?.host===wrap){try{this._inlineEdit.finish(true);}catch{}return;}
        if(!canEdit())return;
        if(this._inlineEdit){try{this._inlineEdit.finish(true);}catch{return;}if(!canEdit()||!wrap.isConnected)return;}
        this._gridFocusIntent=true;
        const rect=wrap.getBoundingClientRect(),style=wrap.getAttribute('style'),scroll=cm.getScrollInfo();
        Object.assign(wrap.style,{boxSizing:'border-box',width:rect.width+'px',height:rect.height+'px',maxWidth:'100%'});
        const input=document.createElement('textarea');input.className='frb-bounded-source-input'+(wrap.classList.contains('frb-managed-image')?' frb-image-source-input':'');input.value=original;input.wrap=wrap.classList.contains('frb-managed-image')?'soft':'off';input.spellcheck=false;input.readOnly=readOnly;input.setAttribute('aria-label',label);
        const oldLabel=edit.getAttribute('aria-label'),oldTitle=edit.title;
        // In source state the toggle shows the preview (book) icon: it now
        // means "return to rendered display", same as the document bar.
        global.FRBMarkdownCore.previewButton(edit,'プレビュー表示に戻る（確定）');edit.classList.add('frb-source-button');
        wrap.classList.add('frb-bounded-source-open');if(wrap.classList.contains('frb-managed-image'))wrap.classList.add('frb-image-source-open');wrap.classList.toggle('frb-bounded-source-short',rect.height<40);wrap.append(input);
        const notify=()=>wrap.dispatchEvent(new Event('frb-diagram-resize'));
        const expansion=this._sourceExpansion(input,{frame:wrap,controls,placement:'cluster',notify});
        let restored=false;
        const restore=()=>{if(restored)return;restored=true;expansion.dispose();input.remove();wrap.classList.remove('frb-bounded-source-open','frb-bounded-source-short','frb-image-source-open');if(style===null)wrap.removeAttribute('style');else wrap.setAttribute('style',style);global.FRBMarkdownCore.sourceButton(edit,oldLabel||'原文を編集');edit.classList.remove('frb-preview-button');edit.title=oldTitle;notify();if(this.cm===cm)cm.scrollTo(scroll.left,scroll.top);};
        try{const session=this._startInline(wrap,null,()=>{const next=input.value;if(readOnly||next===original)return;if(!canEdit())throw Error('部品が変更されました');if(validate&&!validate(next)){input.setAttribute('aria-invalid','true');throw Error('原文の形式が不正です');}return ()=>apply(next);},restore,()=>input.focus({preventScroll:true}));session.onDispose=restore;input.addEventListener('input',()=>input.removeAttribute('aria-invalid'));notify();}finally{this._gridFocusIntent=false;}
      });
    }
    _markWidget(block,lines,wrap){
      // Every composite widget is atomic until an explicit source command.
      // CodeMirror must not reveal tags merely because a margin was clicked.
      wrap.dataset.frbBlockStart=block.start;wrap.addEventListener('mousedown',e=>{if(e.target===wrap){e.preventDefault();e.stopPropagation();}});
      const mark=this.cm.markText(pos(block.start,0),pos(block.end,lines[block.end].length),{replacedWith:wrap,clearOnEnter:false,...(block.properties?{inclusiveLeft:true}:{})});this._marks.push(mark);this._findWidgets.push({block,wrap,mark,raw:lines.slice(block.start,block.end+1).join('\n')});wrap.addEventListener('frb-diagram-resize',()=>{if(mark.find())mark.changed();});
    }

    _templateProperties(){return {...this.options.template?.getHostProperties?.(),...(this.options.template?.getProperties?.()||global.FRBVariableResolver?.properties(this.getValue())||{})};}
    _templateVars(props=this._templateProperties()){return {...this.options.template?.config.variables,...this.options.template?.config.image_roots,...props};}
    _resolveTemplate(text,strict=false,props){return global.FRBVariableResolver.resolve(text,this._templateVars(props),{strict});}
    async _pasteImage(blob,selection){
      const cm=this.cm,host=this.options.template;if(!cm||!host||this.depth!==0||this._readonly||!this._enabled)return;
      if(this._imagePending){host.onError?.("画像を収録中です。完了後にもう一度貼り付けてください。");return;}
      const fail=e=>host.onError?.(String(e.message||e));this._imagePending=true;
      try{
        const original=cm.getValue(),header=global.FRBDocumentProperties.parse(original),props=this._templateProperties(),added={};
        if(original.startsWith('---\n')&&!header)throw Error('プロパティの定義を確認してください');
        const zenn=!!host.config.zenn_image_root;
        const modeEntries=header?.properties.filter(p=>p.key==='image_storage_mode')||[];
        if(!zenn&&modeEntries.length&&(modeEntries.length!==1||!modeEntries[0].editable||typeof modeEntries[0].value!=='string'))throw Error('image_storage_mode の定義が不正です');
        // Preserve documents using the old implicit folder mode (storage ID).
        // New/unconfigured documents use content-addressed storage by default.
        const mode=zenn?'hash':(props.image_storage_mode||(props.image_storage_id?'folder':'hash'));
        if(!['folder','hash'].includes(mode))throw Error('image_storage_mode が不正です');
        if(!zenn&&!props.image_storage_mode&&mode==='hash')added.image_storage_mode=mode;
        for(const key of zenn?[]:mode==='hash'?['image_root']:['image_root','image_storage_id']){
          const entries=header?.properties.filter(p=>p.key===key)||[];
          if(entries.length&&(!entries[0].editable||typeof entries[0].value!=='string'||entries.length!==1))throw Error(key+' の定義が不正です');
          if(!props[key]){
            if(key==='image_root'){if(!host.config.default_image_root)throw Error('画像ルートを設定してください');added[key]='%'+host.config.default_image_root+'%';}
            else {const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');added[key]=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');}
          }
        }
        if(Object.keys(added).length&&header&&!header.canAdd)throw Error('プロパティを安全に追加できません');
        const from=selection?.from||cm.getCursor('from'),to=selection?.to||cm.getCursor('to');
        if(header&&from.line<=header.end&&!(from.line===header.end&&to.line===header.end&&from.ch===3&&to.ch===3&&header.end===cm.lastLine()))throw Error('本文の位置に画像を貼り付けてください');
        const vars={...props,...added},root=zenn?host.config.zenn_image_root:this._resolveTemplate('%image_root%',true,vars).value,storage=mode==='hash'?'':global.FRBVariableResolver.storageName(vars.image_storage_id,this._templateVars(vars));
        if(!blob.size||blob.size>30*1024*1024)throw Error('画像サイズが上限を超えています');
        const url=URL.createObjectURL(blob);let data;
        try{const image=new Image();image.src=url;await image.decode();if(image.width*image.height>40000000||!image.width||!image.height)throw Error('画像の画素数が上限を超えています');const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);data=canvas.toDataURL('image/png').split(',')[1];}finally{URL.revokeObjectURL(url);}
        if(this.cm!==cm||cm.getValue()!==original||this._readonly||!this._enabled)throw Error('編集中の文書が変わりました。再度貼り付けてください');
        const {name,relative}=await host.request('/api/images/store',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({root,storage,data,mode,...(zenn?{zenn:true}:{})})});
        if(this.cm!==cm||cm.getValue()!==original||this._readonly||!this._enabled)throw Error('画像は収録済みですが本文が変わったためリンクを挿入しませんでした');
        // Apply header and link in a single undoable operation, without resetting history.
        const a=cm.indexFromPos(from),b=cm.indexFromPos(to),line='![画像]('+(zenn?'/images/':'%image_root%/')+(mode==='hash'?relative:'%image_storage_id%/'+name)+')';
        let prefix='',oldLength=0;
        if(Object.keys(added).length){
          if(header){const lines=header.lines.slice();for(const [key,value] of Object.entries(added)){const entry=header.properties.find(p=>p.key===key);if(entry)lines[entry.line]=key+': '+JSON.stringify(value);else lines.splice(lines.length-1,0,key+': '+JSON.stringify(value));}prefix=lines.join('\n');oldLength=header.lines.join('\n').length;}
          else prefix='---\n'+Object.entries(added).map(([k,v])=>k+': '+JSON.stringify(v)).join('\n')+'\n---\n\n';
        }
        cm.operation(()=>{let shift=0;if(prefix){cm.replaceRange(prefix,pos(0,0),cm.posFromIndex(oldLength),'frb-properties');shift=prefix.length-oldLength;}
          const at=cm.posFromIndex(a+shift),end=cm.posFromIndex(b+shift),headerOnly=header&&from.line===header.end&&header.end===original.split('\n').length-1;const insert=(headerOnly?'\n\n':at.ch>0?'\n':'')+line+'\n';cm.replaceRange(insert,at,end,'frb-properties');cm.setCursor(cm.posFromIndex(a+shift+insert.length),{scroll:false});});
        // Move the caret to the next line so the image immediately becomes visible.
      }catch(e){fail(e);}finally{this._imagePending=false;}
    }
    // The Markdown title carries an optional Forger width, so sizing travels
    // with the link (including copy, undo and reload), not with the PNG.
    // The preview remains in flow while the raw token is edited over it.
    _variablePreview(i,from,to,raw){
      const cm=this.cm,a=pos(i,from),b=pos(i,to),resolved=this._resolveTemplate(raw),widget=document.createElement('span');
      widget.className='frb-variable-value frb-source-object'+(resolved.errors.length?' frb-variable-warning':'');
      const render=()=>{widget.textContent=resolved.value||'\u00a0';};render();
      const mark=cm.markText(a,b,{replacedWith:widget,clearOnEnter:false});this._marks.push(mark);
      const range=()=>{const r=mark.find();return this.cm===cm&&r&&cm.getRange(r.from,r.to)===raw?r:null;};
      const canEdit=()=>!this._readonly&&this._enabled&&!!range();
      this._inlineTextTarget(widget,{value:raw,label:'変数のMarkdown原文',identity:'variable:'+raw,canEdit,overlay:true,sourceExpansion:true,after:()=>{if(mark.find())mark.changed();},render,apply:next=>{const r=range();if(r)cm.replaceRange(next,r.from,r.to,'frb-variable');}});
      widget.title=resolved.errors.join('\n')||raw+' — クリック / Enter で原文編集';
    }
    getDocumentLayout(){return this._layoutStore?.snapshot();}
    _layoutFormat(kind,from,to,raw){return this._layoutStore?.get(kind,this.cm.indexFromPos(from),this.cm.indexFromPos(to),raw)||null;}
    _writeLayout(kind,from,to,raw,format){
      if(!this._layoutStore||this._readonly||!this._enabled||this.cm.getRange(from,to)!==raw)return false;
      const before=this._layoutFormat(kind,from,to,raw)||{};
      if(JSON.stringify(before)===JSON.stringify(format))return false;
      // Identity replacement keeps the exact Markdown bytes but registers a
      // normal CM history event. Its generation is the layout undo/redo key.
      this._pendingLayout={kind,format,origin:'frb-document-layout'};
      this.cm.replaceRange(raw,from,to,'frb-document-layout');return true;
    }
    _rememberLayout(generation){
      if(!this._layoutHistory)return;
      this._layoutHistory.delete(generation);this._layoutHistory.set(generation,this.getDocumentLayout());
      while(this._layoutHistory.size>64)this._layoutHistory.delete(this._layoutHistory.keys().next().value);
    }
    _trackLayout(changes){
      if(!this._layoutStore)return;
      const newText=this.cm.getValue('\n'),generation=this.cm.changeGeneration(),historyChange=changes.some(c=>c.origin==='undo'||c.origin==='redo'),remembered=historyChange?this._layoutHistory.get(generation):null;
      if(remembered){
        this._rememberLayout(this._layoutGen);
        this._layoutStore=new global.FRBDocumentLayout.Store(remembered,newText);this._layoutText=newText;this._layoutGen=generation;this._clearImagePaint();return;
      }
      if(!this._layoutStore.data.entries.length&&!this._pendingLayout&&!this._layoutHistory.size){this._layoutText=newText;this._layoutGen=generation;return;}
      this._rememberLayout(this._layoutGen);
      let text=this._layoutText;
      // CodeMirror change ranges are in the coordinate space before each change.
      const offset=(p)=>{let i=0;for(let line=0;line<p.line;line++){const n=text.indexOf('\n',i);if(n<0)return text.length;i=n+1;}return i+p.ch;};
      for(const change of changes){
        const start=offset(change.from),end=offset(change.to),replacement=change.text.join('\n');
        const pending=this._pendingLayout;this._pendingLayout=null;
        this._layoutStore.change(start,end,replacement,pending&&pending.origin===change.origin?pending:null,text);
        text=text.slice(0,start)+replacement+text.slice(end);
        if(pending?.kind==='image'&&change.origin==='frb-document-layout')this._clearImagePaint();
      }
      this._layoutText=text;this._layoutGen=generation;this._rememberLayout(generation);
    }
    _applyImageLayout(span,img,format,legacyWidth){
      const width=format?.width||(legacyWidth?legacyWidth+'px':'');
      span.style.width=width;span.classList.toggle('frb-image-sized',!!width);
      if(format?.align){span.dataset.imageAlign=format.align;}else delete span.dataset.imageAlign;
      if(format?.align&&!width&&img.naturalWidth)span.style.width=img.naturalWidth+'px';
    }
    _imageLayoutDialog(format,apply){
      const L=global.FRBDocumentLayout;
      L.dialog('画像のサイズ・配置',[{key:'width',label:'表示幅（px または %）',value:format?.width,placeholder:'自動（例: 400px / 60%）',validate:L.width},{key:'align',label:'画像の配置',value:format?.align,options:L.alignmentOptions}],values=>apply(Object.fromEntries(Object.entries(values).filter(([,v])=>v))));
    }
    _imageWidth(title){const m=/(?:^| )frb-width=(\d+)$/.exec(title||'');const n=Number(m?.[1]);return Number.isInteger(n)&&n>=32&&n<=10000?n:null;}
    _imageSourceToken(raw){const t=inlineTokens(raw,0)[0];return !/[\r\n]/.test(raw)&&raw.startsWith('![')&&t?.cls==='link'&&t.from===1&&t.to===raw.length?t:null;}
    _imageWithWidth(raw,width){const t=this._imageSourceToken(raw);if(!t)return raw;const title=(t.title||'').replace(/(?:^| )frb-width=\d+$/,'').trimEnd();return raw.slice(0,t.bodyTo+2)+t.url+' "'+(title?title+' ':'')+'frb-width='+width+'")';}
    _clearImagePaint(){for(const entry of this._imageMarks){entry.cancelDrag?.();entry.mark.clear();}this._imageMarks=[];}
    _imageContext(){
      const state=[this._readonly,this._enabled];
      try{const props=this._templateProperties(),root=this._resolveTemplate('%image_root%',true,props).value,storage=global.FRBVariableResolver.storageName(props.image_storage_id,this._templateVars(props));return {root,storage,key:JSON.stringify([root,storage,...state])};}
      catch(e){return {error:e.message,key:JSON.stringify(['error',e.message,...state])};}
    }
    _imageInlineStart(s){
      let m=/^( {0,3})(#{1,6})([ \t]+)(?=\S)/.exec(s)||/^(\s*)(>)([ \t]?)/.exec(s);
      if(m)return m[0].length;
      m=listMarker(s);if(!m)return 0;
      const start=m[0].length,task=/^\[([ xX])\](?:[ \t]+|$)/.exec(s.slice(start));return start+(task?.[0].length||0);
    }
    _managedImage(raw,t,from,to,context){
      const m=/^%image_root%\/%image_storage_id%\/([^/]+\.png)$/i.exec(t.url);const managed=!!m&&!!this.options.template;
      const cm=this.cm,host=this.options.template,span=document.createElement('span');span.className='frb-managed-image frb-source-object';
      const originalWidth=this._imageWidth(t.title);let format=this._layoutFormat('image',from,to,raw);if(originalWidth)span.style.width=originalWidth+'px';
      const img=document.createElement('img');img.alt=raw.slice(t.bodyFrom,t.bodyTo);img.draggable=false;span.append(img);
      const entry={raw,span,mark:null,cancelDrag:null,contextKey:context.key};
      const range=()=>{const r=entry.mark?.find();return this.cm===cm&&r&&cm.getRange(r.from,r.to)===raw?r:null;};
      const canEdit=()=>!this._readonly&&this._enabled&&!!range();
      const changed=()=>{span.classList.toggle('frb-image-compact-controls',span.getBoundingClientRect().height<40);if(entry.mark?.find())entry.mark.changed();};
      const update=next=>{const r=range();if(!r||!canEdit())return;if(format)this._pendingLayout={kind:'image',format,origin:'frb-image'};cm.replaceRange(next,r.from,r.to,'frb-image');};
      const applyFormat=next=>{const r=range();if(!r||!canEdit()||!this._writeLayout('image',r.from,r.to,raw,next))return;format=next;this._applyImageLayout(span,img,format,originalWidth);changed();};
      let gear=null;if(this._layoutStore){span.dataset.documentLayout='true';const button=document.createElement('button');gear=button;button.type='button';button.className='frb-image-format-toggle';button.title='画像のサイズ・配置';button.setAttribute('aria-label',button.title);button.textContent='⚙';button.disabled=!this._enabled||this._readonly;const open=()=>{if(canEdit()&&!this._inlineEdit)this._imageLayoutDialog(format||{width:originalWidth?originalWidth+'px':''},applyFormat);};
        button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open();});
        span.addEventListener('contextmenu',e=>{if(!canEdit()||this._inlineEdit||e.target.closest('textarea'))return;e.preventDefault();e.stopPropagation();open();});
      }
      const edit=document.createElement('button');global.FRBMarkdownCore.sourceButton(edit,'画像の原文を編集');edit.classList.add('frb-image-source-toggle');edit.disabled=!this._enabled||this._readonly;span.append(edit);
      const grip=document.createElement('span');grip.className='frb-image-resize-handle';grip.setAttribute('aria-label','画像サイズを変更');grip.title='ドラッグで画像サイズを変更';grip.hidden=!this._enabled||this._readonly;span.append(grip);
      const stop=e=>{e.preventDefault();e.stopPropagation();};
      this._bindBlockSource(span,edit,{original:raw,canEdit,apply:update,label:'画像のMarkdown原文',validate:next=>!!this._imageSourceToken(next),trailing:gear?[gear]:[]});
      // Only the handle changes geometry. Source mode leaves the image in flow,
      // invisible underneath an absolutely positioned, scrollable textarea.
      grip.addEventListener('pointerdown',e=>{if(e.button!==0||!canEdit()||!img.naturalWidth||this._inlineEdit)return;stop(e);this._clickRestore=null;
        const start=span.getBoundingClientRect().width,x=e.clientX,old=span.style.width,id=e.pointerId;let width=start,moved=false;
        const maximum=Math.max(32,Math.min(10000,cm.getWrapperElement().clientWidth-40));
        const move=ev=>{if(ev.pointerId!==id)return;stop(ev);if(Math.abs(ev.clientX-x)<2&&!moved)return;moved=true;width=Math.round(Math.max(32,Math.min(maximum,start+(ev.clientX-x)*(format?.align==='right'?-1:format?.align==='center'?2:1))));span.style.width=width+'px';span.classList.add('frb-image-resizing','frb-image-sized');changed();};
        const finish=(ev,save)=>{if(ev&&ev.pointerId!==id)return;if(ev)stop(ev);grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',up);grip.removeEventListener('pointercancel',cancel);grip.removeEventListener('lostpointercapture',cancel);global.removeEventListener('blur',blur);entry.cancelDrag=null;span.classList.remove('frb-image-resizing');try{if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);}catch{}if(save&&moved&&canEdit()){if(this._layoutStore)applyFormat({...format,width:width+'px'});else update(this._imageWithWidth(raw,width));}else{span.style.width=old;this._applyImageLayout(span,img,format,originalWidth);changed();}};
        const up=ev=>finish(ev,true),cancel=ev=>finish(ev,false),blur=()=>finish(null,false);entry.cancelDrag=blur;
        grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up);grip.addEventListener('pointercancel',cancel);grip.addEventListener('lostpointercapture',cancel);global.addEventListener('blur',blur);grip.setPointerCapture(id);
      });
      this._applyImageLayout(span,img,format,originalWidth);
      span.addEventListener('mousedown',e=>{if(e.target===span||e.target===img)stop(e);});
      const error=message=>{span.classList.add('frb-variable-warning');img.hidden=true;let label=span.querySelector('.frb-image-error');if(!label){label=document.createElement('span');label.className='frb-image-error';span.prepend(label);}label.textContent='画像を表示できません';label.title=String(message);changed();};
      img.onload=()=>{this._applyImageLayout(span,img,format,originalWidth);changed();};img.onerror=()=>error('画像読み込みエラー');
      try{
        if(managed){if(context.error)throw Error(context.error);const {root,storage}=context,name=m[1],key=JSON.stringify([root,storage,name]);
          const cache=host.imageCache??=new Map();let promise=cache.get(key);if(!promise){promise=host.request('/api/images/read?'+new URLSearchParams({root,storage,name})).then(r=>r.data);cache.set(key,promise);promise.catch(()=>cache.delete(key));if(cache.size>48)cache.delete(cache.keys().next().value);}promise.then(data=>{if(entry.mark?.find())img.src=data;}).catch(e=>error(e.message||e));
        }else{
          const url=host?this._resolveTemplate(t.url).value:t.url;
          if(/^https?:\/\//i.test(url)){const u=new URL(url);if(u.username||u.password)throw Error('認証情報付きURLは使用できません');img.referrerPolicy='no-referrer';img.src=u.href;}
          else if(/^data:image\/(?:png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(url))img.src=url;
          else if(host){if(/^[a-z][a-z0-9+.-]*:/i.test(url)&&!(/^file:\/\/\//i.test(url)||/^[a-z]:[\\/]/i.test(url)))throw Error('未対応の画像URLです');host.request('/api/images/reference?'+new URLSearchParams({path:url})).then(r=>{if(entry.mark?.find())img.src=r.data;}).catch(e=>error(e.message||e));}
          else {if(/^[a-z][a-z0-9+.-]*:/i.test(url)||/^\/\//.test(url))throw Error('未対応の画像URLです');img.src=url;}
        }
      }catch(e){error(e.message||e);}
      entry.mark=cm.markText(from,to,{replacedWith:span,clearOnEnter:false});this._imageMarks.push(entry);span.addEventListener('frb-diagram-resize',()=>{if(entry.mark?.find())entry.mark.changed();});return entry;
    }
    getValue() {
      if (!this.cm) return this._raw;
      const s=this.cm.getValue('\n');
      if(s===normalized(this._raw)) return this._raw;
      // Preserve uniform CRLF or CR on edits; mixed endings normalize to LF on edits.
      const ends=this._raw.match(/\r\n|\r|\n/g)||[];
      return ends.length && ends.every(x=>x===ends[0]) && ends[0]!=='\n' ? s.replace(/\n/g,ends[0]):s;
    }
    exportStandardMarkdown(){return exportStandardMarkdown(this.getValue());}
    _finishTextGesture(g,completed){
      const cm=this.cm;if(!cm||this._textGesture!==g)return;
      this._textGesture=null;
      const click=completed&&g.single&&!g.dragged&&cm.getValue()===g.raw&&this._mode==='live-preview';
      if(click){
        // A plain click always ends with a single caret at the original hit.
        // Never use somethingSelected() to decide whether this was a drag.
        cm.setCursor(g.line,g.ch,{scroll:false});
      }
      this._paint();
      if(click){
        // CM updates widget heights on the next paint; synchronous coordinates
        // can still refer to the old layout. Never override later user input.
        this._clickRestore=g;const caret=cm.getCursor();
        const restore=()=>{if(this.cm!==cm||this._clickRestore!==g||cm.getValue()!==g.raw||cm.somethingSelected()||cm.getCursor().line!==caret.line||cm.getCursor().ch!==caret.ch)return false;
          const delta=cm.charCoords(pos(g.line,0),'window').top-g.top;
          if(Math.abs(delta)>2)cm.scrollTo(null,cm.getScrollInfo().top+delta);return true;};
        requestAnimationFrame(()=>{if(restore())requestAnimationFrame(()=>{restore();if(this._clickRestore===g)this._clickRestore=null;});});
      }
    }
    addDocumentProperties(){
      if(!this.cm||this.depth!==0||this.cm.getOption('readOnly')||!this._enabled||global.FRBDocumentProperties.parse(this.getValue()))return false;
      this.commitPendingEdits();if(global.FRBDocumentProperties.parse(this.getValue()))return false;
      this._propertiesCollapsed=false;this.options.onPropertiesFold?.(false);
      this.cm.replaceRange('---\n---\n\n',pos(0,0),pos(0,0),'frb-properties');
      this._dirtyPaint=true;this._paint();this.cm.scrollTo(null,0);return true;
    }
    getDocumentProperties(){return Object.fromEntries((global.FRBDocumentProperties.parse(this.getValue())?.properties||[]).filter(p=>p.editable).map(p=>[p.key,p.value]));}
    updateDocumentProperties(values){
      this.commitPendingEdits();const raw=this.getValue(),header=global.FRBDocumentProperties.parse(raw);
      const next=global.FRBDocumentProperties.update(raw,values);
      if(next===header.lines.join('\n'))return;
      if(!this.cm)throw Error('文書が開かれていません');
      // Same CodeMirror change event and undo history as manual property editing.
      this.cm.replaceRange(next,pos(0,0),pos(header.end,header.lines.at(-1).length),'frb-properties');
    }
    setValue(value) {
      if(typeof value!=='string') throw new TypeError('Markdown value must be string');
      if(this.options.fieldComponentHost&&!this.depth&&!this.options.compact)value=migrateFlowText(value);
      this._raw=value;this._clickRestore=null;this._textGesture=null;this._detailsState.clear(); if(!this.cm)return;this._inlineEdit?.dispose();
      // Replacing the document invalidates widget DOM selections. Release them before CM snapshots old nodes.
      for(const grid of this._grids)grid.cancelEdit();
      const active=document.activeElement;
      if(active&&this.root.contains(active)&&active!==this.cm.getInputField())active.blur();
      const selection=global.getSelection?.();if(selection?.anchorNode&&this.root.contains(selection.anchorNode)&&!this.cm.hasFocus())selection.removeAllRanges();
      this._silent=true;
      try {this.cm.setValue(normalized(value));this.cm.clearHistory();if(this._layoutStore){this._layoutHistory.clear();this._layoutGen=this.cm.changeGeneration();}this._dirtyPaint=true;this._paint();}
      finally {this._silent=false;}
    }
    setReadOnly(value){if(value)this.commitPendingEdits();this._readonly=Boolean(value);this._applyState();}
    setEnabled(value){this._enabled=Boolean(value);this._applyState();}
    _applyState(){if(!this.cm)return;this.cm.setOption('readOnly',!this._enabled?'nocursor':this._readonly);this.root.classList.toggle('frb-disabled',!this._enabled);for(const p of this.root.querySelectorAll('.frb-component-picker'))p.disabled=this._readonly||!this._enabled;this._dirtyPaint=true;this._paint();}
    focus(){if(this._enabled)this.cm?.focus();}
    blur(){this.cm?.getInputField().blur();}
    resize(){this.cm?.refresh();if(this._findBar&&!this._findBar.hidden)this._revealFind(false);}
    setListSymbols(symbols){this.commitPendingEdits();this.options.listSymbols=Array.isArray(symbols)?symbols.slice():undefined;this._dirtyPaint=true;this._paint();}
    /* Frame border on/off is per frame (border-off token on the
     * opening line, written through _frameBorderPort); there is no
     * editor-wide border preference. */
    setTheme(theme){const changed=this._theme!==theme;this._theme=theme;if(this.root){this.root.dataset.theme=theme;if(changed)global.FRBDiagramComponent?.refreshTheme(this.root,theme);}this._inlineEdit?.editor?.setTheme?.(theme);for(const grid of this._grids)grid.editing?.component?.setTheme?.(theme);}
    commentCount(){return this._commentCount;}
    setCommentsVisible(visible){const next=!!visible;if(next===this._commentsVisible)return;this._commentsVisible=next;this._dirtyPaint=true;this._paint();}
    _syncCommentCount(count){if(count===this._commentCount)return;this._commentCount=count;this._emit('comments',count);}
    setMode(mode){this._clickRestore=null;this._textGesture=null;this.commitPendingEdits();if(!['source','live-preview'].includes(mode))throw new Error('Unknown mode');this._mode=mode;
      if(mode==='live-preview'&&this.options.fieldComponentHost&&!this.depth&&!this._readonly){
        const cm=this.cm,patches=flowMigrationPatches(cm.getValue());
        if(patches.length)cm.operation(()=>{for(const {start,end,replacement} of patches)cm.replaceRange(replacement,cm.posFromIndex(start),cm.posFromIndex(end),'frb-markdown-flow-migration');});
      }
      this._dirtyPaint=true;this._paint();}
    on(event,handler){if(!this._events.has(event))this._events.set(event,new Set());this._events.get(event).add(handler);return ()=>this.off(event,handler);}
    off(event,handler){this._events.get(event)?.delete(handler);}
    _emit(event,value){for(const fn of this._events.get(event)||[])fn(value);}
    destroy(){if(this.cm){this._inlineEdit?.dispose();document.removeEventListener('mousemove',this._textMove,true);document.removeEventListener('mouseup',this._textUp,true);global.removeEventListener('blur',this._textWindowBlur);this._textGesture=null;this._clickRestore=null;this._raw=this.getValue();this._contextPopup?.close();if(this._findKeyHandler)document.removeEventListener('keydown',this._findKeyHandler,true);if(findOwner===this){global.CSS?.highlights?.delete('frb-find-hit');global.CSS?.highlights?.delete('frb-find-current');findOwner=null;}this.root.removeEventListener('contextmenu',this._contextHandler,true);this.blur();this.root.removeEventListener('compositionstart',this._compositionStart,true);this.root.removeEventListener('compositionend',this._compositionEnd,true);this._clearPaint();this._clearImagePaint();this._clearLogosPaint();this._clearFieldComponents();this.root.remove();this.cm=null;this.root=null;}this._events.clear();this._lastKey=null;this._dirtyPaint=true;}
    _clearLogosPaint(){for(const entry of this._logosMarks){entry.cancelDrag?.();entry.component?.destroy();entry.mark?.clear();}this._logosMarks=[];}
    _clearFieldComponents(){const cleared=new Set();for(const entry of this._fieldComponentMarks||[]){if(entry.box)this._disposeBoxInner?.(entry.wrap);entry.unsubscribe?.();entry.adapter?.destroy();if(entry.mark&&!cleared.has(entry.mark)){cleared.add(entry.mark);entry.mark.frbRowObserver?.disconnect();entry.mark.clear();}}this._fieldComponentMarks=[];}
    _syncFieldComponents(lines,structure){
      const cm=this.cm,host=this.options.fieldComponentHost,K=global.FRBFieldRegistry,used=new Set();
      // A frame body segment editor is compact and nested, but it is
      // a field-component surface in its own right (2026-12-30): the
      // parent passes nestedFieldComponents only for a frame
      // segment (box / fieldset).
      const nested=this.options.nestedFieldComponents===true;
      if(!host||!K||this._mode==='source'||((this.depth||this.options.compact)&&!nested)){this._clearFieldComponents();return used;}
      const readOnly=this._readonly||!this._enabled;
      /* Consecutive field components separated only by blank lines form one
       * layout flow, exactly like the Form side: components line up at
       * their initial size with no break, and break_after (Enter /
       * Delete behind the component) decides the line. Before this,
       * every fence was its own CodeMirror block widget, so 年齢 and
       * 金額 stayed stacked whatever break_after said -- Delete behind
       * 年齢（Markdown） could never join 金額 onto the line, because
       * the blank Markdown line between the fences was the real break
       * and no layout patch touched it. The blank lines stay in the
       * source; they are inside the group's replaced range. */
      // Full structure from paint; a bare fenceInfo map from legacy
      // callers/tests is wrapped for the registry and upgraded by
      // flowRuns itself.
      const scanArg=structure?.comments?structure:{fences:structure};
      // Objects inside a layout belong to that layout's preview (a
      // frame mounts its own children); mounting them here too would
      // duplicate the control at the top level. Scan still returns
      // frame-internal objects so declarations/save checks see them.
      const layoutBlocks=structure?.layouts?[...new Set(structure.layouts.values())]:[];
      const inLayout=item=>layoutBlocks.some(b=>item.block.start>b.start&&item.block.end<b.end);
      /* A top-level Box is a document object in the same flow as
       * controls and prose (2026-12-31): consecutive objects line up
       * by size, and break-after alone decides the next line -- the
       * left box's right-edge Enter puts the next box below it, no
       * Row/Column container involved. Boxes nested in a frame bind
       * inside that frame's rendering instead. */
      const boxItems=layoutBlocks
        .filter(b=>b.kind==='box'&&!layoutBlocks.some(o=>o!==b&&b.start>o.start&&b.end<o.end))
        .map(block=>({box:true,block,raw:lines.slice(block.start,block.end+1).join('\n'),
          size:block.size,breakAfter:block.breakAfter===true,
          borderOff:block.borderOff===true,spec:null,flow:false}));
      const scanned=[...K.scan(lines.join('\n'),scanArg),...flowRuns(lines,structure),
        ...commentItems(lines,structure),...boxItems]
        .filter(item=>item.box||!inLayout(item)).sort((a,b)=>a.block.start-b.block.start);
      const groups=[];
      for(const c of scanned){
        const prev=groups.at(-1),last=prev?.items.at(-1);
        const gap=last?lines.slice(last.block.end+1,c.block.start):[];
        if(prev&&global.FRBComponentLayoutManager&&(c.spec||c.flow||c.box||c.comment)&&(last.spec||last.flow||last.box||last.comment)&&gap.every(l=>!l.trim())){c.gapBefore=gap.length;prev.items.push(c);prev.end=c.block.end;}
        else{c.gapBefore=0;groups.push({start:c.block.start,end:c.block.end,items:[c]});}
      }
      for(const g of groups){g.raw=lines.slice(g.start,g.end+1).join('\n');
        g.signature=JSON.stringify([this._commentsVisible!==false,g.items.map(c=>[c.gapBefore,c.raw])]);}
      const retained=[],retainedSet=new Set();
      const specKeyOf=spec=>spec?`${spec.dataPath??'$'}|${spec.field??''}|${spec.type??''}`:null;
      const keep=(entry,block)=>{retained.push(entry);retainedSet.add(entry);this._findWidgets.push({block,wrap:entry.wrap,entry});};
      const oldBySignature=new Map();
      for(const entry of this._fieldComponentMarks||[]){
        if(!oldBySignature.has(entry.groupSignature))oldBySignature.set(entry.groupSignature,new Map());
        const byMark=oldBySignature.get(entry.groupSignature);
        if(!byMark.has(entry.mark))byMark.set(entry.mark,[]);
        byMark.get(entry.mark).push(entry);
      }
      /* A layout patch rewrites the component source, which rebuilds the
       * group; remember where focus was so Enter/Delete behind a
       * component keeps the cursor there instead of dropping it. */
      let focusRestore=null;
      const active=document.activeElement;
      if(active){const olds=this._fieldComponentMarks||[];
        for(let i=0;i<olds.length;i++){
          // Value controls can survive a layout-driven source repaint.
          if(olds[i].specKey&&olds[i].wrap.contains(active)){focusRestore={specKey:olds[i].specKey,
            occurrence:olds.slice(0,i).filter(e=>e.specKey===olds[i].specKey).length,
            kind:'input',
            start:active.selectionStart,end:active.selectionEnd};break;}
        }
      }
      for(const group of groups){
        for(let j=group.start;j<=group.end;j++)used.add(j);
        const olds=[...(oldBySignature.get(group.signature)?.values()||[])].find(es=>es[0]?.mark?.find()?.from.line===group.start);
        const oldMark=olds?.[0]?.mark,oldRange=oldMark?.find();
        if(olds&&olds.every(e=>e.readOnly===readOnly)&&olds.length===group.items.length&&oldRange&&oldRange.from.line===group.start&&oldRange.to.line===group.end
          &&oldRange.from.ch===0&&oldRange.to.ch===lines[group.end].length&&cm.getRange(oldRange.from,oldRange.to)===group.raw){
          olds.forEach((entry,i)=>{entry.adapter?.setReadOnly(readOnly||entry.invalid);if(entry.edit)entry.edit.disabled=readOnly;entry.readOnly=readOnly;keep(entry,group.items[i].block);});
          continue;
        }
        const container=document.createElement('div');
        container.className=(global.FRBComponentLayoutManager?'frb-layout-flow ':'')+'frb-field-widget-group';
        container.setAttribute('cm-ignore-events','true');
        this._bindDocumentRowEmptyClick(container,this._bodySurface());
        const mark=cm.markText(pos(group.start,0),pos(group.end,lines[group.end].length),{replacedWith:container,clearOnEnter:false});
        if(global.ResizeObserver){
          let previousWidth=-1,previousHeight=-1;
          mark.frbRowObserver=new global.ResizeObserver(records=>{
            const width=records[0]?.contentRect?.width;
            const height=records[0]?.contentRect?.height;
            /* Height counts too (2026-12-31): inserting a Box into
             * a Box grows the group taller at the same width, and
             * CodeMirror must re-measure or following lines overlap
             * the frame. Width-only watching painted that broken. */
            if(width===previousWidth&&height===previousHeight)return;
            previousWidth=width;previousHeight=height;
            global.FRBComponentLayoutManager?.alignDocumentRows?.(container);
            const cursor=this._inlineEdit;
            if(cursor?.host?.parentNode===container&&cursor.host.classList.contains('frb-flow-caret-overlay'))
              global.FRBComponentLayoutManager?.positionDocumentCaret?.(cursor.host,cursor.flowEntry.wrap,cursor.flowSide);
            if(mark.find())mark.changed();
          });mark.frbRowObserver.observe(container);
        }
        for(const item of group.items){
          const {block,raw,spec,error}=item;
          const wrap=document.createElement('div');wrap.className='frb-source-object frb-field-widget frb-component-hover-host '+(K.get(spec?.type)?.widgetClass||'');wrap.setAttribute('cm-ignore-events','true');wrap.setAttribute('data-frb-editor-enter','true');
          container.append(wrap);
          const entry={raw,wrap,mark,adapter:null,invalid:!!error,error,groupSignature:group.signature,specKey:specKeyOf(spec),spec,readOnly,flow:item.flow===true,surface:this._bodySurface(),groupKey:mark};
          const startOffset=block.start-group.start,endOffset=block.end-group.start,lastLineLength=raw.split('\n').at(-1).length;
          const range=()=>{const r=mark.find();return r?{from:pos(r.from.line+startOffset,0),to:pos(r.from.line+endOffset,lastLineLength)}:null;};
          const canEdit=()=>{const r=range();return !!r&&this.cm===cm&&this._enabled&&!this._readonly&&cm.getRange(r.from,r.to)===raw;};
          const replace=next=>{const r=range();if(canEdit()&&next!==raw)cm.replaceRange(next,r.from,r.to,'frb-field-component-definition');};
          entry.range=range;entry.canEdit=canEdit;entry.replace=replace;
          if(item.box){
            entry.box=true;entry.breakAfter=item.breakAfter;entry.size=item.size;
            entry.borderOff=item.borderOff;
            entry.specKey='box:'+raw;
            wrap.className='frb-source-object frb-layout-widget frb-box-object';
            this._layoutPreview(item.block,lines,entry);
            keep(entry,block);continue;
          }
          if(item.comment){
            entry.comment=true;entry.text=item.text;entry.breakAfter=true;
            entry.specKey='comment:'+raw;
            this._bindCommentObject(entry);
            keep(entry,block);continue;
          }
          if(item.flow){
            entry.text=item.text;entry.breakAfter=item.breakAfter;entry.mode=item.mode;entry.size=item.size;
            entry.previewDepth=1;
            /* No frame, no settings button (2026-12-30): prose that
             * appears between controls is plain text on the row, not
             * a boxed component. _bindFlowEntry drops the
             * frb-source-object / hover-host classes set above, whose
             * hover outline left a textbox-like frame around cccc. */
            this._bindFlowEntry(entry);
            keep(entry,block);continue;
          }
          this._mountFieldComponent(entry,host,readOnly);
          keep(entry,block);
        }
      }
      const cleared=new Set();
      for(const entry of this._fieldComponentMarks||[]){
        if(retainedSet.has(entry))continue;
        if(entry.box)this._disposeBoxInner(entry.wrap);
        entry.unsubscribe?.();entry.adapter?.destroy();
        if(entry.mark&&!cleared.has(entry.mark)){cleared.add(entry.mark);entry.mark.frbRowObserver?.disconnect();entry.mark.clear();}
      }
      this._fieldComponentMarks=retained;
      for(const group of new Set(retained.map(e=>e.wrap.parentNode))){
        const align=()=>global.FRBComponentLayoutManager?.alignDocumentRows?.(group);
        if(global.requestAnimationFrame)global.requestAnimationFrame(align);else align();
      }
      if(focusRestore&&focusRestore.specKey){
        const target=retained.filter(e=>e.specKey===focusRestore.specKey)[focusRestore.occurrence||0];
        if(target){
          const restore=()=>{
            const now=document.activeElement;
            if(now&&now!==document.body&&now!==cm.getInputField()&&this.root?.contains(now))return;
            const el=target.wrap.querySelector('input:not([type="checkbox"]):not([type="radio"])');
            if(!el)return;
            el.focus({preventScroll:true});
            if(focusRestore.kind==='input'&&typeof el.setSelectionRange==='function'){
              const len=String(el.value??'').length;
              try{el.setSelectionRange(Math.min(focusRestore.start??len,len),Math.min(focusRestore.end??len,len));}catch{}
            }
          };
          if(global.requestAnimationFrame)global.requestAnimationFrame(restore);else queueMicrotask(restore);
        }
      }
      return used;
    }
    /* Caption direct editing on the Markdown surface, the same inline
     * transaction as the fieldset legend. The component hands over its
     * label element through the mount port (onCaptionEdit); components
     * without the port simply do not get direct editing yet. Editing
     * starts from the caption as written in the spec -- '' when the
     * spec has no caption, not from the fallback display -- and
     * committing an empty caption deletes the caption key, returning
     * to the fallback. */
    _bindCaptionEdit(entry,label,{getCaption,render}={}){
      if(!label||typeof render!=='function')return;
      /* _inlineTextTarget refuses to bind while canEdit() is false, but
       * a retained entry can become editable later (readOnly toggle);
       * bind now and let every later canEdit() call judge for real. */
      let bound=false;
      const canEdit=()=>{if(!bound){bound=true;return true;}return entry.canEdit()&&!entry.invalid;};
      this._inlineTextTarget(label,{value:getCaption?.()??'',label:'キャプション',identity:'caption:'+entry.specKey,canEdit,overlay:true,render,apply:next=>this._applyCaption(entry,next)});
    }
    _applyCaption(entry,next){
      /* Pull the latest entry/spec by occurrence, like _applyFlowLayout,
       * so a stale spec captured at mount is never written back. */
      const surface=entry.surface||this._bodySurface();
      const before=surface.entries(),occ=before.slice(0,before.indexOf(entry)).filter(e=>e.specKey===entry.specKey).length;
      const target=surface.entries().filter(e=>e.specKey===entry.specKey)[occ];
      if(!target?.canEdit?.()||target.invalid)return;
      const spec=target.spec,caption=String(next??'').trim();
      if(caption===''&&!('caption' in spec))return;
      if(caption!==''&&spec.caption===caption)return;
      const nextSpec={...spec};
      if(caption==='')delete nextSpec.caption;else nextSpec.caption=caption;
      target.replace(global.FRBFieldRegistry.source(nextSpec));
    }
    _applyFlowLayout(entry,patch){
      const surface=entry.surface||this._bodySurface();
      /* Prose entries carry no specKey; their identity key is the
       * text, exactly as _openDocumentBoundary resolves them. */
      const keyOf=e=>e.specKey||('flow:'+(e.text??''));
      const before=surface.entries(),occ=before.slice(0,before.indexOf(entry)).filter(e=>keyOf(e)===keyOf(entry)).length;
      this.commitPendingEdits();
      const target=surface.entries().filter(e=>keyOf(e)===keyOf(entry))[occ];
      if(!target?.canEdit?.())return;
      /* A layout patch rewrites the source and the repaint rebuilds
       * the entry, dropping focus to the body: Enter at a box bar
       * broke the line but left no bar focused for the Delete that
       * joins it back (2026-12-31, nested boxes; the top-level
       * input restore in _syncFieldComponents never covered bars
       * or entries inside a frame). Remember where focus was
       * inside this entry and restore the same place on the
       * rebuilt entry, on any surface. */
      const index=surface.entries().indexOf(target);
      const active=document.activeElement;
      const focusKind=active&&target.wrap.contains?.(active)
        ?active.classList?.contains('frb-layout-resize-handle')?'handle'
        :/^(INPUT|TEXTAREA)$/.test(active.tagName||'')?'input':null:null;
      const selection=focusKind==='input'
        ?[active.selectionStart,active.selectionEnd]:null;
      const restoreFocus=()=>{
        if(!focusKind)return;
        const current=surface.entries()[index];
        if(!current||current===target)return;
        const el=focusKind==='handle'
          ?current.wrap.querySelector('.frb-layout-resize-handle')
          :current.wrap.querySelector('input:not([type="checkbox"]):not([type="radio"]),textarea');
        if(!el)return;
        el.focus({preventScroll:true});
        if(selection&&typeof el.setSelectionRange==='function'){
          const len=String(el.value??'').length;
          try{el.setSelectionRange(Math.min(selection[0]??len,len),
            Math.min(selection[1]??len,len));}catch{}
        }
      };
      if(target.box){
        /* The patch lands on the opening line only, through the
         * layout core's token writer; content is never rewritten. */
        const next=global.FRBLayoutCore.withLayout(target.raw,patch);
        if(next!==target.raw){target.replace(next);restoreFocus();}
        return;
      }
      if(target.flow){
        /* The patch lands on the opening line tokens only; the
         * prose text is rewritten byte-identical. size null (or a
         * legacy FULL) is auto width: the token is dropped. */
        const size='size' in patch?patch.size:target.size;
        const nextSize=size&&size!=='FULL'?size:undefined;
        const breakAfter='break_after' in patch?patch.break_after===true:target.breakAfter;
        const currentSize=target.size&&target.size!=='FULL'?target.size:undefined;
        if(nextSize===currentSize&&breakAfter===target.breakAfter)return;
        target.replace(flowSource(target.text,breakAfter,{mode:target.mode,size:nextSize}));
        restoreFocus();
        return;
      }
      const spec=target.spec;
      if(!spec)return;
      if(Object.entries(patch).every(([k,v])=>v===null?!(k in spec):spec[k]===v))return;
      const next={...spec};for(const [k,v] of Object.entries(patch)){if(v===null)delete next[k];else next[k]=v;}
      target.replace(global.FRBFieldRegistry.source(next));
      restoreFocus();
    }
    /* Clicking the empty part of a document row (2026-12-30): the
     * area around a row's objects belongs to no object, so no click
     * landed anywhere and the caret stayed wherever it was. The
     * empty area is the row container itself (the break spacer is
     * zero-height); a plain left click there puts the document caret
     * at the boundary the click x points to, as in a text editor:
     * left of the first object is before it, a gap between objects
     * splits at its midpoint (left half after the left object, right
     * half before the right one), and right of the last object is
     * after it. The row-head object has no left margin of its own,
     * so the first few px inside its frame (caption edge, frame
     * padding -- never an input, button or handle) are the same
     * "left margin" click and land before it. The handler resolves
     * entries at click time, so a retained container never acts on
     * stale entries after a repaint. Capture phase: the caption's
     * own mousedown (direct edit) must not win the left-edge strip. */
    /* Open the document caret at an object's boundary from a click.
     * Commit may rebuild the group (and replace the container);
     * re-resolve the same object by identity key + occurrence
     * so a stale entry is never opened. */
    _openDocumentBoundary(target,side,e){
      if(!target?.canEdit?.()||target.invalid)return false;
      const keyOf=entry=>entry.specKey||('flow:'+(entry.text??''));
      const key=keyOf(target);
      const surface=target.surface||this._bodySurface();
      const occurrence=surface.entries().filter(entry=>keyOf(entry)===key).indexOf(target);
      if(this._inlineEdit)this.commitPendingEdits();
      const current=surface.entries().filter(entry=>keyOf(entry)===key)[occurrence];
      if(!current?.canEdit?.()||current.invalid)return false;
      e.preventDefault();e.stopPropagation();
      this._openFlowMarkdown(current,null,side);
      /* The same mousedown may become a drag: arm object-row drag
       * selection from the boundary it just opened, so dragging
       * down from the document caret selects the rows it crosses
       * (2026-12-31). A click without drag changes nothing. */
      this._armObjectDrag({surface,entry:current,side,x:e.clientX,y:e.clientY});
      return true;
    }
    /* Visual rows of one object group, for row selection. Geometry
     * is the truth (a row may wrap without a break), grouped by
     * top like vertical movement; when geometry cannot be real
     * (no layout yet, or a break whose next object is not below
     * it), the break_after segmentation is the row definition. */
    _documentObjectRows(group){
      const items=group.map((entry,index)=>{
        const r=entry.wrap?.getBoundingClientRect?.();
        const offset=Number(entry.wrap?.dataset?.flowValueOffset||0);
        return {entry,index,left:r?.left,right:r?.right,
          top:r?r.top-offset:undefined,bottom:r?r.bottom-offset:undefined};
      });
      const geometry=items.length>0
        &&items.every(i=>[i.left,i.right,i.top,i.bottom].every(Number.isFinite)&&i.bottom>i.top)
        &&group.every((entry,index)=>index===group.length-1
          ||!DocumentCursorManager.hasBreak(entry)||items[index+1].top>items[index].top+4);
      if(!geometry){
        const rows=[];let start=0;
        group.forEach((entry,index)=>{
          if(DocumentCursorManager.hasBreak(entry)||index===group.length-1){
            rows.push({start,end:index+1,top:items[start]?.top,
              bottom:items[index]?.bottom,items:items.slice(start,index+1)});
            start=index+1;
          }
        });
        return rows;
      }
      const rows=[];
      for(const item of items.slice().sort((a,b)=>a.top-b.top||a.left-b.left)){
        let row=rows.find(r=>Math.abs(r.top-item.top)<12);
        if(!row){row={top:item.top,bottom:item.bottom,items:[]};rows.push(row);}
        row.bottom=Math.max(row.bottom,item.bottom);row.items.push(item);
      }
      rows.sort((a,b)=>a.top-b.top);
      for(const row of rows){
        row.items.sort((a,b)=>a.left-b.left);
        row.start=Math.min(...row.items.map(i=>i.index));
        row.end=Math.max(...row.items.map(i=>i.index))+1;
      }
      return rows;
    }
    /* Head boundary for a drag point: objects are units, so the
     * object under the pointer is included in the drag direction
     * (dragging down into a row selects from the row head up to
     * the object under the pointer, at least the row's first
     * object -- the caret drag starts at the left margin, left of
     * every object in the row below). A point in the gap between
     * rows is the boundary between them, so a row is selected
     * only once the drag actually enters it. */
    _objectDragHead(group,anchor,start,point){
      const rows=this._documentObjectRows(group);
      if(!rows.length||!rows.every(r=>Number.isFinite(r.top)&&Number.isFinite(r.bottom)))
        return anchor;
      const {x,y}=point,dx=x-start.x,dy=y-start.y;
      if(y<rows[0].top)return dy<0?0:anchor;
      if(y>rows.at(-1).bottom)return dy>0?group.length:anchor;
      const row=rows.find(r=>y>=r.top&&y<=r.bottom);
      if(!row){
        const above=rows.filter(r=>r.bottom<y).at(-1);
        return above?above.end:anchor;
      }
      const vertical=Math.abs(dy)>=Math.abs(dx);
      if(vertical?dy>0:dx>0){
        const included=row.items.filter(i=>i.left<=x);
        const head=included.length
          ?Math.max(...included.map(i=>i.index))+1:row.start+1;
        return Math.max(anchor,Math.min(group.length,head));
      }
      if(vertical?dy<0:dx<0){
        const included=row.items.filter(i=>i.right>=x);
        const head=included.length
          ?Math.min(...included.map(i=>i.index)):row.end-1;
        return Math.min(anchor,Math.max(0,head));
      }
      return anchor;
    }
    /* Arm a possible object-row drag. The mousedown itself already
     * did its click work (opened the caret, or nothing on a blank
     * row); only movement past the click threshold turns it into
     * a selection, through the open caret session's selection
     * port, so Delete/Ctrl+C/X afterwards are the existing object
     * selection operations. Move/up listen in capture on the root
     * and the document, so dragging over controls, prose or out
     * of the group still tracks, and the post-drag click is
     * suppressed once so it cannot reopen what was selected. */
    _armObjectDrag({surface,entry,side,x,y}){
      if(this._readonly||!this._enabled||this._mode!=='live-preview')return;
      if(!Number.isFinite(x)||!Number.isFinite(y))return;
      this._cancelObjectDrag();
      const entries=surface.entries(),ordinal=entries.indexOf(entry);
      if(ordinal<0)return;
      const group=entries.filter(e=>e.groupKey===entry.groupKey);
      const local=group.indexOf(entry);
      const keyOf=e=>e.specKey||('flow:'+(e.text??''));
      const drag={surface,ordinal,groupKey:entry.groupKey,key:keyOf(entry),
        occurrence:entries.filter(e=>keyOf(e)===keyOf(entry)).indexOf(entry),
        anchor:(side==='before'||side==='text-start')?local:local+1,
        startX:x,startY:y,active:false,converting:false,
        session:this._inlineEdit?.flowEntry===entry?this._inlineEdit:null};
      this._objectDrag=drag;
      drag.move=e=>{
        if(e._frbObjectDragHandled===drag)return;
        e._frbObjectDragHandled=drag;this._objectDragMove(drag,e);
      };
      drag.up=e=>{
        if(e._frbObjectDragHandled===drag)return;
        e._frbObjectDragHandled=drag;this._objectDragUp(drag,e);
      };
      this.root?.addEventListener('mousemove',drag.move,true);
      this.root?.addEventListener('mouseup',drag.up,true);
      document.addEventListener?.('mousemove',drag.move,true);
      document.addEventListener?.('mouseup',drag.up,true);
    }
    _cancelObjectDrag(drag=this._objectDrag){
      if(!drag)return;
      this.root?.removeEventListener('mousemove',drag.move,true);
      this.root?.removeEventListener('mouseup',drag.up,true);
      document.removeEventListener?.('mousemove',drag.move,true);
      document.removeEventListener?.('mouseup',drag.up,true);
      this.root?.classList.remove('frb-object-dragging');
      if(this._objectDrag===drag)this._objectDrag=null;
    }
    _ensureObjectDragSession(drag){
      const session=this._inlineEdit;
      if(session?.setDocumentObjectSelection&&session.flowEntry
        &&session.flowEntry.groupKey===drag.groupKey
        &&session.editor?.getValue?.()===''){
        /* Keep the open caret only when it already stands at the
         * drag anchor; a caret elsewhere in the group (or another
         * group) must move to where the drag started. */
        const group=drag.surface.entries()
          .filter(e=>e.groupKey===drag.groupKey);
        const local=group.indexOf(session.flowEntry);
        const boundary=local<0?-1
          :(session.flowSide==='before'||session.flowSide==='text-start'
            ?local:local+1);
        if(boundary===drag.anchor){drag.session=session;return true;}
      }
      /* The drag started at a prose text end (click right of a
       * prose object) or on a blank row with no session: convert
       * to the empty document caret at the drag anchor first, so
       * the selection keys act on objects, not on prose text.
       * Re-resolve the entry by identity + occurrence, as a
       * commit may have rebuilt the group. */
      const keyOf=e=>e.specKey||('flow:'+(e.text??''));
      const entries=drag.surface.entries();
      const entry=entries.filter(e=>keyOf(e)===drag.key)[drag.occurrence]
        ||entries[drag.ordinal];
      if(!entry?.canEdit?.())return false;
      const group=entries.filter(e=>e.groupKey===entry.groupKey);
      const local=group.indexOf(entry);
      drag.converting=true;
      try{this._openFlowMarkdown(entry,null,drag.anchor<=local?'before':'after');}
      finally{drag.converting=false;}
      drag.session=this._inlineEdit;
      return !!drag.session?.setDocumentObjectSelection;
    }
    _updateObjectDrag(drag,e){
      const entries=drag.surface.entries();
      const entry=drag.session?.flowEntry;
      const group=entry?entries.filter(en=>en.groupKey===entry.groupKey):[];
      if(!group.length)return;
      const head=this._objectDragHead(group,drag.anchor,
        {x:drag.startX,y:drag.startY},{x:e.clientX,y:e.clientY});
      drag.session.setDocumentObjectSelection(drag.anchor,head);
      global.getSelection?.()?.removeAllRanges?.();
    }
    _objectDragMove(drag,e){
      if(this._objectDrag!==drag)return;
      if(e.buttons!==undefined&&!(e.buttons&1)){this._cancelObjectDrag(drag);return;}
      if(!drag.active){
        if(Math.abs(e.clientX-drag.startX)<=4
          &&Math.abs(e.clientY-drag.startY)<=4)return;
        drag.active=true;
        this.root?.classList.add('frb-object-dragging');
        if(!this._ensureObjectDragSession(drag)){this._cancelObjectDrag(drag);return;}
      }
      e.preventDefault?.();e.stopPropagation?.();e.stopImmediatePropagation?.();
      this._updateObjectDrag(drag,e);
    }
    _objectDragUp(drag,e){
      if(this._objectDrag!==drag)return;
      const wasActive=drag.active;
      if(wasActive){
        this._updateObjectDrag(drag,e);
        e.preventDefault?.();e.stopPropagation?.();e.stopImmediatePropagation?.();
        drag.session?.editor?.focus?.();
      }
      this._cancelObjectDrag(drag);
      if(wasActive)this._suppressObjectDragClick();
    }
    _suppressObjectDragClick(){
      const cleanup=()=>{
        this.root?.removeEventListener('click',suppress,true);
        document.removeEventListener?.('click',suppress,true);
      };
      const suppress=e=>{
        if(e._frbObjectDragClick)return;
        e._frbObjectDragClick=true;
        e.preventDefault?.();e.stopPropagation?.();e.stopImmediatePropagation?.();
        cleanup();
      };
      this.root?.addEventListener('click',suppress,true);
      document.addEventListener?.('click',suppress,true);
      setTimeout(cleanup,0);
    }
    /* The visible left margin of a row-head control is mostly NOT
     * inside the row container: the container starts at the first
     * object's left edge, and the empty indent beside it belongs to
     * CodeMirror's line area (2026-12-30, real-machine report: the
     * container-only handler left the click feeling unchanged --
     * its before-zones were a 6px gap half and an 8px caption
     * strip). So the margin click is also caught at the editor
     * root: a plain left click outside every row container, at a
     * document row's height and left of its first object (or right
     * of its last), lands the caret at that boundary. Clicks inside
     * a container stay with the container handler; operating
     * surfaces and ordinary text rows (no object row at that
     * height) are untouched. */
    _bindDocumentRowMarginClick(){
      if(!this.root||this._rowMarginBound)return;this._rowMarginBound=true;
      this.root.addEventListener('mousedown',e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||this._readonly||!this._enabled||this._mode!=='live-preview')return;
        if(e.target.closest?.('.frb-markdown-editor')!==this.root)return;
        if(e.target.closest?.('.frb-field-widget-group'))return;
        if(e.target.closest?.('input,textarea,select,button,.frb-layout-resize-handle,.frb-component-controls,.frb-flow-caret-overlay,.frb-doc-properties,.frb-inline-target'))return;
        const items=this._allDocumentEntries()
          .map(entry=>({entry,rect:entry.wrap.getBoundingClientRect?.()}))
          .filter(item=>item.rect&&item.rect.width>0&&item.rect.height>0);
        if(!items.length)return;
        const rows=[];
        for(const item of items){
          const top=item.rect.top-Number(item.entry.wrap.dataset.flowValueOffset||0);
          let row=rows.find(r=>r.container===item.entry.wrap.parentNode&&Math.abs(r.top-top)<12);
          if(!row){row={container:item.entry.wrap.parentNode,top,bottom:item.rect.bottom,items:[]};rows.push(row);}
          row.bottom=Math.max(row.bottom,item.rect.bottom);row.items.push(item);
        }
        const row=rows.find(r=>e.clientY>=r.top&&e.clientY<=r.bottom);
        if(!row)return;
        const sorted=row.items.slice().sort((a,b)=>a.rect.left-b.rect.left);
        if(e.clientX<sorted[0].rect.left&&sorted[0].rect.left-e.clientX<=160)
          this._openDocumentBoundary(sorted[0].entry,'before',e);
        else if(e.clientX>sorted.at(-1).rect.right)
          this._openDocumentBoundary(sorted.at(-1).entry,sorted.at(-1).entry.flow?'text-end':'after',e);
      },true);
    }
    _bindDocumentRowEmptyClick(container,surface=this._bodySurface()){
      container.addEventListener('mousedown',e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||this._readonly||!this._enabled||this._mode!=='live-preview')return;
        const items=surface.entries()
          .filter(entry=>entry.wrap.parentNode===container)
          .map(entry=>({entry,rect:entry.wrap.getBoundingClientRect?.()}))
          .filter(item=>item.rect&&item.rect.width>=0&&item.rect.height>=0);
        if(!items.length)return;
        const open=(target,side)=>this._openDocumentBoundary(target,side,e);
        if(e.target!==container&&!e.target.classList?.contains('frb-layout-break')){
          // Frame inner left edge: only non-operating surface counts.
          // Inputs (checkbox/toggle sit at the left edge), buttons,
          // the layout handle and controls keep their own clicks.
          if(/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName||'')||e.target.classList?.contains('frb-layout-resize-handle')||e.target.closest?.('input,textarea,select,button,.frb-layout-resize-handle,.frb-component-controls,.frb-flow-caret-overlay'))return;
          const hit=items.find(item=>item.entry.wrap.contains?.(e.target));
          if(!hit)return;
          const dx=e.clientX-hit.rect.left;
          if(dx<0||dx>8||e.clientY<hit.rect.top||e.clientY>hit.rect.bottom)return;
          open(hit.entry,'before');
          return;
        }
        const rows=[];
        for(const item of items){
          const top=item.rect.top-Number(item.entry.wrap.dataset.flowValueOffset||0);
          let row=rows.find(r=>Math.abs(r.top-top)<12);
          if(!row){row={top,bottom:item.rect.bottom,items:[]};rows.push(row);}
          row.bottom=Math.max(row.bottom,item.rect.bottom);row.items.push(item);
        }
        const y=e.clientY;
        const row=rows.find(r=>y>=r.top&&y<=r.bottom)
          ||rows.slice().sort((a,b)=>Math.min(Math.abs(y-a.top),Math.abs(y-a.bottom))-Math.min(Math.abs(y-b.top),Math.abs(y-b.bottom)))[0];
        const sorted=row.items.slice().sort((a,b)=>a.rect.left-b.rect.left);
        const x=e.clientX;
        let target,side;
        if(x<sorted[0].rect.left){target=sorted[0].entry;side='before';}
        else if(x>sorted.at(-1).rect.right){target=sorted.at(-1).entry;side=target.flow?'text-end':'after';}
        else{
          // Gap (or empty area beside a short object): the midpoint
          // decides which boundary the click means.
          let placed=false;
          for(let i=0;i<sorted.length;i++){
            const item=sorted[i],next=sorted[i+1];
            if(x>=item.rect.left&&x<=item.rect.right){
              const mid=(item.rect.left+item.rect.right)/2;
              target=item.entry;side=x<mid?'before':(target.flow?'text-end':'after');placed=true;break;
            }
            if(next&&x>item.rect.right&&x<next.rect.left){
              const mid=(item.rect.right+next.rect.left)/2;
              if(x<mid){target=item.entry;side=target.flow?'text-end':'after';}
              else{target=next.entry;side='before';}
              placed=true;break;
            }
          }
          if(!placed)return;
        }
        open(target,side);
      },true);
    }
    _fieldBoundary(entry,direction){
      // Crossing forward over an existing break lands after the break
      // (the next document row), not in a draft before it: Enter on an
      // already-broken component and ArrowRight at its caret end both
      // arrive here, and a second Enter there inserts a blank row.
      // Typing at the layout bar is different: it starts prose right
      // after the component on the same row (onDocumentText, 'after').
      if(direction!=='before'){this._openFlowMarkdown(entry,null,DocumentCursorManager.hasBreak(entry)?'after-break':'after');return;}
      const all=(entry.surface||this._bodySurface()).entries(),prev=all[all.indexOf(entry)-1];
      if(prev?.groupKey===entry.groupKey)this._openFlowMarkdown(prev,null,DocumentCursorManager.hasBreak(prev)?'after-break':'after');
      else this._openFlowMarkdown(entry,null,'before');
    }
    /* Up/Down at a component's layout bar: move to the adjacent
     * document row at the bar's goal column, exactly like the
     * document caret. No adjacent row leaves the group to the
     * surrounding Markdown, as an empty caret does. */
    _fieldVertical(entry,direction,goalX){
      const surface=entry.surface||this._bodySurface();
      const all=surface.entries(),index=all.indexOf(entry);
      if(index<0||!entry.canEdit?.())return;
      const sameGroup=all.filter(e=>e.groupKey===entry.groupKey),base=index-sameGroup.indexOf(entry);
      /* The bar is a fresh caret placement: its column is the goal. */
      const goal=goalX;this._verticalGoalX=goal;
      const r=entry.wrap.getBoundingClientRect?.();
      const target=DocumentCursorManager.vertical(sameGroup,entry.wrap,direction,
        {x:goal,y:(r?.top??0)-Number(entry.wrap.dataset.flowValueOffset||0)+1});
      if(target)this._openFlowMarkdown(all[base+target.index],target.point||null,target.side,'',true);
      else this._gotoDocumentPosition(surface,index,direction<0?'before':DocumentCursorManager.hasBreak(entry)?'after-break':'after',direction,null,true);
    }
    _bindMarkdownRunLayout(entry){
      const manager=global.FRBComponentLayoutManager;if(!manager)return;
      /* Prose width (2026-12-31): the same right-edge bar as a
       * control/Box, on every surface. No size token keeps the
       * 2026-12-30 auto width (stretch to the row end); dragging
       * the bar in, or Shift+Left on it, writes the existing
       * size= token (XS..L) so short prose ('aa') stops pushing
       * the next control away; dragging/stepping back out past L
       * clears the token to auto. The bar keys (Enter break,
       * Delete join, arrows to the document caret, typing starts
       * prose after) are the control bar's, through the same
       * ports; keys inside the prose text editor stay text keys
       * (the manager scopes auto-width layout keys to the bar). */
      const host=this.options.fieldComponentHost;
      entry.layout=manager.bind(entry.wrap,{
        spec:{size:entry.size,break_after:entry.breakAfter},
        sizeDefinitions:host?.sizeDefinitions??null,
        autoWidth:true,resizable:{width:true,height:false},
        readOnly:entry.readOnly||!entry.canEdit?.(),
        onDocumentBoundary:direction=>this._fieldBoundary(entry,direction),
        onDocumentVertical:(direction,goalX)=>this._fieldVertical(entry,direction,goalX),
        onDocumentText:text=>this._openFlowMarkdown(entry,null,'after',text),
        onResizeLive:()=>entry.surface?.notify(entry),
        onLayout:patch=>this._applyFlowLayout(entry,patch)});
    }
    _queueDocumentBoundary(){
      if(!this.options.fieldComponentHost||(this.depth&&!this.options.nestedFieldComponents)||this._mode!=='live-preview'||this._readonly||!this._enabled||this._inlineEdit||this._boundaryQueued)return;
      this._boundaryQueued=true;
      queueMicrotask(()=>{
        this._boundaryQueued=false;
        const cm=this.cm;if(!cm||!cm.hasFocus()||cm.somethingSelected()||this._inlineEdit||this._composing||this._textGesture||this._mode!=='live-preview')return;
        const p=cm.getCursor(),all=this._fieldComponentMarks||[];
        const equals=q=>q&&q.line===p.line&&q.ch===p.ch;
        const first=all.find((e,i)=>all[i-1]?.groupKey!==e.groupKey&&equals(e.range()?.from));
        const last=all.find((e,i)=>all[i+1]?.groupKey!==e.groupKey&&equals(e.range()?.to));
        if(first?.canEdit())this._openFlowMarkdown(first,null,first.flow?'text-start':'before');
        else if(last?.canEdit())this._openFlowMarkdown(last,null,DocumentCursorManager.hasBreak(last)?'after-break':'after');
      });
    }
    _gotoDocumentPosition(surface,index,side,outside=0,point=null,keepGoal=false){
      const all=surface.entries();
      // Entry identity can change during a source commit. The ordinal
      // within the surface is what survives that rewrite; never
      // focus a neighbouring value.
      const entry=all[index];
      if(!outside&&entry?.canEdit()){this._openFlowMarkdown(entry,point,side,'',keepGoal);return;}
      // Step-out destinations carry no side; the boundary it left
      // through is the side (before the group / after its break).
      if(outside&&!side&&entry)side=outside<0?'before':
        DocumentCursorManager.hasBreak(entry)?'after-break':'after';
      surface.outside(index,side,outside,keepGoal);
    }
    _deleteAtomicAtCursor(p,key){
      if(this.depth||this.options.compact||!['Backspace','Delete'].includes(key))return false;
      const same=q=>q&&q.line===p.line&&q.ch===p.ch,back=key==='Backspace';
      // Field-flow entries have their own logical positions. Other
      // rendered atomic components already expose their source marks.
      const widgetEntries=(this._findWidgets||[]).filter(e=>e.mark&&!e.block?.properties&&!e.wrap.classList.contains('frb-comment-hidden'));
      const entries=[...widgetEntries,...(this._logosMarks||[]),...(this._imageMarks||[])];
      for(const entry of entries){
        const r=entry.mark?.find();if(!r||!same(back?r.to:r.from)||this.cm.getRange(r.from,r.to)!==entry.raw)continue;
        return this._replaceDocumentObjectRange(r.from,r.to);
      }
      return false;
    }
    _sourceWithDocumentBreak(entry,broken){
      if(entry.comment)return entry.raw; // inherent break, no token
      if(entry.box)return global.FRBLayoutCore.withLayout(entry.raw,{break_after:broken});
      if(entry.flow)return flowSource(entry.text,broken,{mode:entry.mode,size:entry.size});
      const spec={...entry.spec};if(broken)spec.break_after=true;else delete spec.break_after;
      return global.FRBFieldRegistry.source(spec);
    }
    // One source transaction for every document component deletion. This
    // deliberately never writes or deletes a bound JSON data value.
    _replaceDocumentObjectRange(from,to,replacement='',origin='frb-document-component-delete'){
      if(!this.cm||this._readonly||!this._enabled)return false;
      this.cm.replaceRange(replacement,from,to,origin);
      return true;
    }
    _deleteDocumentUnit(action,groupOffset,landing=null,surface=this._bodySurface()){
      const all=surface.entries(),index=groupOffset+action.index,entry=all[index];
      if(!entry?.canEdit?.())return;
      const range=entry.range(),prev=all[index-1],next=all[index+1],
        previous=prev?.groupKey===entry.groupKey?prev:null,following=next?.groupKey===entry.groupKey?next:null;
      if(!range)return;
      // Deleting a break on an explicit empty-row placeholder removes
      // the placeholder too. All other break edits leave the object.
      const remove=action.kind==='object'||(entry.flow&&entry.text==='');
      if(!remove){
        surface.replaceRange(range.from,range.to,this._sourceWithDocumentBreak(entry,false));
        const current=surface.entries()[index];
        if(current)this._openFlowMarkdown(current,null,'after');
        return;
      }
      let from=range.from,to=range.to,replacement='';
      // If an object at the end of a nonempty row disappears, keep the
      // boundary between the remaining rows. A row with no objects is
      // removed along with its own boundary.
      const transfer=action.kind==='object'&&DocumentCursorManager.hasBreak(entry)&&previous?.canEdit()&&(previous.flow||previous.spec||previous.box||previous.comment)&&!DocumentCursorManager.hasBreak(previous);
      if(transfer){from=previous.range().from;replacement=this._sourceWithDocumentBreak(previous,true);}
      else if(following?.canEdit())to=following.range().from;
      else if(previous?.canEdit())from=previous.range().to;
      surface.replaceRange(from,to,replacement);
      const retained=surface.entries();
      /* Explicit landing for blank-row deletion (2026-12-30): Delete
       * on a blank row must stand BEFORE the next control, not at
       * its far end and not in the previous object's after-break
       * position (typing/Enter mean different things there);
       * Backspace at the blank head returns to the previous row's
       * end, like Backspace at the start of a blank text line. */
      if(landing==='following'&&following&&retained[index]?.canEdit()){
        const target=retained[index];this._openFlowMarkdown(target,null,target.flow?'text-start':'before');
      }else if(landing==='previous'&&previous&&retained[index-1]?.canEdit()){
        const anchor=retained[index-1];this._openFlowMarkdown(anchor,null,anchor.flow?'text-end':'after');
      }else if(previous&&retained[index-1]?.canEdit()){
        const anchor=retained[index-1];this._openFlowMarkdown(anchor,null,DocumentCursorManager.hasBreak(anchor)?'after-break':'after');
      }else if(following&&retained[index]?.canEdit())this._openFlowMarkdown(retained[index],null,'before');
      else surface.leave(from); // last object: back to the surface's text
    }
    // Delete a selected run of document objects in one source
    // transaction (one Undo), with the same row-boundary rules as
    // _deleteDocumentUnit: a break carried by the last deleted
    // object transfers to the surviving previous object, otherwise
    // the gap on the surviving side is eaten so no blank Markdown
    // lines are left behind. Bound JSON values are never touched.
    _deleteDocumentObjects(selected){
      const surface=selected[0]?.surface||this._bodySurface();
      const all=surface.entries(),first=selected[0],last=selected.at(-1);
      const index=all.indexOf(first);
      if(index<0||!selected.every(e=>e.canEdit?.()))return;
      const prev=all[index-1],next=all[index+selected.length];
      const previous=prev?.groupKey===first.groupKey?prev:null;
      const following=next?.groupKey===last.groupKey?next:null;
      let from=first.range().from,to=last.range().to,replacement='';
      const transfer=DocumentCursorManager.hasBreak(last)&&previous?.canEdit()&&(previous.flow||previous.spec||previous.box||previous.comment)&&!DocumentCursorManager.hasBreak(previous);
      if(transfer){from=previous.range().from;replacement=this._sourceWithDocumentBreak(previous,true);}
      else if(following?.canEdit())to=following.range().from;
      else if(previous?.canEdit())from=previous.range().to;
      surface.replaceRange(from,to,replacement);
      const retained=surface.entries();
      if(previous&&retained[index-1]?.canEdit()){
        const anchor=retained[index-1];
        this._openFlowMarkdown(anchor,null,DocumentCursorManager.hasBreak(anchor)?'after-break':'after');
      }else if(following&&retained[index]?.canEdit())this._openFlowMarkdown(retained[index],null,'before');
      else surface.leave(from);
    }
    _undoDocumentFromInline(session,redo){
      const cm=this.cm;session.finish(true);
      if(!cm)return;
      if(redo)cm.redo?.();else cm.undo?.();
      // Native parent history restores source, selection and layout
      // generation. The normal focus bridge restores the document caret.
      cm.focus?.();
    }
    // A draft is a real Markdown Editor at a document position. It is
    // only persisted on content or an explicit row operation.
    _openFlowMarkdown(entry,point,side=entry?.flow?'text-end':'after',initialText='',keepGoal=false){
      if(!entry?.canEdit?.()||entry.invalid||!this._enabled||this._readonly)return;
      /* The vertical goal column survives only vertical movement;
       * a click or any other caret placement starts a new column. */
      if(!keepGoal)this._verticalGoalX=null;
      const surface=entry.surface||this._bodySurface();
      const oldEntries=surface.entries(),ordinal=oldEntries.indexOf(entry);
      if(typeof entry.spec?.text_after==='string'&&entry.spec.text_after!==''){
        const {text_after,break_after,...rest}=entry.spec;
        entry.replace(global.FRBFieldRegistry.source(rest)+'\n\n'+flowSource(text_after,break_after===true));
        const migrated=surface.entries()[ordinal+1];
        if(migrated?.flow)this._openFlowMarkdown(migrated,point,'text-end',initialText,keepGoal);
        return;
      }
      if(this._inlineEdit){
        if(this._inlineEdit.flowEntry===entry&&this._inlineEdit.flowSide===side){this._inlineEdit.editor.focus();if(initialText)this._inlineEdit.editor.cm?.replaceSelection(initialText,'end','+input');return;}
        const goal=this._verticalGoalX;this.commitPendingEdits();if(keepGoal)this._verticalGoalX=goal;
        if(!entry.canEdit()){entry=surface.entries()[ordinal];if(!entry?.canEdit?.())return;}
      }
      const entries=surface.entries(),index=entries.indexOf(entry),wrap=entry.wrap;
      const isDraft=!side.startsWith('text'),before=side==='before',afterBreak=side==='after-break';
      const mode=isDraft?DocumentCursorManager.inheritedMode():entry.text.includes('\n')?MULTI_LINE:SINGLE_LINE,original=isDraft?'':entry.text,initialValue=isDraft?initialText:entry.text+initialText;
      const hadBreak=DocumentCursorManager.hasBreak(entry);
      let runBreak=isDraft?!before&&!afterBreak&&hadBreak:hadBreak;
      const host=isDraft?document.createElement('div'):wrap,manager=global.FRBComponentLayoutManager;
      if(isDraft){
        host.className='frb-document-markdown-run frb-document-markdown-draft frb-flow-caret-overlay';
        host.dataset.lineMode=mode;host.setAttribute('cm-ignore-events','true');
        const spacer=wrap.nextElementSibling?.classList?.contains('frb-layout-break')?wrap.nextElementSibling:null;
        wrap.parentNode.insertBefore(host,before?wrap:(afterBreak&&spacer?spacer:wrap).nextSibling);
      }
      // Editing a saved run retains its width; the draft grows to S only
      // when it contains text, so arrow navigation does not reflow the row.
      host.replaceChildren();host.classList.add('frb-document-markdown-active');
      const editor=new MarkdownEditor({value:initialValue,compact:true,depth:this.depth+1,theme:this._theme,
        singleLine:mode===SINGLE_LINE,listSymbols:this.options.listSymbols,label:'文書の文章',
        /* The caret child may insert field components/frames at the
         * boundary through blockInsertHost; the host and whole-body
         * accessor are for the menu's registry source generation
         * only -- depth guards keep this editor itself from mounting
         * field components inside the prose text. */
        fieldComponentHost:this.options.fieldComponentHost,
        fieldComponentBody:()=>this._fieldComponentBodyText(),
        blockInsertHost:id=>this._insertSnippetAtDocumentCaret(id),
        onMultilineInput:()=>this.options.fieldComponentHost?.onError?.('複数行の文章は複数行モードのMarkdown Editorに貼り付けてください。')});
      if(isDraft)manager?.positionDocumentCaret?.(host,wrap,side);
      editor.mount(host);
      const resize=()=>{manager?.alignDocumentRows?.(wrap.parentNode);if(isDraft&&host.classList.contains('frb-flow-caret-overlay'))manager?.positionDocumentCaret?.(host,wrap,side);surface.notify(entry);};
      const syncRunBreak=()=>{
        if(isDraft){
          const hasText=editor.getValue()!=='';
          const changed=host.classList.contains('frb-flow-caret-overlay')===hasText;
          host.classList.toggle('frb-flow-caret-overlay',!hasText);
          host.classList.toggle('frb-flow-draft-has-text',hasText);
          if(changed){host.style.left='';host.style.top='';host.style.marginTop='';delete host.dataset.flowValueOffset;editor.resize();}
        }
        resize();
      };
      const unsub=editor.on('change',syncRunBreak);
      let operation=null;
      /* Document object selection (2026-12-30; rows and drag
       * 2026-12-31): from an empty document caret, Shift+Arrow
       * selects whole objects (component or prose) as units,
       * exactly like Shift+Arrow over characters in a text editor.
       * The selection is a boundary range inside this group; the
       * anchor is the caret boundary, Shift+Left/Right moves the
       * head one object per press, Shift+Up/Down moves it one
       * visual row (a blank row is one row, as a blank text line
       * is), and dragging from the caret moves it to the object
       * under the pointer. Opposite direction shrinks. Delete /
       * Backspace remove the selected objects (source only, never
       * the bound JSON value), Ctrl+C copies their component source,
       * Ctrl+X cuts. Pasting such blocks back at a document caret
       * inserts them as objects again (paste handler below). */
      let objectSelection=null;
      const groupEntries=()=>entries.filter(e=>e.groupKey===entry.groupKey);
      const selectionRange=()=>objectSelection?{lo:Math.min(objectSelection.anchor,objectSelection.head),hi:Math.max(objectSelection.anchor,objectSelection.head)}:null;
      const paintObjectSelection=()=>{
        const range=selectionRange();
        groupEntries().forEach((e,i)=>e.wrap.classList.toggle('frb-document-object-selected',!!range&&i>=range.lo&&i<range.hi));
        session.documentObjectSelection=range&&range.hi>range.lo?{from:range.lo,to:range.hi}:null;
      };
      const clearObjectSelection=()=>{if(!objectSelection)return;objectSelection=null;paintObjectSelection();};
      const selectedObjects=()=>{const range=selectionRange();return range?groupEntries().slice(range.lo,range.hi):[];};
      const fallbackCopyText=text=>{
        try{
          const area=document.createElement('textarea');area.value=text;
          area.style.position='fixed';area.style.opacity='0';
          document.body.append(area);area.select?.();
          document.execCommand?.('copy');area.remove();
        }catch{}
        editor.focus();
      };
      const copyObjectSelection=()=>{
        const objects=selectedObjects();if(!objects.length)return false;
        const text=objects.map(e=>e.raw).join('\n\n');
        const clipboard=global.navigator?.clipboard;
        if(clipboard?.writeText)clipboard.writeText(text).catch(()=>fallbackCopyText(text));
        else fallbackCopyText(text);
        return true;
      };
      const deleteObjectSelection=()=>{
        const range=selectionRange();if(!range||range.hi<=range.lo)return false;
        const group=groupEntries(),base=index-group.indexOf(entry);
        const objects=group.slice(range.lo,range.hi);
        session.finish(true);
        if(objects.length===1)this._deleteDocumentUnit({kind:'object',index:range.lo},base,null,surface);
        else this._deleteDocumentObjects(objects);
        return true;
      };
      const nav=(target,keepGoal=false)=>{
        /* Index correction for the commit below: a draft with text
         * inserts one object (+1); prose emptied in this session is
         * removed on commit, so later indices shift up (-1). Prose
         * that was empty from the start and is unchanged commits
         * nothing and stays (the blank row left after deleting
         * cccc), so it must not shift -- otherwise Down from that
         * blank row lands back on itself (2026-12-30). */
        const value=editor.getValue(),delta=isDraft&&value!==''?1:!isDraft&&value===''&&original!==''?-1:0;
        session.finish(true);
        if(!target)return;
        const newIndex=target.index??index;
        const shifted=newIndex>index||(before&&newIndex===index)?newIndex+delta:newIndex;
        this._gotoDocumentPosition(surface,shifted,target.side,target.outside,target.point||null,keepGoal);
      };
      const consume=e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();};
      const key=event=>{
        if(event.isComposing||event.keyCode===229||editor._composing)return;
        if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')this._verticalGoalX=null;
        const value=editor.getValue(),child=editor.cm,k=event.key.toLowerCase();
        if((event.ctrlKey||event.metaKey)&&!event.altKey&&(k==='z'||k==='y')){
          const redo=k==='y'||event.shiftKey,local=child.historySize?.();
          // A real text edit is undone inside the child first. With no
          // child history, Ctrl+Z must reach the parent document history.
          if((redo?local?.redo:local?.undo)||value!==original)return;
          consume(event);this._undoDocumentFromInline(session,redo);return;
        }
        /* An empty draft caret, or the empty blank row's own
         * session (its anchor is the row head): both are document
         * caret positions with no text to select, so Shift+Arrow
         * and Delete act on objects there. Prose with text keeps
         * native text selection. */
        if((isDraft||original==='')&&value===''){
          if(event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey
            &&['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(event.key)){
            consume(event);
            const group=groupEntries(),local=group.indexOf(entry);
            if(!objectSelection){
              const boundary=isDraft?(before?local:local+1):local;
              objectSelection={anchor:boundary,head:boundary};
            }
            if(event.key==='ArrowRight'||event.key==='ArrowLeft')
              objectSelection.head=Math.max(0,Math.min(group.length,
                objectSelection.head+(event.key==='ArrowRight'?1:-1)));
            else if(event.key==='ArrowDown'){
              const row=this._documentObjectRows(group)
                .find(r=>r.start>=objectSelection.head);
              if(row)objectSelection.head=row.end;
            }else{
              const row=this._documentObjectRows(group).slice().reverse()
                .find(r=>r.end<=objectSelection.head);
              if(row)objectSelection.head=row.start;
            }
            if(objectSelection.head===objectSelection.anchor)objectSelection=null;
            paintObjectSelection();return;
          }
          if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&(k==='c'||k==='x')&&objectSelection){
            consume(event);copyObjectSelection();
            if(k==='x')deleteObjectSelection();
            return;
          }
          if(objectSelection&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
            if(event.key==='Delete'||event.key==='Backspace'){consume(event);deleteObjectSelection();return;}
            if(event.key==='Escape'){consume(event);clearObjectSelection();return;}
            if(!event.shiftKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
              // Collapse to the selection edge, text-editor style.
              consume(event);
              const range=selectionRange(),group=groupEntries(),base=index-group.indexOf(entry);
              clearObjectSelection();
              if(event.key==='ArrowLeft'||event.key==='ArrowUp')
                this._gotoDocumentPosition(surface,base+range.lo,'before');
              else if(range.hi<group.length)this._gotoDocumentPosition(surface,base+range.hi,'before');
              else this._gotoDocumentPosition(surface,base+range.hi-1,'after');
              return;
            }
            // Typing / Enter starts prose at the caret; the objects
            // stay, only the selection paint goes away.
            if(event.key.length===1||event.key==='Enter')clearObjectSelection();
          }
        }
        if(event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
        const p=child.getCursor?.()||{line:0,ch:value.length};
        const selected=child.somethingSelected?.()||false,
          atStart=!selected&&p.line===0&&p.ch===0,
          atEnd=!selected&&p.line===child.lastLine()&&p.ch===child.getLine(p.line).length;
        if(event.key==='Enter'&&(isDraft&&value===''||mode===SINGLE_LINE)){
          consume(event);
          if(value===''){
            // Enter moves onto the next document row, and Backspace
            // merges it back. Never create a newline-only Markdown run.
            if(before||afterBreak){
              operation={kind:'blank-row'};session.finish(true);
              const blank=surface.entries()[index+(before?0:1)];
              if(blank?.flow)this._openFlowMarkdown(blank,null,'after-break');
              return;
            }
            operation={kind:'break',value:true};
            session.finish(true);
            const current=surface.entries()[index];
            if(current)this._openFlowMarkdown(current,null,'after-break');
          }else{
            const from=child.getCursor?.('from')||p,to=child.getCursor?.('to')||p;
            operation={kind:'split',head:value.slice(0,from.ch),tail:value.slice(to.ch)};
            session.finish(true);
            const at=index+(isDraft&&!before?1:0),all=surface.entries();
            const next=all[at+1];
            if(operation.tail&&next?.flow)this._openFlowMarkdown(next,null,'text-start');
            else if(all[at])this._openFlowMarkdown(all[at],null,'after-break');
          }return;
        }
        if(!isDraft&&value===''&&original===''&&((event.key==='Backspace'&&atStart)||(event.key==='Delete'&&atEnd))){
          /* A blank row is an empty prose object. Backspace at its
           * head and Delete at its end delete the row itself
           * (2026-12-30): before this, Backspace fell through to the
           * empty child editor and did nothing, and Delete only
           * cleared the row's break, after which the caret landed at
           * the far end of the next control. Only an originally
           * empty run takes this path; text deleted in this session
           * keeps the clear-run-break / commit semantics below. */
          consume(event);
          const sameGroup=entries.filter(e=>e.groupKey===entry.groupKey),local=sameGroup.indexOf(entry),base=index-local;
          session.finish(true);
          this._deleteDocumentUnit({kind:'object',index:local},base,event.key==='Delete'?'following':'previous',surface);
          return;
        }
        if(!isDraft&&event.key==='Delete'&&atEnd&&hadBreak){
          consume(event);runBreak=false;operation={kind:'clear-run-break'};
          session.finish(true);const current=surface.entries()[index];
          if(current)this._openFlowMarkdown(current,null,'after');
          return;
        }
        if(isDraft&&value===''&&(event.key==='Backspace'||event.key==='Delete')){
          consume(event);
          const sameGroup=entries.filter(e=>e.groupKey===entry.groupKey),local=sameGroup.indexOf(entry),base=index-local;
          const action=DocumentCursorManager.deletion(sameGroup,local,side,event.key);
          if(action){
            const target=sameGroup[action.index];
            const landing=event.key==='Delete'&&target?.flow&&target.text===''?'following':null;
            session.finish(true);this._deleteDocumentUnit(action,base,landing,surface);
          }
          return;
        }
        if((event.key==='ArrowLeft'&&atStart)||(event.key==='ArrowRight'&&atEnd)){
          consume(event);const direction=event.key==='ArrowLeft'?-1:1;
          const currentSide=isDraft?side:direction<0?'before-text':'text-end';
          const sameGroup=entries.filter(e=>e.groupKey===entry.groupKey),local=sameGroup.indexOf(entry),base=index-local;
          let dest;
          if(!isDraft&&direction>0)dest={index,side:'after'};
          else if(isDraft&&value!==''&&direction<0)dest={index,side:before?'before':'after'};
          else if(!isDraft&&direction<0)dest=local===0?{index,side:'before'}:{index:index-1,side:DocumentCursorManager.hasBreak(entries[index-1])?'after-break':'after'};
          else {const d=DocumentCursorManager.step(sameGroup,local,currentSide,direction);dest=d.outside?{index,outside:d.outside}:{...d,index:base+d.index};}
          if(isDraft&&value!==''&&direction>0){
            session.finish(true);
            const inserted=surface.entries()[index+(before?0:1)];
            if(inserted?.flow)this._openFlowMarkdown(inserted,null,'after');
          }else nav(dest);return;
        }
        if((event.key==='ArrowUp'&&p.line===0||event.key==='ArrowDown'&&p.line===child.lastLine())&&!selected){
          const sameGroup=entries.filter(e=>e.groupKey===entry.groupKey),base=index-sameGroup.indexOf(entry);
          const coords=child.cursorCoords?.(p,'window'),hostRect=host.getBoundingClientRect?.();
          const caretX=coords?.left??hostRect?.left??0;
          const caretY=coords?.top??((hostRect?.top??0)-Number(host.dataset.flowValueOffset||0));
          /* Goal column: repeated Up/Down through a short row
           * returns to the original column, as in a text editor. */
          const goalX=this._verticalGoalX??caretX;this._verticalGoalX=goalX;
          const target=DocumentCursorManager.vertical(sameGroup,host,event.key==='ArrowUp'?-1:1,{x:goalX,y:caretY});
          if(target){consume(event);nav({...target,index:base+target.index},true);}
          else if(value===''){consume(event);nav({index,outside:event.key==='ArrowUp'?-1:1},true);}
        }
      };
      host.addEventListener('keydown',key,true);
      /* Pasting copied document objects back: when the clipboard is
       * only field/prose component blocks (what Ctrl+C on an object
       * selection puts there), insert them as objects at the caret
       * boundary instead of as literal marker text inside a prose
       * draft. A real comment pastes as an object too (it is one
       * on every surface); ordinary text and broken/unregistered
       * component claims are left to the child editor untouched. */
      const paste=event=>{
        if(!isDraft||editor.getValue()!==''||this._readonly||!this._enabled)return;
        const text=event.clipboardData?.getData?.('text/plain')||'';
        if(!text.includes('<!--')&&!/<(?:box|fieldset|diagram)[ >]/.test(text))return;
        const lines=normalized(text.trim()).split('\n');
        const fences=fenceInfo(lines);
        /* A copied box/fieldset/diagram pastes back as an object
         * too, like a copied control or prose run: frame blocks at
         * the paste top level count, objects inside them are their
         * content, not separate paste units. */
        const structure=documentStructure(lines,{});
        const layoutBlocks=[...new Set(structure.layouts?.values()||[])];
        const frames=layoutBlocks
          .filter(b=>!layoutBlocks.some(o=>o!==b&&b.start>o.start&&b.end<b.end))
          .map(block=>({block,raw:lines.slice(block.start,block.end+1).join('\n')}));
        const inFrame=item=>frames.some(f=>
          item.block.start>f.block.start&&item.block.end<f.block.end);
        const scanned=[...(global.FRBFieldRegistry?.scan(lines.join('\n'),{fences})||[]),
          ...flowRuns(lines,fences),...commentItems(lines,structure),
          ...frames].filter(item=>!inFrame(item));
        if(!scanned.length||scanned.some(item=>item.error))return;
        const covered=new Set();
        for(const item of scanned)for(let i=item.block.start;i<=item.block.end;i++)covered.add(i);
        if(lines.some((line,i)=>line.trim()&&!covered.has(i)))return;
        consume(event);
        const source=lines.join('\n'),count=scanned.length;
        session.finish(true);
        const range=entry.range();if(!range)return;
        if(before)surface.replaceRange(range.from,range.from,source+'\n\n','frb-document-object-paste');
        else surface.replaceRange(range.to,range.to,'\n\n'+source,'frb-document-object-paste');
        const all=surface.entries();
        if(before){
          const target=all[index+count];
          if(target?.canEdit?.())this._openFlowMarkdown(target,null,'before');
          else if(all[index+count-1]?.canEdit?.())this._openFlowMarkdown(all[index+count-1],null,'after');
        }else{
          const target=all[index+count];
          if(target?.canEdit?.())this._openFlowMarkdown(target,null,'after');
        }
      };
      host.addEventListener('paste',paste,true);
      const dispose=()=>{unsub();host.removeEventListener('keydown',key,true);host.removeEventListener('paste',paste,true);clearObjectSelection();host.classList.remove('frb-document-markdown-active');
        if(this._objectDrag?.session===session&&!this._objectDrag.converting)this._cancelObjectDrag();};
      /* Rewriting this run keeps its width; a run born in this
       * session (draft, split tail, inserted blank row) starts
       * auto, the prose default. */
      const source=(value,broken,keepSize=!isDraft)=>
        flowSource(value,broken,{mode,size:keepSize?entry.size:undefined});
      const session=this._startInline(host,editor,()=>{
        const value=editor.getValue();
        if(!entry.canEdit())throw Error('編集中の文書が変わりました。文章を確定できません。');
        const originalWithBreak=broken=>this._sourceWithDocumentBreak(entry,broken);
        if(operation?.kind==='break'){
          /* Enter after deleting the run's text (select + Delete,
           * still uncommitted in the child) must commit the deletion
           * together with the break. Returning null when the break
           * already existed, or rewriting the original source,
           * resurrects the deleted text (zombie cccc, 2026-12-30).
           * The emptied run stays as the blank row Enter moved past. */
          if(!isDraft&&value===''&&original!=='')return ()=>entry.replace(source('',operation.value));
          if(operation.value===hadBreak)return null;
          if(!operation.value&&entry.flow&&entry.text==='')return ()=>entry.replace('');
          return ()=>entry.replace(originalWithBreak(operation.value));
        }
        const parts=operation?.kind==='blank-row'?[source('',true,false)]:operation?.kind==='split'?[source(operation.head,true),...(operation.tail?[source(operation.tail,runBreak,false)]:[])]:value!==''?[source(value,runBreak)]:[];
        const result=parts.join('\n\n');
        if(isDraft){
          if(!result)return null;
          if(before)return ()=>entry.replace(result+'\n\n'+entry.raw);
          // If text is inserted before a break, the break moves to the
          // inserted object. Text after a break leaves the old row intact.
          return ()=>entry.replace((hadBreak&&!afterBreak?originalWithBreak(false):entry.raw)+'\n\n'+result);
        }
        if(!operation&&value===original)return null;
        if(!result&&runBreak){
          const prev=entries[index-1];
          if(prev?.canEdit()&&prev.groupKey===entry.groupKey){
            const end=entry.range().to,start=prev.range().from;
            const replacement=this._sourceWithDocumentBreak(prev,true);
            return ()=>surface.replaceRange(start,end,replacement,'frb-markdown-flow');
          }
          // Keep a deliberately empty row boundary if there is no field to transfer it to.
          return ()=>entry.replace(source('',true));
        }
        return ()=>entry.replace(result);
      },()=>{dispose();if(isDraft)host.remove();else{entry.preview();this._bindMarkdownRunLayout(entry);}resize();},()=>{
        editor.resize();editor.focus();
        if(point)editor.cm.setCursor(editor.cm.coordsChar({left:point.x,top:point.y},'window'));
        else if(side==='text-start')editor.cm.setCursor(0,0);
        else editor.cm.setCursor(editor.cm.lastLine(),editor.cm.getLine(editor.cm.lastLine()).length);
        syncRunBreak();
      });
      session.flowEntry=entry;session.flowSide=side;session.onDispose=()=>{dispose();if(isDraft)host.remove();};
      session.documentObjectSelection=null;
      /* Pointer drag port: the drag tracker (armed at the caret
       * mousedown) sets the same boundary selection Shift+Arrow
       * builds, so paint, Delete and copy share one path. */
      session.setDocumentObjectSelection=(anchor,head)=>{
        objectSelection=anchor===head?null:{anchor,head};
        paintObjectSelection();
      };
    }
    _syncLogosWidgets(lines,fences){
      const cm=this.cm,host=this.options.logosHost,mode=this._mode,used=new Set();
      if(!host||this.depth||this.options.compact||!global.FRBLogosWagamama||!global.FRBLogosEditor){this._clearLogosPaint();return used;}
      // Initial syntax: a top-level closed logos fence containing one command.
      // Multiline/unclosed/nested blocks stay ordinary Markdown code.
      const candidates=new Map();
      for(const [i,f] of fences){const b=f.block;if(i!==b.start||!b.closed||b.owner||b.sourceIndent||b.end-i>2||!/^(`{3,}|~{3,})logos[ \t]*$/u.test(lines[i]))continue;const raw=lines.slice(i,b.end+1).join('\n');candidates.set(i,{block:b,raw,expression:lines.slice(i+1,b.end).join('\n')});}
      const retained=[];
      for(const entry of this._logosMarks){
        const range=entry.mark?.find(),candidate=range&&candidates.get(range.from.line);
        // A component may open its own Logos source while the document stays
        // in Live Preview. The flag rides on the entry and is handed to the
        // replacement entry when toggling forces a repaint.
        const effective=mode==='source'||entry.localSource?'source':'live-preview';
        if(candidate&&entry.mode!==effective&&entry.raw===candidate.raw){candidate.localSource=!!entry.localSource;candidate.focusLocal=!!entry.focusLocal;}
        if(candidate&&entry.mode===effective&&entry.raw===candidate.raw&&range.from.ch===0&&range.to.line===candidate.block.end&&range.to.ch===lines[range.to.line].length){
          entry.component?.setDisabled?.(this._readonly||!this._enabled);entry.updateLayout?.();retained.push(entry);candidates.delete(range.from.line);for(let j=range.from.line;j<=range.to.line;j++)used.add(j);this._findWidgets.push({block:candidate.block,wrap:entry.wrap});
        }else{entry.cancelDrag?.();entry.component?.destroy();entry.mark?.clear();}
      }
      this._logosMarks=retained;
      for(const {block,raw,expression,localSource,focusLocal} of candidates.values()){
        const effective=mode==='source'||localSource?'source':'live-preview';
        const wrap=document.createElement('div');wrap.className='frb-logos-block frb-source-object';wrap.dataset.frbLogosMode=effective;wrap.setAttribute('cm-ignore-events','true');wrap.setAttribute('data-frb-editor-enter','true');
        const entry={mode:effective,localSource:!!localSource,focusLocal:!!focusLocal,raw,wrap,mark:null,component:null};this._logosMarks.push(entry);
        const marker=(from,to)=>cm.markText(from,to,{replacedWith:wrap,clearOnEnter:false});
        entry.mark=marker(pos(block.start,0),pos(block.end,lines[block.end].length));
        let queued=false;const notify=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(this.cm===cm&&entry.mark?.find())entry.mark.changed();});};
        if(effective==='source'){
          const opening=document.createElement('div'),closing=document.createElement('div'),editorHost=document.createElement('div'),notice=document.createElement('small');
          opening.className=closing.className='frb-logos-fence';opening.textContent=lines[block.start];closing.textContent=lines[block.end];notice.className='frb-logos-source-notice';notice.setAttribute('role','status');notice.hidden=true;wrap.append(opening,editorHost,closing,notice);
          const names=[],catalog={qiita:{roots:[],definitions:[]},work:null,context:{},namedSets:names};
          const message=text=>{notice.textContent=text||'';notice.hidden=!text;notify();};
          entry.component=global.FRBLogosEditor.mount(editorHost,{catalog,historyStore:host.historyStore,initialValue:expression,placeholder:'超わがままセット(名前)',disabled:this._readonly||!this._enabled,onNotice:message,
            onChange:next=>{
              const r=entry.mark?.find();if(!r||this.cm!==cm||this._readonly||!this._enabled||/[\r\n]/.test(next)||cm.getRange(r.from,r.to)!==entry.raw)return;
              const input=entry.component.getControlElement(),focus=input===document.activeElement,selection=[input.selectionStart,input.selectionEnd],newRaw=opening.textContent+'\n'+next+'\n'+closing.textContent;if(newRaw===entry.raw)return;
              const format=this._layoutFormat('component',r.from,r.to,entry.raw);
              cm.operation(()=>{entry.mark.clear();entry.raw=newRaw;if(format)this._pendingLayout={kind:'component',format,origin:'frb-logos-source'};cm.replaceRange(newRaw,r.from,r.to,'frb-logos-source');entry.mark=marker(r.from,pos(r.from.line+2,closing.textContent.length));});
              // Undo/redo and F12 always see the CodeMirror source, not a second
              // editable copy. Preserve focus when CM replaces the line widget.
              if(focus&&entry.mark?.find()){input.focus({preventScroll:true});input.setSelectionRange(...selection);}
              message('');
            },onSubmit:async value=>{try{global.FRBLogosWagamama.parse(value);await host.historyStore.add('history',value);if(entry.mark?.find())message('Logos記述を確認しました。');}catch(e){if(entry.mark?.find())message(e.message);}}});
          if(entry.localSource&&mode!=='source'){
            const back=global.FRBMarkdownCore.previewButton(document.createElement('button'),'コンポーネント表示に戻る');back.classList.add('frb-logos-source-toggle','frb-logos-source-close');back.setAttribute('aria-pressed','true');
            back.onclick=()=>{entry.localSource=false;entry.focusLocal=false;this._dirtyPaint=true;this._paint();};
            const controls=global.FRBMarkdownCore.componentControls(back);controls.classList.add('frb-controls-above','frb-controls-always');wrap.append(controls);
            this._addSourceCopy(wrap,()=>wrap.isConnected?raw:null,controls);
          }
          if(entry.focusLocal){entry.focusLocal=false;queueMicrotask(()=>{if(entry.mark?.find())entry.component?.getControlElement?.()?.focus({preventScroll:true});});}
          host.request('explorer/sets').then(items=>{if(entry.mark?.find()&&Array.isArray(items))names.splice(0,names.length,...items.map(item=>item.name).filter(n=>typeof n==='string'));}).catch(e=>{if(entry.mark?.find())message('セット一覧取得失敗: '+e.message);});
        }else{
          // The host owns the exact Markdown fence; the Logos asset owns only its rendered content.
          const inner=document.createElement('div');inner.className='frb-document-component-content';wrap.append(inner);
          const edit=global.FRBMarkdownCore.sourceButton(document.createElement('button'),'Logos原文を編集');edit.classList.add('frb-logos-source-toggle');edit.setAttribute('aria-pressed','false');edit.disabled=!this._enabled||this._readonly;
          edit.onclick=()=>{if(!this._enabled||this._readonly)return;entry.localSource=true;entry.focusLocal=true;this._dirtyPaint=true;this._paint();};
          const controls=global.FRBMarkdownCore.componentControls(edit);controls.classList.add('frb-controls-above');wrap.append(controls);
          this._addSourceCopy(wrap,()=>wrap.isConnected?raw:null,controls);
          entry.component=global.FRBLogosWagamama.mount(inner,{expression,registry:host.registry,request:host.request,onResize:notify});
          if(this._layoutStore)this._bindComponentLayout(entry,inner,marker,notify);
        }
        for(let j=block.start;j<=block.end;j++)used.add(j);this._findWidgets.push({block,wrap});notify();
      }
      return used;
    }
    // A generic document-component frame. The content knows nothing about
    // document layout, pointer resizing or the location of the layout store.
    _bindComponentLayout(entry,inner,marker,notify){
      const cm=this.cm,wrap=entry.wrap,L=global.FRBDocumentLayout;
      wrap.dataset.documentLayout='true';wrap.classList.add('frb-document-component');
      const button=document.createElement('button'),grip=document.createElement('button');button.type=grip.type='button';button.className='frb-component-layout-button';grip.className='frb-component-resize-grip';button.textContent='⚙';button.title='コンポーネントのサイズ・配置';grip.title='コンポーネントのサイズ変更';button.setAttribute('aria-label',button.title);grip.setAttribute('aria-label',grip.title);const controls=wrap.querySelector(':scope>.frb-component-controls');if(controls)controls.append(button);else wrap.append(button);wrap.append(grip);
      const range=()=>entry.mark?.find(),editable=()=>this.cm===cm&&this._enabled&&!this._readonly&&!!range();
      const current=()=>{const r=range();return r?this._layoutFormat('component',r.from,r.to,entry.raw)||{}:{};};
      const style=format=>{const width=format.width||'100%',height=format.height||'',align=format.align||'left',overflow=format.height?'auto':'';if(wrap.style.width===width&&wrap.style.height===height&&wrap.dataset.componentAlign===align&&inner.style.overflow===overflow)return;wrap.style.width=width;wrap.style.height=height;wrap.dataset.componentAlign=align;inner.style.overflow=overflow;notify();};
      entry.updateLayout=()=>{button.disabled=grip.disabled=!editable();if(!entry.cancelDrag)style(current());};
      const save=format=>{if(!editable())return;const r=range();cm.operation(()=>{entry.mark.clear();this._writeLayout('component',r.from,r.to,entry.raw,format);entry.mark=marker(r.from,r.to);});entry.updateLayout();};
      button.onclick=()=>{if(!editable())return;const format=current();L.dialog('コンポーネントのサイズ・配置',[
        {key:'width',label:'幅（px または %）',value:format.width,placeholder:'自動',validate:L.width},
        {key:'height',label:'高さ（px）',value:format.height,placeholder:'自動',validate:v=>/^[1-9]\d{0,4}px$/.test(v)&&parseInt(v)<=10000},
        {key:'align',label:'配置',value:format.align,options:L.alignmentOptions}
      ],values=>save(Object.fromEntries(Object.entries(values).filter(([,value])=>value))));};
      grip.addEventListener('pointerdown',e=>{
        if(e.button!==0||!editable()||entry.cancelDrag)return;e.preventDefault();e.stopPropagation();
        const id=e.pointerId,rect=wrap.getBoundingClientRect(),format=current(),x=e.clientX,y=e.clientY;let width=rect.width,height=rect.height,moved=false;
        const move=ev=>{if(ev.pointerId!==id)return;ev.preventDefault();ev.stopPropagation();width=Math.round(Math.min(10000,Math.max(180,rect.width+ev.clientX-x)));height=Math.round(Math.min(10000,Math.max(80,rect.height+ev.clientY-y)));moved=moved||Math.abs(ev.clientX-x)+Math.abs(ev.clientY-y)>2;style({...format,width:width+'px',height:height+'px'});};
        const finish=(ev,commit)=>{if(ev&&ev.pointerId!==id)return;grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',up);grip.removeEventListener('pointercancel',cancel);grip.removeEventListener('lostpointercapture',cancel);global.removeEventListener('blur',abort);entry.cancelDrag=null;wrap.classList.remove('frb-component-resizing');try{if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);}catch{}if(commit&&moved&&editable())save({...format,width:width+'px',height:height+'px'});else style(format);};
        const up=ev=>finish(ev,true),cancel=ev=>finish(ev,false),abort=()=>finish(null,false);entry.cancelDrag=abort;wrap.classList.add('frb-component-resizing');grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up);grip.addEventListener('pointercancel',cancel);grip.addEventListener('lostpointercapture',cancel);global.addEventListener('blur',abort);grip.setPointerCapture(id);
      });entry.updateLayout();
    }
    /* Inner entries of a retained box group survive paint: the box
     * DOM is not rebuilt, so disposing its controls would strand
     * them. Retained surfaces are compacted with ordinals remapped,
     * because caret code re-resolves by ordinal. */
    /* Compact retained surfaces and remap ordinals, so the array
     * never grows holes across paints and ordinal identity (the
     * caret's re-resolution key) stays dense and stable. */
    _retainBoxSurfaces(keep){
      for(const surface of this._boxSurfaces||[])
        if(surface&&!keep(surface)){
          surface.node?._frbSegmentRowObserver?.disconnect();
          if(surface.node)surface.node._frbSegmentRowObserver=null;
        }
      const kept=(this._boxSurfaces||[]).filter(surface=>surface&&keep(surface));
      kept.forEach((surface,i)=>{surface.ordinal=i;
        if(surface.node)surface.node._boxSurfaceOrdinal=i;});
      this._boxSurfaces=kept;
    }
    _disposeBoxInner(wrap){
      for(const entry of [...(this._boxFieldEntries||[])])
        if(wrap.contains?.(entry.wrap))this._disposeBoxFieldEntry(entry);
      this._retainBoxSurfaces(surface=>!wrap.contains?.(surface.node));
    }
    _clearPaint(){
      const retainedBoxes=(this._fieldComponentMarks||[]).filter(e=>e.box).map(e=>e.wrap);
      const insideRetained=node=>retainedBoxes.some(w=>w.contains?.(node));
      for(const entry of this._boxFieldEntries||[])
        if(!insideRetained(entry.wrap)){entry.unsubscribe?.();entry.adapter?.destroy();}
      this._boxFieldEntries=(this._boxFieldEntries||[]).filter(e=>insideRetained(e.wrap));
      this._retainBoxSurfaces(surface=>insideRetained(surface.node));
      this.root?.querySelectorAll('.frb-doc-properties').forEach(x=>x.disposePropertyCombo?.());this._propertyPopup?.destroy();this._propertyPopup=null;this._inlineEdit?.dispose();for(const grid of this._grids)grid.dispose();this._grids=[];for(const mark of this._marks)mark.clear();for(const [handle,cls] of this._classes)this.cm.removeLineClass(handle,'text',cls);this._marks=[];this._classes=[];this._findWidgets=[];}
    _line(i,cls){const name='frb-'+cls;const h=this.cm.addLineClass(i,'text',name);this._classes.push([h,name]);}
    _mark(i,a,b,options){if(a>=b)return;this._marks.push(this.cm.markText(pos(i,a),pos(i,b),options));}
    _syntax(i,a,b,active,replacement,listPrefix=null){
      if(active){this._mark(i,a,b,{className:'frb-syntax'});return;}
      const opt={collapsed:true,clearOnEnter:true};
      if(replacement){const span=document.createElement('span');span.className='frb-marker';span.textContent=replacement;if(listPrefix){span.classList.add('frb-list-prefix');span.style.width=listPrefix.width+'ch';span.style.paddingInlineStart=listPrefix.indent+'ch';}opt.replacedWith=span;}
      this._mark(i,a,b,opt);
    }
    _task(i,ch,checked,active){
      if(active){this._mark(i,ch,ch+3,{className:'frb-syntax'});return;}
      const input=document.createElement('input');input.type='checkbox';input.checked=checked;input.className='frb-task';input.disabled=this._readonly||!this._enabled;input.setAttribute('aria-label','タスクの完了状態');
      input.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
      input.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(this._readonly||!this._enabled)return;const raw=this.cm.getLine(i).slice(ch,ch+3);if(!/^\[[ xX]\]$/.test(raw))return;this.cm.replaceRange(raw[1]===' '?'[x]':'[ ]',pos(i,ch),pos(i,ch+3),'+input');});
      this._mark(i,ch,ch+3,{replacedWith:input,clearOnEnter:true});
    }
    /* One comment rendering for every surface: the marker, the
     * common controls cluster, click-to-edit of the body only
     * (the <!-- --> form is re-applied on commit) and the bounded
     * source editor. The caller owns where the source lands --
     * a CodeMirror range on the Body paint path, an entry
     * replace on a document surface. */
    _renderCommentInto(wrap,{text,original,canEdit,applyText,applySource}){
      wrap.className='frb-comment-preview frb-source-object';
      const marker=global.FRBCommentComponent.render({text});wrap.append(marker);
      const controls=global.FRBMarkdownCore.componentControls();wrap.append(controls);
      const label=marker.querySelector('.frb-comment-marker-text');
      if(label)this._inlineTextTarget(label,{value:text,label:'コメント',identity:'comment:'+text,canEdit,overlay:true,sourceExpansion:true,sourceExpansionControls:controls,autoGrow:true,multiline:true,validate:v=>!v.includes('-->'),render:()=>{label.textContent=text||'コメント';},apply:next=>applyText(global.FRBCommentComponent.serialize(next)),after:()=>wrap.dispatchEvent(new Event('frb-diagram-resize'))});
      const edit=document.createElement('button');global.FRBMarkdownCore.sourceButton(edit,'コメントの原文を編集');edit.disabled=!this._enabled;controls.append(edit);
      this._bindBlockSource(wrap,edit,{original,label:'コメントの原文',canEdit,readOnly:this._readonly,validate:next=>{const ls=next.split('\n');const parsed=global.FRBCommentComponent.parse(ls.map(l=>l.replace(/^[ \t]*/,'')));return !!parsed&&parsed.end===ls.length-1;},controls,apply:applySource});
    }
    /* A comment entry on a document surface (Body group or frame
     * segment): hidden comments stay entries with an empty wrap,
     * so the caret, selection and deletion still see the object
     * while nothing paints, exactly like the Body widget. */
    _bindCommentObject(entry){
      const wrap=entry.wrap;
      entry.commentVisible=this._commentsVisible!==false;
      wrap.setAttribute('cm-ignore-events','true');
      if(!entry.commentVisible){wrap.className='frb-comment-hidden';return;}
      this._renderCommentInto(wrap,{text:entry.text,original:entry.raw,
        canEdit:()=>entry.canEdit()&&!entry.readOnly,
        applyText:next=>entry.replace(next),
        applySource:next=>entry.replace(next)});
    }
    _commentPreview(block,lines){
      const cm=this.cm,from=pos(block.start,0),to=pos(block.end,lines[block.end].length),original=lines.slice(block.start,block.end+1).join('\n');
      if(!this._commentsVisible){const wrap=document.createElement('span');wrap.className='frb-comment-hidden';this._markWidget(block,lines,wrap);return;}
      const wrap=document.createElement('span');
      this._renderCommentInto(wrap,{text:block.text,original,
        canEdit:()=>!this._readonly&&this._enabled&&cm.getRange(from,to)===original,
        applyText:next=>cm.replaceRange(indentBlock(next,block.sourceIndent||0),from,to,'frb-comment-inline'),
        applySource:next=>cm.replaceRange(next,from,to,'frb-comment-source')});
      this._markWidget(block,lines,wrap);
    }
    _htmlPreview(block,lines){
      const wrap=document.createElement('span');wrap.className='frb-html-preview frb-source-object frb-html-'+block.kind;const cm=this.cm;
      const from=pos(block.start,0),to=pos(block.end,lines[block.end].length),original=lines.slice(block.start,block.end+1).join('\n');
      const canEdit=()=>!this._readonly&&this._enabled&&cm.getRange(from,to)===original;
      const resize=()=>wrap.dispatchEvent(new Event('frb-diagram-resize'));
      const edit=document.createElement('button');edit.className='frb-block-edit';global.FRBMarkdownCore.sourceButton(edit,'原文を編集');edit.disabled=!this._enabled;wrap.append(edit);
      this._bindBlockSource(wrap,edit,{original,canEdit:()=>this._enabled&&cm.getRange(from,to)===original,readOnly:this._readonly,apply:next=>cm.replaceRange(next,from,to,'frb-html-source')});
      if(block.kind==='readme'){
        // Parse inside an inert template, then build fresh allowlisted elements.
        // Never attach the original HTML, arbitrary attributes, or handlers.
        const template=document.createElement('template');template.innerHTML=original;
        const body=document.createElement('div');body.className='frb-readme-html';wrap.append(body);
        const tags=new Set(['div','h1','h2','h3','h4','h5','h6','p','br','strong','b','em','i','sub','sup','img','a']);
        const drop=new Set(['script','style','iframe','object','embed','svg','math','form','link','meta','base','template']);
        const host=this.options.template;
        const copy=(src,parent)=>{
          if(src.nodeType===3){parent.append(document.createTextNode(src.textContent));return;}
          if(src.nodeType!==1)return;
          const tag=src.localName.toLowerCase();if(drop.has(tag))return;
          if(!tags.has(tag)){for(const child of src.childNodes)copy(child,parent);return;}
          const node=document.createElement(tag);
          const align=src.getAttribute('align');if(['left','center','right'].includes(align))node.style.textAlign=align;
          if(tag==='a'){
            const href=src.getAttribute('href')||'';
            for(const [key,value] of Object.entries(global.FRBMarkdownCore.linkAttributes(href)))node.setAttribute(key,value);
            // Only the existing Ctrl+click handler may navigate to external URLs.
            node.className='frb-readme-link';
          }
          if(tag==='img'){
            node.alt=src.getAttribute('alt')||'';node.referrerPolicy='no-referrer';
            for(const key of ['width','height']){const value=src.getAttribute(key);if(/^\d{1,4}$/.test(value||'')&&Number(value)>0)node.setAttribute(key,value);}
            const url=src.getAttribute('src')||'';
            node.addEventListener('load',resize);node.addEventListener('error',resize);
            if(/^https?:\/\//i.test(url)){
              try{const u=new URL(url);if(!u.username&&!u.password)node.src=u.href;}catch{}
            }else if(/^data:image\/(?:png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(url))node.src=url;
            else if(host&&url&&!/^[a-z][a-z0-9+.-]*:/i.test(url)&&!/^[/\\]{2}/.test(url)){
              host.request('/api/images/reference?'+new URLSearchParams({path:url})).then(r=>{if(node.isConnected)node.src=r.data;}).catch(()=>{});
            }
          }
          for(const child of src.childNodes)copy(child,node);parent.append(node);
        };
        for(const child of template.content.childNodes)copy(child,body);
        wrap.classList.add('frb-readme-preview');
        const single=body.children.length===1&&body.firstElementChild?.tagName==='IMG'&&!Array.from(body.childNodes).some(n=>n.nodeType===3&&n.textContent.trim());
        if(single&&this._layoutStore){
          const image=body.firstElementChild;let format=this._layoutFormat('image',from,to,original);
          const apply=()=>{image.style.width=format?.width||'';image.style.height=format?.width?'auto':'';image.style.display=format?.align?'block':'';image.style.marginLeft=format?.align==='center'||format?.align==='right'?'auto':'';image.style.marginRight=format?.align==='center'?'auto':format?.align==='right'?'0':'';resize();};
          const open=()=>{if(!canEdit()||this._inlineEdit)return;this._imageLayoutDialog(format,next=>{if(this._writeLayout('image',from,to,original,next)){format=next;apply();}});};
          const button=document.createElement('button');button.type='button';button.className='frb-html-image-format-toggle';button.textContent='⚙';button.title='画像のサイズ・配置';button.setAttribute('aria-label',button.title);button.disabled=this._readonly||!this._enabled;wrap.append(button);wrap.dataset.documentLayout='true';
          button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open();});body.addEventListener('contextmenu',e=>{if(canEdit()){e.preventDefault();e.stopPropagation();open();}});apply();
        }
      }else if(block.kind==='details'){
        const details=document.createElement('details'),summary=document.createElement('summary'),label=document.createElement('span');label.className='frb-details-label';label.textContent=block.summary||' ';summary.append(label);details.append(summary);wrap.append(details);
        const key=JSON.stringify([block.start,lines.slice(block.start,block.end+1)]);details.open=this._detailsState.get(key)??block.open;
        const change=(nextLines,origin)=>{this._detailsState.set(JSON.stringify([block.start,nextLines]),details.open);cm.replaceRange(nextLines.join('\n'),from,to,origin);};
        summary.title='開閉：三角マーク / タイトル編集：文字をクリック';
        summary.addEventListener('mousedown',e=>{if(!e.target.closest('input')){e.preventDefault();e.stopPropagation();}});
        summary.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!this._enabled||this._inlineEdit)return;details.open=!details.open;this._detailsState.set(key,details.open);resize();});
        const summaryPrefix=/^\s*<details(?: open)?>\s*<summary>/.exec(lines[block.start])[0];
        this._inlineTextTarget(label,{value:block.summary,label:'折り畳みのタイトル',identity:'details-title:'+block.summary,canEdit,overlay:true,sourceExpansion:true,validate:v=>!/[<>]/.test(v),render:()=>{label.textContent=block.summary||' ';},apply:next=>{const all=lines.slice(block.start,block.end+1);all[0]=summaryPrefix+next+all[0].slice(summaryPrefix.length+block.summary.length);change(all,'frb-details-title');},after:resize});
        const body=document.createElement('div');body.className='frb-details-body';details.append(body);
        // A fenced code block remains a code block while editing. Each visible
        // segment owns only its source span; blank lines and fences are untouched.
        const inner=block.inner, fences=fenceInfo(inner);
        const changePart=(start,end,next,origin)=>{const all=lines.slice(block.start,block.end+1);all.splice(1+start,end-start,...indentBlock(next,block.sourceIndent||0).split('\n'));change(all,origin);};
        for(let i=0;i<inner.length;){const f=fences.get(i);
          if(f?.fence&&f.block.start===i&&f.block.closed){const start=i+1,end=f.block.end,raw=inner.slice(start,end).join('\n');
            const language=inner[i].replace(/^ {0,3}(?:`{3,}|~{3,})[ \t]*/, '').trim().split(/\s+/)[0];const pre=document.createElement('pre');pre.className='frb-detail-code';const render=()=>{if(this.options.compact)pre.textContent=raw||' ';else global.FRBMarkdownCore.renderCode(pre,raw,language);};render();body.append(pre);
            this._inlineTextTarget(pre,{value:raw,label:'折り畳みのコード',identity:'details-code:'+i+':'+raw,canEdit,overlay:true,sourceExpansion:true,code:true,multiline:true,validate:v=>!v.split('\n').some(l=>/^ {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(l)),render,apply:next=>changePart(start,end,next,'frb-details-code'),after:resize});i=end+1;continue;
          }
          const start=i;while(i<inner.length){const q=fences.get(i);if(q?.fence&&q.block.start===i&&q.block.closed)break;i++;}const end=i,raw=inner.slice(start,end).join('\n');
          const segment=document.createElement('div');segment.className='frb-detail-text';if(!raw.trim()&&(start!==0||end!==inner.length))segment.classList.add('frb-detail-blank');const render=()=>{segment.textContent=raw||' ';};render();body.append(segment);
          // Blank padding remains non-editable, so clicking code never edits fences.
          if(raw.trim()||(!body.querySelector('.frb-detail-code')&&start===0&&end===inner.length))this._inlineTextTarget(segment,{value:raw,label:'折り畳みの本文',identity:'details-body:'+start+':'+raw,canEdit,overlay:true,sourceExpansion:true,multiline:true,validate:v=>!/<\/?details\b/i.test(v),render,apply:next=>changePart(start,end,next,'frb-details-body'),after:resize});
        }
        if(!inner.length){const segment=document.createElement('div');segment.className='frb-detail-text';const render=()=>{segment.textContent=' ';};render();body.append(segment);this._inlineTextTarget(segment,{value:'',label:'折り畳みの本文',identity:'details-empty',canEdit,overlay:true,sourceExpansion:true,multiline:true,render,apply:next=>changePart(0,0,next,'frb-details-body'),after:resize});}
      }else{
        const dl=document.createElement('dl');for(const [index,item] of block.items.entries()){
          const node=document.createElement(item[1]);const render=()=>{node.replaceChildren();appendSafeInline(node,item[2]);};render();dl.append(node);
          const line=block.start+1+index,prefix=/^\s*<(dt|dd)>/.exec(lines[line])[0];
          this._inlineTextTarget(node,{value:item[2],label:item[1]==='dt'?'用語':'説明',identity:'dl:'+item[1]+':'+item[2],canEdit,overlay:true,sourceExpansion:true,render,validate:v=>!/<\/?(?:dt|dd|dl)\b/i.test(v),apply:next=>cm.replaceRange(next,pos(line,prefix.length),pos(line,prefix.length+item[2].length),'frb-dl-inline'),after:resize});
        }wrap.append(dl);
      }
      this._markWidget(block,lines,wrap);
    }
    // Adapter only: raw cell Markdown is the value; the grid never parses Markdown.
    _tableModel(block){return blockModel(block);}
    _tableSerialize(block,lines,next){
      if(block.rich||next.styles||next.sizes||next.rows.some(row=>row.some(v=>/[\r\n]/.test(v)||v!==trimAscii(v))))return richSource(next);
      const old=this._tableModel(block), width=next.align.length;
      const safe=v=>{const s=String(v).replace(/\r\n?|\n/g,' ');let out='',ticks=0;for(let i=0;i<s.length;i++){if(s[i]==='`'&&!escaped(s,i)){let n=1;while(s[i+n]==='`')n++;if(!ticks&&matchingTicks(s,i+n,n))ticks=n;else if(ticks===n)ticks=0;out+=s.slice(i,i+n);i+=n-1;continue;}out+=(s[i]==='|'&&!ticks&&!escaped(s,i)?'\\':'')+s[i];}return out;};
      const rowText=row=>'| '+row.map(safe).join(' | ')+' |';
      const result=[];
      for(let r=0;r<next.rows.length;r++){
        const srcLine=block.start+(r?r+1:0),row=next.rows[r];
        if(width===old.align.length&&r<old.rows.length){
          const cells=block.rows[r];let text=lines[srcLine];
          for(let c=width-1;c>=0;c--){if(row[c]===old.rows[r][c])continue;const cell=cells[c];const before=cell.raw.match(/^[ \t]*/)[0];let tail=cell.raw.slice(before.length).match(/[ \t]*$/)[0];const content=safe(row[c]);if(!tail&&lines[srcLine][cell.end]==='|'&&/\\+$/.test(content)&&content.match(/\\+$/)[0].length%2)tail=' ';text=text.slice(0,cell.start)+before+content+tail+text.slice(cell.end);}
          result.push(text);
        }else result.push(rowText(row));
        if(r===0){const same=JSON.stringify(old.align)===JSON.stringify(next.align);result.push(same?lines[block.start+1]:'| '+next.align.map(a=>a==='center'?':---:':a==='right'?'---:':'---').join(' | ')+' |');}
      }
      return result.join('\n');
    }
    _tablePreview(block,lines){
      const wrap=document.createElement('span');wrap.className='frb-table-wrap frb-table-interactive frb-source-object';if(!this.options.compact&&!this.depth){wrap.classList.add('frb-document-table-inset');if(!block.rich)wrap.classList.add('frb-document-table-auto');}
      const cm=this.cm, original=lines.slice(block.start,block.end+1).join('\n'),from=pos(block.start,0),to=pos(block.end,lines[block.end].length);
      const base=this._tableModel(block);let format=this._layoutFormat('table',from,to,original);
      const projected={...base};
      if(format){for(const key of ['styles','sizes'])if(Object.hasOwn(format,key)){if(format[key])projected[key]=format[key];else delete projected[key];}projected.layout={width:format.width,align:format.align};}
      if(this._layoutStore)wrap.classList.add('frb-table-resizable');
      const updateWrap=model=>{wrap.classList.toggle('frb-table-layout-custom',!!(model.layout?.width||model.layout?.align));wrap.dispatchEvent(new Event('frb-diagram-resize'));};
      updateWrap(projected);
      if(cm.hasFocus()&&!cm.somethingSelected()&&cm.getCursor().line>=block.start&&cm.getCursor().line<=block.end)wrap.classList.add('frb-table-current');
      const pending=this._pendingTable?.start===block.start?this._pendingTable:null;
      const current=()=>cm.getRange(pos(block.start,0),pos(block.end,lines[block.end].length))===original;
      const source=p=>{if(this._enabled&&current())this._richTableSource(block,lines,wrap,grid);};
      const grid=new global.FRBTableEditor({model:projected,layoutControls:!!this._layoutStore,scrollViewportHeight:!this.options.compact&&!this.depth?(Number.isFinite(this.options.tableScrollHeight)&&this.options.tableScrollHeight>0?this.options.tableScrollHeight:DEFAULT_DOCUMENT_TABLE_SCROLL_HEIGHT):null,selection:pending?.selection,displayValue:v=>v.replace(/\\\|/g,'|'),renderValue:(v,options)=>{const preview=MarkdownEditor.renderCell(v,{...options,listSymbols:this.options.listSymbols},this.depth+1);if(wrap.classList.contains('frb-document-table-auto')&&preview.children.length===1&&preview.firstElementChild.matches('.frb-md-line:not(.frb-md-list):not(.frb-md-heading):not(.frb-md-quote)')&&/^[\x21-\x7e]{1,8}$/.test(preview.textContent))preview.classList.add('frb-table-short-token');return preview;},createCellEditor:(host,options)=>MarkdownEditor.mountCell(host,{...options,theme:this._theme,depth:this.depth+1,listSymbols:this.options.listSymbols}),readOnly:this._readonly,disabled:!this._enabled,cellInsertions:[...(this.depth+1<MAX_TABLE_DEPTH?[{id:'table',label:'表の追加',value:'|  |  |\n| --- | --- |\n|  |  |'}]:[]),...Object.entries(global.FRBLayoutCore?.templates||{}).filter(([k])=>['box','row','column','diagram','fieldset'].includes(k)).map(([id,value])=>({id,label:({box:'Box',row:'Row（上下Box）',column:'Column（左右Box）',diagram:'Diagram',fieldset:'Fieldset'})[id],value}))],
        onChange:(model,selection,restore)=>{if(!current()||this._readonly||!this._enabled)return;
          const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
          const sameContent=same(model.rows,base.rows)&&same(model.align,base.align);
          const typography=m=>{if(!m.styles)return undefined;const strip=o=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>!['align','verticalAlign'].includes(k)));const st={table:strip(m.styles.table),rows:m.styles.rows.map(strip),cells:m.styles.cells.map(row=>row.map(strip))};return [st.table,...st.rows,...st.cells.flat()].some(o=>Object.keys(o).length)?st:undefined;};
          const extract=(m,b={})=>{const f={};for(const key of ['width','align'])if(m.layout?.[key])f[key]=m.layout[key];for(const key of ['sizes','styles'])if(!same(m[key],b[key]))f[key]=m[key]??null;return f;};
          if(this._layoutStore&&sameContent&&same(typography(model),typography(base))){format=extract(model,base);this._pendingTable={start:block.start,selection,restore};if(!this._writeLayout('table',from,to,original,format))this._pendingTable=null;return;}
          let sourceModel=model;
          if(this._layoutStore&&format&&Object.keys(format).length){sourceModel={rows:model.rows,align:model.align};const type=typography(model);if(type)sourceModel.styles=type;format=extract(model,sourceModel);}
          const localLines=block.local?[...lines.slice(0,block.start),...block.local]:lines;const serialized=this._tableSerialize(block,localLines,sourceModel);const text=block.sourceIndent&&!block.rich&&!serialized.startsWith('```')&&serialized.split('\n').length===block.local.length?serialized.split('\n').map((l,j)=>lines[block.start+j].slice(0,lines[block.start+j].length-block.local[j].length)+l).join('\n'):indentBlock(serialized,block.sourceIndent||0);if(text===original)return;this._pendingTable={start:block.start,selection,restore};if(this._layoutStore&&format&&Object.keys(format).length)this._pendingLayout={kind:'table',format,origin:'frb-table'};cm.replaceRange(text,from,to,'frb-table');},
        documentCommands:()=>current()?this._indentCommands(block.start,cm.getValue()):[],onSource:source,onUndo:(redo,selection)=>{if(this._readonly||!this._enabled)return;this._pendingTable={start:block.start,selection,restore:true};redo?cm.redo():cm.undo();this._pendingTable=null;},onExit:()=>{cm.focus();},onFocus:()=>{this._gridFocusIntent=true;queueMicrotask(()=>{this._gridFocusIntent=false;});}});
      grid.mount(wrap);this._grids.push(grid);
      const edit=document.createElement('button');edit.className='frb-table-source-toggle';global.FRBMarkdownCore.sourceButton(edit,'表の原文を編集');edit.disabled=!this._enabled;
      const controls=global.FRBMarkdownCore.componentControls(edit);controls.classList.add('frb-table-controls');wrap.append(controls);
      this._addSourceCopy(wrap,()=>current()?original:null,controls);
      edit.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});edit.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();grid.showSource(grid.active);});
      this._markWidget(block,lines,wrap);
      if(pending){this._pendingTable=null;if(pending.restore){queueMicrotask(()=>{if(grid.root.isConnected)grid.focus();});}}
    }
    /* Caret caps live in markdown_editor.css (2026-12-31): every
     * editor's own caret is capped at a modest 1.85em of the body
     * size, because a heading line box made a 51.7px bar. This
     * predicate only adds the lower 1.7em cap while the caret is
     * on a replaced-widget line (frame, table, html, comment,
     * field-component group, properties), so that bar never
     * resembles a resize handle. Heading sizes themselves are
     * unified with the preview, so the capped bar still covers
     * the glyphs instead of floating above them. */
    _caretOnWidgetLine(structure,logosLines,properties){
      const line=this.cm.getCursor().line;
      if(properties&&line<=properties.end)return true;
      if(logosLines?.has(line))return true;
      return [structure?.layouts,structure?.tables,structure?.html,
        structure?.comments].some(map=>map?.has(line));
    }
    _paint(){
      if(!this.cm||this._painting||this._composing||this._inlineEdit||this._textGesture||(!this._dirtyPaint&&(this._propertyPopup?.isOpen||this._contextPopup||this.root?.querySelector('.frb-doc-properties')?.propertyComboOpen?.())))return;
      const cm=this.cm;
      // A nonempty selection is not an editing caret. Keep the rendered document
      // (including the heights of atomic widgets) stable until the range collapses.
      // Text changes and explicit mode changes still repaint immediately.
      if(this._mode==='live-preview'&&!this._dirtyPaint){
        const selection=global.getSelection?.();const propertyNode=selection?.anchorNode?.parentElement?.closest('.frb-doc-property-value');
        if(cm.somethingSelected()||this._propertyPointer||(propertyNode&&this.root.contains(propertyNode)&&!selection.isCollapsed)||(!cm.hasFocus()&&this.root.contains(document.activeElement)&&document.activeElement?.closest('.frb-doc-property-value')))return;
      }
      if(!this._dirtyPaint&&(this._grids.some(g=>g.editing||g.resizing)||this.root.querySelector('.frb-grid:focus-within')))return;const active=new Set();
      if(cm.hasFocus())for(const sel of cm.listSelections())for(let i=Math.min(sel.anchor.line,sel.head.line);i<=Math.max(sel.anchor.line,sel.head.line);i++)active.add(i);
      // Keep the fixed-width rendered prefix while editing the list body.
      // Show the literal list marker in that slot on the active line; expose
      // the full editable source only when the caret enters the prefix.
      // Include the prefix/body boundary in the paint key for same-line moves.
      const caret=cm.getCursor(),caretLine=cm.getLine(caret.line),caretMarker=listMarker(caretLine);
      const caretPrefix=caretMarker?caretMarker[0].length:0;
      const caretTask=caretMarker?/^\[([ xX])\](?:[ \t]+|$)/.exec(caretLine.slice(caretPrefix)):null;
      const listBodyCaret=!this.options.compact&&cm.hasFocus()&&!cm.somethingSelected()&&caretMarker&&caret.ch>=caretPrefix+(caretTask?.[0].length||0);
      const key=this._mode+':'+(this._mode==='source'?'':[...active].join(',')+(listBodyCaret?':list-body':''));
      if(!this._dirtyPaint&&key===this._lastKey)return;
      const startupMetrics=this.options.startupMetrics;
      const paintStarted=startupMetrics?global.performance.now():0;
      const dirty=this._dirtyPaint;this._painting=true;this._lastKey=key;this._dirtyPaint=false;
      try{cm.operation(()=>{
        this.root.classList.toggle('frb-document-view',this._mode==='live-preview');this._clearPaint();this._codeFences.clear();this._inlineTargetSeq=0;if(this._mode==='source'){this.root.classList.remove('frb-caret-widget-line');this._clearImagePaint();this._clearFieldComponents();const sourceLines=cm.getValue('\n').split('\n'),structure=documentStructure(sourceLines,{properties:this.depth===0?global.FRBDocumentProperties?.parse(cm.getValue()):null}),logosLines=this._syncLogosWidgets(sourceLines,this.options.logosHost&&!this.depth?structure.fences:new Map());this._syncCommentCount(countComments(sourceLines,structure));for(let i=0;i<cm.lineCount();i++)if(!logosLines.has(i))for(const m of cm.getLine(i).matchAll(/　/g))this._mark(i,m.index,m.index+1,{className:'frb-fullwidth-space'});return;}
        const parseStarted=startupMetrics?global.performance.now():0;
        const lines=cm.getValue('\n').split('\n'),properties=this.depth===0?global.FRBDocumentProperties?.parse(cm.getValue()):null;
        const structure=documentStructure(lines,{allowTables:this.options.allowTables!==false&&this.depth<MAX_TABLE_DEPTH,properties}),{lists,fences,tables,notes,html,layouts,comments,prefixAt}=structure,blocks=new Set();const logosLines=this._syncLogosWidgets(lines,fences);for(const i of this._syncFieldComponents(lines,structure))logosLines.add(i);this._syncCommentCount(countComments(lines,structure));this.root.classList.toggle('frb-caret-widget-line',this._caretOnWidgetLine(structure,logosLines,properties));
        if(startupMetrics)startupMetrics.markdown_parse_ms=(startupMetrics.markdown_parse_ms||0)+global.performance.now()-parseStarted;
        // Existing image marks survive caret changes and unrelated text edits.
        // On a real document change revalidate their mapped ranges, block kind,
        // and resolved storage context before creating any overlapping marks.
        const imageContext=this.options.template?this._imageContext():{key:'ordinary'},contextFor=raw=>{const t=this._imageSourceToken(raw);return t&&this.options.template&&/^%image_root%\/%image_storage_id%\/[^/]+\.png$/i.test(t.url)?imageContext:{key:JSON.stringify([this.options.template?this._resolveTemplate(t?.url||'').value:t?.url,this._readonly,this._enabled])};},existingImages=new Map(),kept=[];
        for(const entry of this._imageMarks){
          const r=entry.mark.find(),i=r?.from.line,line=lines[i],note=notes.get(i);
          const valid=r&&r.to.line===i&&imageContext&&entry.contextKey===contextFor(entry.raw).key&&(!dirty||(line!==undefined&&(!properties||i>properties.end)&&!fences.has(i)&&!tables.has(i)&&!layouts.has(i)&&!html.has(i)&&!comments.has(i)&&!note?.boundary&&!horizontalRule(line)&&line.slice(r.from.ch,r.to.ch)===entry.raw&&inlineTokens(line,this._imageInlineStart(line)).some(t=>t.cls==='link'&&t.from-1===r.from.ch&&t.to===r.to.ch&&!escaped(line,t.from-1)&&this._imageSourceToken(entry.raw))));
          if(valid){kept.push(entry);existingImages.set(`${i}:${r.from.ch}:${r.to.ch}`,entry);}
          else{entry.cancelDrag?.();entry.mark.clear();}
        }
        this._imageMarks=kept;
        const activeProperties=false;
        // Blank source lines separating list items are editing positions, not full
        // document paragraphs. Keep a small target; expand when the caret enters.
        const listGaps=new Set();
        for(let i=0;i<lines.length;){if(!/^[ \t]*$/.test(lines[i])||fences.has(i)||html.has(i)){i++;continue;}
          const start=i;while(i<lines.length&&/^[ \t]*$/.test(lines[i])&&!fences.has(i)&&!html.has(i))i++;
          const before=lists.get(start-1),after=lists.get(i);
          if((before?.kind==='item'||before?.kind==='continuation')&&after?.kind==='item')for(let j=start;j<i;j++)listGaps.add(j);
        }
        const codeTokens=new Map();
        if(!this.options.compact)for(const [i,f] of fences){if(i!==f.block.start||f.component||logosLines.has(i)||tables.has(i)||layouts.has(i)||html.has(i))continue;
          const language=f.block.local[0].replace(/^[ \t]*(?:`{3,}|~{3,})[ \t]*/, '').trim().split(/\s+/)[0];
          const end=f.block.closed?f.block.end:f.block.end+1,body=lines.slice(i+1,end),raw=body.join('\n');
          let row=i+1,offset=0;
          for(const t of global.FRBMarkdownCore.codeRanges(raw,language)){
            while(row<end&&offset+lines[row].length<t.from){offset+=lines[row].length+1;row++;}
            let n=row,base=offset;while(n<end&&base<t.to){const from=Math.max(0,t.from-base),to=Math.min(lines[n].length,t.to-base);if(from<to){if(!codeTokens.has(n))codeTokens.set(n,[]);codeTokens.get(n).push({from,to,kind:t.kind});}base+=lines[n].length+1;n++;}
          }
        }
        for(const i of active){const f=fences.get(i);if(f)blocks.add(f.block);}
        for(let i=0;i<lines.length;i++){
          if(logosLines.has(i))continue;const s=lines[i],a=active.has(i),f=fences.get(i);
          if(listGaps.has(i)&&!a)this._line(i,'list-gap');
          if(properties&&i<=properties.end&&!activeProperties){if(i===0){const original=lines.slice(0,properties.end+1).join('\n');const wrap=global.FRBDocumentProperties.render(properties,()=>{if(!this._enabled)return;cm.setCursor(pos(1,0));cm.focus();this._dirtyPaint=true;this._paint();},{readOnly:this._readonly||!this._enabled,pick:this._pickDatasource,definitions:this.options.propertyDefinitions,collapsed:this._propertiesCollapsed,onFold:value=>{this._propertiesCollapsed=value;this.options.onPropertiesFold?.(value);},start:(host,commit,restore,focus)=>this._startInline(host,null,commit,restore,focus),apply:next=>{if(this._readonly||!this._enabled||cm.getRange(pos(0,0),pos(properties.end,lines[properties.end].length))!==original||next===original)return;cm.replaceRange(next,pos(0,0),pos(properties.end,lines[properties.end].length),'frb-properties');}});this._markWidget(properties,lines,wrap);}continue;}
          if(properties&&i<=properties.end&&activeProperties){this._line(i,'table-source');continue;}
          const structure=lists.get(i),block=structure?.block,owner=structure?.owner;
          const table=tables.get(i),h=html.get(i),layout=layouts.get(i),note=notes.get(i);
          if(owner&&block){
            this._line(i,'list-depth-'+Math.min(24,owner.depth));
            this._line(i,table||h||layout?'structured-continuation':'nested-block');
            if(table)this._line(i,'nested-table');
          }
          const comment=comments.get(i);if(comment){if(i===comment.start)this._commentPreview(comment,lines);continue;}
          if(layout){if(i===layout.start)this._layoutPreview(layout,lines);continue;}
          if(h){if(i===h.start)this._htmlPreview(h,lines);continue;}
          if(table){if(i===table.start)this._tablePreview(table,lines);continue;}
          const trimPrefix=block?prefixAt(s,block.sourceIndent||0):0;
          if(f){this._line(i,'fenced');this._codeFences.set(i,f.block);if(i===f.block.start)this._line(i,'fenced-start');if(i===f.block.end)this._line(i,'fenced-end');if(trimPrefix)this._mark(i,0,trimPrefix,{collapsed:true,clearOnEnter:true});if(f.fence){this._line(i,'fence');if(!blocks.has(f.block)){this._line(i,'fence-hidden');this._mark(i,trimPrefix,s.length,{className:'frb-invisible-fence'});}else this._mark(i,trimPrefix,s.length,{className:'frb-syntax'});}else for(const t of codeTokens.get(i)||[])this._mark(i,Math.max(trimPrefix,t.from),t.to,{className:'frb-code-token-'+t.kind});continue;}
          if(note){this._line(i,'note-'+note.block.kind);if(i===note.block.start+1&&!note.boundary)this._line(i,'note-first-body');if(i===note.block.start)this._line(i,'note-start');if(i===note.block.end)this._line(i,'note-end');if(trimPrefix)this._mark(i,0,trimPrefix,{collapsed:true,clearOnEnter:true});if(note.boundary){this._line(i,'note-boundary');if(a)this._mark(i,trimPrefix,s.length,{className:'frb-syntax'});else{this._line(i,'note-hidden-boundary');this._mark(i,trimPrefix,s.length,{className:'frb-invisible-fence'});}continue;}}
          const rule=lists.get(i);
          if(rule?.kind==='rule'||rule?.kind==='setext-underline'){
            if(rule.owner){this._line(i,'structured-continuation');this._line(i,'list-depth-'+Math.min(24,rule.depth));}
            if(rule.prefix)this._mark(i,0,rule.prefix,{collapsed:true,clearOnEnter:true});
            if(rule.kind==='rule'){
              this._line(i,'rule');if(rule.owner)this._line(i,'nested-rule');
              if(a)this._line(i,'rule-active');
              this._mark(i,rule.prefix,s.length,{className:a?'frb-syntax':'frb-invisible-fence'});
            }
            continue;
          }
          let start=note?trimPrefix:0;let m=note||structure?.owner?null:/^( {0,3})(#{1,6})([ \t]+)(?=\S)/.exec(s);
          if(m){this._line(i,'heading-'+m[2].length);this._syntax(i,m[1].length,m[0].length,a);start=m[0].length;}
          else if(block?.type==='quote'&&(m=/^([ \t]*)(>)([ \t]?)/.exec(s))){this._line(i,'quote');if(m[1].length)this._mark(i,0,m[1].length,{collapsed:true,clearOnEnter:true});if(this.options.compact)this._syntax(i,m[1].length,m[1].length+1,a,'│');else if(a)this._mark(i,m[1].length,m[0].length,{className:'frb-syntax frb-quote-prefix'});else this._syntax(i,m[1].length,m[0].length,false);start=m[0].length;}
          else {const li=lists.get(i);
            if(li?.kind==='code'){
              this._line(i,'indented-code');if(li.owner){this._line(i,'nested-block');this._line(i,'list-depth-'+Math.min(24,li.depth));}
              if(lists.get(i-1)?.kind!=='code')this._line(i,'indented-code-start');
              if(lists.get(i+1)?.kind!=='code')this._line(i,'indented-code-end');
              if(!this.options.compact&&!a){const ws=/^[ \t]*/.exec(s)[0];const target=(li.owner?.contentCol||0)+(li.literalFence?0:4);let n=0;while(n<ws.length&&columns(ws.slice(0,n))<target)n++;if(n)this._mark(i,0,n,{collapsed:true,clearOnEnter:true});}
              continue;}
            if(li?.kind==='paragraph'){start=li.prefix;if(!a)this._mark(i,0,start,{collapsed:true,clearOnEnter:true});}
            if(li?.kind==='continuation'){start=li.prefix;this._line(i,'structured-continuation');this._line(i,'list-depth-'+Math.min(24,li.depth));if(start)this._mark(i,0,start,{collapsed:true,clearOnEnter:true});const heading=/^(#{1,6})[ \t]+(?=\S)/.exec(s.slice(start));if(heading){this._line(i,'heading-'+heading[1].length);this._syntax(i,start,start+heading[0].length,a);start+=heading[0].length;}}
            if(li?.kind==='item'){
              start=li.prefix;const task=/^\[([ xX])\](?:[ \t]+|$)/.exec(s.slice(start));
              this._line(i,'list-line');this._line(i,'structured-list');this._line(i,'list-depth-'+Math.min(24,li.depth));
              const prefixEnd=start+(task?.[0].length||0);const label=li.number===null?listSymbol(li.depth,this.options.listSymbols):li.number+'.';
              if(a&&!(listBodyCaret&&caret.line===i&&caret.ch>=prefixEnd)){
                if(this.options.compact)this._mark(i,0,prefixEnd,{className:'frb-struct-prefix frb-syntax'});
                else{
                  this._mark(i,0,li.rawIndent.length,{className:'frb-list-raw-indent'});
                  this._mark(i,li.rawIndent.length,prefixEnd,{className:'frb-list-raw-marker frb-syntax'});
                }
              }
              else{const span=document.createElement('span');span.className='frb-struct-prefix frb-marker';const marker=document.createElement('span');marker.className='frb-struct-marker frb-list-prefix';span.append(marker);
                if(task){const input=document.createElement('input');input.type='checkbox';input.checked=task[1]!==' ';input.className='frb-task';input.disabled=this._readonly||!this._enabled;input.setAttribute('aria-label','タスクの完了状態');input.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});input.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!input.disabled)cm.replaceRange(task[1]===' '?'[x]':'[ ]',pos(i,li.prefix),pos(i,li.prefix+3),'+input');});marker.append(input);}
                else {
                  const editingBody=a&&listBodyCaret&&caret.line===i&&caret.ch>=prefixEnd;
                  marker.textContent=editingBody?li.marker:label;
                  if(li.number===null&&!editingBody)marker.classList.add('frb-bullet-glyph');
                }
                span.dataset.frbListBody=prefixEnd;
                this._mark(i,0,prefixEnd,{replacedWith:span,clearOnEnter:true});}
              start=prefixEnd;
            }
          }
          const tokens=inlineTokens(s,start),blocked=[];
          for(const t of tokens){
            const managed=t.cls==='link'&&s[t.from-1]==='!'&&!escaped(s,t.from-1);
            if(managed){blocked.push([t.from-1,t.to]);const raw=s.slice(t.from-1,t.to),token=this._imageSourceToken(raw);if(token){const k=`${i}:${t.from-1}:${t.to}`,existing=existingImages.get(k);if(!existing||existing.raw!==raw)this._managedImage(raw,token,pos(i,t.from-1),pos(i,t.to),contextFor(raw));continue;}}
            if(t.cls==='code')blocked.push([t.from,t.to]);else if(t.cls==='link')blocked.push([t.bodyTo,t.to]);
            const url=t.url&&this.options.template?this._resolveTemplate(t.url).value:t.url;
            this._mark(i,t.bodyFrom,t.bodyTo,{className:'frb-'+t.cls,...(url?{attributes:global.FRBMarkdownCore.linkAttributes(url)}: {})});
            this._syntax(i,t.from,t.bodyFrom,a);this._syntax(i,t.bodyTo,t.to,a);
            if(t.color&&!a){const swatch=document.createElement('span');swatch.className='frb-color-swatch';swatch.style.backgroundColor=t.color;swatch.title=t.color;this._marks.push(cm.setBookmark(pos(i,t.to),{widget:swatch,insertLeft:true}));}
          }
          if(this.options.template)for(const m of s.matchAll(global.FRBVariableResolver.pattern())){
            const from=m.index,to=from+m[0].length;if(from<start||escaped(s,from)||blocked.some(([x,y])=>from<y&&to>x))continue;
            this._variablePreview(i,from,to,m[0]);
          }
        }
      });}finally{
        this._painting=false;
        if(startupMetrics){startupMetrics.markdown_paint_count=(startupMetrics.markdown_paint_count||0)+1;startupMetrics.markdown_paint_ms=(startupMetrics.markdown_paint_ms||0)+global.performance.now()-paintStarted;}
      }
      // CodeMirror can update line classes without rebuilding their DOM. Reconcile
      // existing visible lines as well as the renderLine path for new viewport lines.
      for(const view of cm.display.view)if(view.text)this._renderFenceControls(cm,view.line,view.text);
      if(this._findBar&&!this._findBar.hidden)this._paintFind();
    }
  }
  global.FRBMarkdownEditor=MarkdownEditor;
  global.FRBMarkdownExport={exportStandardMarkdown,analyzeStandardMarkdown};
  global.FRBDocumentMarkdownFlow=Object.freeze({source:flowSource,scan:flowRuns,migrate:migrateFlowText,migrationPatches:flowMigrationPatches});
  global.FRBDocumentCursorManager=DocumentCursorManager;
  global.FRBMarkdownDocumentStructure=documentStructure;
})(typeof window!=="undefined"?window:globalThis);
