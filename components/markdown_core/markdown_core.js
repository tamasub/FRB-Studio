/* Shared Markdown syntax and safe DOM preview; independent of editor hosts. */
(function(global){'use strict';
  function fenceInfo(lines) {
    const map = new Map(); let open = null;
    for (let i = 0; i < lines.length; i++) {
      const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (!open && m && !(m[1][0] === '`' && m[2].includes('`'))) {
        open = {start:i, end:lines.length-1, closed:false, char:m[1][0], length:m[1].length};
        map.set(i, {block:open, fence:true});
      } else if (open) {
        const close = m && m[1][0] === open.char && m[1].length >= open.length && !m[2].trim();
        map.set(i, {block:open, fence:Boolean(close)});
        if (close) {open.end = i; open.closed = true; open = null;}
      }
    }
    return map;
  }
  // Optional offline Prism tokenizer. No generated HTML or source mutation.
  function codeRanges(raw,language){
    const prism=global.Prism,lang=String(language||'').toLowerCase(),grammar=prism?.languages?.[lang];
    if(!grammar||raw.length>50000)return [];
    const out=[];let at=0;const batch=['bat','batch','cmd'].includes(lang);
    const colors=new Set(['property','string','number','boolean','null','keyword','comment','function','operator','punctuation','variable','constant','class-name','tag','attr-name','attr-value','builtin','regex','symbol','parameter','command-name']);
    const walk=(part,kind,context)=>{if(typeof part==='string'){if(kind&&part.length)out.push({from:at,to:at+part.length,kind});at+=part.length;}
      else if(Array.isArray(part))for(const child of part)walk(child,kind,context);
      else {const type=batch&&part.type==='keyword'&&context==='command'?'command-name':batch&&part.type==='number'?'batch-number':colors.has(part.type)?part.type:null;const alias=[part.alias].flat().find(a=>colors.has(a));walk(part.content,type||alias||kind,part.type);}};
    try{walk(prism.tokenize(raw,grammar),null);return out;}catch{return [];}
  }
  function renderCode(parent,raw,language){parent.replaceChildren();let at=0;for(const t of codeRanges(raw,language)){
    parent.append(document.createTextNode(raw.slice(at,t.from)));const span=document.createElement('span');span.className='frb-code-token-'+t.kind;span.textContent=raw.slice(t.from,t.to);parent.append(span);at=t.to;}
    parent.append(document.createTextNode(raw.slice(at)||(!raw?' ':'')));}
  const escaped = (s,i) => {let n=0; while(i>0 && s[--i]==='\\') n++; return n%2===1;};
  // Limited, source-position based syntax. Never render user HTML as HTML.
  function inlineTokens(s, start, end=s.length, nested=true, depth=0) {
    const out=[];
    const re= /(?<code>`+)(?<codeBody>[^`\n]+?)\k<code>(?!`)|(?<link>\[(?<label>[^\]\n]*)\]\((?<url>[^\s()]+)(?:[ \t]+"(?<title>[^"\n]*)")?\))|(?<strong>\*\*|__)(?!\s)(?<strongBody>.+?)(?<!\s)\k<strong>|(?<strike>~~)(?!\s)(?<strikeBody>[^~\n]+?)(?<!\s)~~|(?<em>\*|_)(?!\s)(?<emBody>[^*_\n]+?)(?<!\s)\k<em>/g;
    re.lastIndex=start;
    const input=s.slice(0,end);
    for(let m;(m=re.exec(input));){
      const g=m.groups, from=m.index,to=from+m[0].length;
      if(escaped(s,from))continue;
      if(g.link){if(!g.label&&(s[from-1]!=='!'||escaped(s,from-1)))continue;out.push({from,to,bodyFrom:from+1,bodyTo:from+1+g.label.length,cls:'link',url:g.url,title:g.title});continue;}
      const delim=g.code||g.strong||g.strike||g.em;
      if(escaped(s,to-delim.length))continue;
      if(delim[0]==='_'&&/[\p{L}\p{N}]/u.test(s[from-1]||''))continue;
      const body=g.codeBody||g.strongBody||g.strikeBody||g.emBody;
      if(!g.code&&(!body||/^\s|\s$/.test(body)))continue;
      out.push({from,to,bodyFrom:from+delim.length,bodyTo:to-delim.length,cls:g.code?'code':g.strong?'strong':g.strike?'strike':'em',color:g.code&&/^(?:#[\da-f]{3,8}|(?:rgba?|hsla?)\([^\n]+\))$/i.test(body)&&CSS.supports('color',body)?body:null});
      // Formatting may contain links (e.g. **[title](url)**). Keep absolute source ranges.
      if(nested&&!g.code&&depth<8)out.push(...inlineTokens(s,from+delim.length,to-delim.length,true,depth+1));
    }
    return out;
  }
  const horizontalRule=s=>/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(s);

  // Source-position list analysis shared by live and cell views. ASCII space/tab
  // alone participate in block indentation. Tabs advance to four-column stops.
  const columns=(s,col=0)=>{for(const c of s)col+=c==='\t'?4-col%4:1;return col;};
  const listMarker=s=>/^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+|$)/.exec(s);
  const listSymbols=['●','○','▪'];
  const listSymbol=(depth,symbols=listSymbols)=>Array.isArray(symbols)&&symbols.length?symbols[Math.min(depth,symbols.length-1)]||listSymbols[Math.min(depth,2)]:listSymbols[Math.min(depth,2)];
  function listInfo(lines,fences=fenceInfo(lines),excluded=new Set(),recognize=null){
    const result=new Map(),stack=[];let blank=true,paragraph=false,nestedFence=null;
    for(let i=0;i<lines.length;i++){
      const s=lines[i];
      if(excluded.has(i)){stack.length=0;blank=true;paragraph=false;nestedFence=null;continue;}
      // fenceInfo handles ordinary fences. A fence deeper than three columns
      // can also belong to a list; protect its literal contents from rule parsing.
      if(nestedFence){
        const ws=/^[ \t]*/.exec(s)[0],indent=columns(ws),owner=nestedFence.owner;
        if(indent>=owner.contentCol||/^[ \t]*$/.test(s)){
          result.set(i,{kind:'code',depth:owner.depth,owner,prefix:ws.length,literalFence:true});
          const close=/^(`{3,}|~{3,})[ \t]*$/.exec(s.slice(ws.length));
          if(close&&indent-owner.contentCol<=3&&close[1][0]===nestedFence.char&&close[1].length>=nestedFence.length)nestedFence=null;
          blank=false;paragraph=false;continue;
        }
        nestedFence=null;
      }
      if(fences.has(i)){stack.length=0;blank=true;paragraph=false;continue;}
      if(/^[ \t]*$/.test(s)){blank=true;paragraph=false;continue;}
      const ws=/^[ \t]*/.exec(s)[0],indent=columns(ws),m=listMarker(s);
      const heading=/^ {0,3}#{1,6}(?:[ \t]|$)/.test(s);
      let parent=stack.length-1;while(parent>=0&&indent<stack[parent].contentCol)parent--;
      const base=parent<0?0:stack[parent].contentCol;
      const owner=parent<0?null:stack[parent],relative=indent-base;
      // Atomic blocks claim their complete source range before line-level syntax.
      // Their owning list remains on the stack for subsequent siblings.
      const block=relative<=3&&recognize?.(i,owner,base);
      if(block){
        for(let j=i;j<=block.end;j++)result.set(j,{kind:'block',depth:parent,owner,prefix:0,block});
        i=block.end;stack.length=parent+1;blank=false;paragraph=false;continue;
      }
      const isRule=relative<=3&&horizontalRule(s.slice(ws.length));
      if(isRule){
        // A contiguous hyphen underline after a paragraph in the same container
        // is Setext syntax, not a thematic break. Keep the underline literal
        // (the existing renderer has no Setext heading support).
        const setext=paragraph&&!blank&&(stack.at(-1)||null)===owner&&/^-+[ \t]*$/.test(s.slice(ws.length));
        result.set(i,{kind:setext?'setext-underline':'rule',depth:parent,owner,prefix:ws.length});
        stack.length=parent+1;blank=false;paragraph=false;continue;
      }
      const fence=owner&&relative<=3&&/^(`{3,}|~{3,})(.*)$/.exec(s.slice(ws.length));
      if(fence&&!(fence[1][0]==='`'&&fence[2].includes('`'))){
        nestedFence={owner,char:fence[1][0],length:fence[1].length};stack.length=parent+1;
        result.set(i,{kind:'code',depth:parent,owner,prefix:ws.length,literalFence:true});blank=false;paragraph=false;continue;
      }
      // A marker at up to three extra columns may open a list, not a fake level.
      if(m&&!isRule&&indent-base<=3&&!(paragraph&&!blank&&parent<0&&stack.length===0&&(/^\d/.test(m[2])&&parseInt(m[2],10)!==1||!s.slice(m[0].length)))){
        const depth=parent+1, markerEnd=m[1].length+m[2].length;
        const endCol=columns(m[2],indent),pad=columns(m[3],endCol)-endCol;
        const contentCol=endCol+((pad>=1&&pad<=4)?pad:1);
        const ordered=m[2].length>1,prev=stack[depth],kind=ordered?m[2].at(-1):m[2];
        const number=ordered?parseInt(m[2],10):null;
        const item={kind:'item',depth,indent,contentCol,marker:m[2],number,markerEnd,prefix:m[0].length,rawIndent:ws,parent:parent>=0?stack[parent]:null,line:i};
        // kind for numbering is separate from the line kind.
        item.delimiter=kind;if(ordered&&prev?.delimiter===kind)item.number=prev.number+1;
        stack.length=depth;stack.push(item);result.set(i,item);blank=false;paragraph=Boolean(s.slice(item.prefix));continue;
      }
      if(heading&&parent<0){stack.length=0;blank=false;paragraph=false;continue;}
      if(parent>=0){const item=stack[parent];stack.length=parent+1;
        const code=indent-item.contentCol>=4&&(blank||!paragraph);
        result.set(i,{kind:code?'code':'continuation',depth:parent,owner:item,prefix:ws.length});blank=false;paragraph=!code&&!/^#{1,6}(?:[ \t]|$)/.test(s.slice(ws.length));continue;}
      if(stack.length&&!blank&&paragraph){const item=stack.at(-1);result.set(i,{kind:'continuation',depth:item.depth,owner:item,prefix:ws.length});blank=false;continue;}
      stack.length=0;
      if(indent>=4&&(blank||!paragraph)){result.set(i,{kind:'code',depth:-1,prefix:0});paragraph=false;}
      else {if(indent)result.set(i,{kind:'paragraph',depth:-1,prefix:ws.length});paragraph=true;}
      blank=false;
    }return result;
  }
  // One source-toggle presentation, independent of the editor host.
  const sourceIcon='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/></svg>';
  function sourceButton(button,label='原文'){
    button.type='button';button.classList.add('frb-source-button');button.innerHTML=sourceIcon;button.title=label;button.setAttribute('aria-label',label);return button;
  }
  // The matching Live Preview presentation, shared by the document mode
  // bar and per-component source toggles returning to rendered display.
  const previewIcon='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 5C9 3.5 5 4 3 5v14c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0V5c-2-1-6-1.5-9 0zM12 5v14"/></svg>';
  function previewButton(button,label='Live Preview'){
    button.type='button';button.classList.add('frb-preview-button');button.innerHTML=previewIcon;button.title=label;button.setAttribute('aria-label',label);return button;
  }
  // Expand/restore presentation for bounded source editors, shared like the
  // other component buttons instead of being drawn by each editor surface.
  function expandButton(button,expanded){
    button.type='button';button.classList.add('frb-source-expand');
    // Diagonal arrows, not overlapping rectangles: the restore glyph must
    // not be mistaken for the copy button beside it in the same cluster.
    button.innerHTML=expanded?'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/></svg>':'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 9.5 6.5M7 14H2V9M2 14l4.5-4.5"/></svg>';
    const name=expanded?'原文編集を元のサイズに戻す':'原文を最大化';
    button.title=name;button.setAttribute('aria-label',name);button.setAttribute('aria-expanded',String(!!expanded));return button;
  }
  // One cluster for a component's corner buttons. Components decide which
  // buttons go in ([expand] [copy] [source/preview] [gear]); the cluster
  // owns their order, size and spacing so no component computes right
  // offsets per button. Placement of the cluster itself is the host's.
  function componentControls(...buttons){
    const node=document.createElement('span');node.className='frb-component-controls';
    node.setAttribute('cm-ignore-events','true');node.setAttribute('cm-not-content','true');
    node.append(...buttons);return node;
  }
  // Copy from the active popup's DOM realm as well as the main editor.
  async function copyText(text,doc=global.document){
    const win=doc.defaultView;
      let ok=false;
      try{if(!win.navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await win.navigator.clipboard.writeText(text);ok=true;}
      catch{const active=doc.activeElement,selection=win.getSelection(),ranges=selection?Array.from({length:selection.rangeCount},(_,i)=>selection.getRangeAt(i).cloneRange()):[];const tmp=doc.createElement('textarea');tmp.value=text;tmp.setAttribute('readonly','');Object.assign(tmp.style,{position:'fixed',left:'-10000px',top:'0'});(active?.closest?.('dialog[open]')||doc.querySelector('dialog[open]')||doc.body).append(tmp);try{tmp.select();ok=doc.execCommand('copy');}catch{}finally{tmp.remove();active?.focus?.({preventScroll:true});if(selection&&ranges.length){selection.removeAllRanges();for(const r of ranges)if(r.startContainer.isConnected&&r.endContainer.isConnected)selection.addRange(r);}}}
    return ok;
  }
  // Copy the canonical source without changing editor selection or undo history.
  function sourceCopyButton(button,getSource){
    button.type='button';button.classList.add('frb-source-copy');button.title='原文をコピー';button.setAttribute('aria-label','原文をコピー');
    button.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
    button.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();const text=getSource();if(typeof text!=='string')return;
      const ok=await copyText(text,button.ownerDocument);
      button.title=ok?'コピーしました':'コピーできませんでした';button.dataset.copyStatus=ok?'success':'error';
      if(!ok)global.alert('原文をクリップボードにコピーできませんでした。');
      setTimeout(()=>{button.title='原文をコピー';delete button.dataset.copyStatus;},1200);
    });return button;
  }
  function externalUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}}
  function linkAttributes(value){const url=externalUrl(value);return url?{title:'Ctrl＋クリックで外部ブラウザを開く: '+url,'data-frb-link':url}:{title:value};}
  function openLink(url){const safe=externalUrl(url);if(safe)global.open(safe,'_blank','noopener,noreferrer');}
  function appendInline(parent,s,depth=0){
    let last=0;
    const plain=t=>document.createTextNode(t.replace(/\\\|/g,'|'));
    for(const t of inlineTokens(s,0,s.length,false)){
      parent.append(plain(s.slice(last,t.from)));
      const tag={strong:'strong',em:'em',strike:'s',code:'code',link:'span'}[t.cls];
      const n=document.createElement(tag);n.className='frb-md-'+t.cls;
      const body=s.slice(t.bodyFrom,t.bodyTo);if(t.cls==='code'||t.cls==='link'||depth>=8)n.append(t.cls==='code'?document.createTextNode(body):plain(body));else appendInline(n,body,depth+1);
      if(t.url)for(const [k,v] of Object.entries(linkAttributes(t.url)))n.setAttribute(k,v);
      parent.append(n);
      if(t.color){const sw=document.createElement('span');sw.className='frb-md-swatch';sw.style.backgroundColor=t.color;parent.append(sw);}
      last=t.to;
    }
    parent.append(plain(s.slice(last)));
  }
  function render(value,{readOnly=true,onChange,tableBlocks,renderTable,listSymbols:symbols,structure:documentStructure}={}){
    const root=document.createElement('span');root.className='frb-md-preview';
    const raw=String(value),lines=raw.split(/\r\n|\r|\n/),endings=raw.match(/\r\n|\r|\n/g)||[],fences=documentStructure?.fences||fenceInfo(lines),lists=documentStructure?.lists||listInfo(lines,fences,new Set(tableBlocks?.keys()||[]));
    let offset=0,pre=null;
    lines.forEach((s,i)=>{
      const start=offset;offset+=s.length+(endings[i]?.length||0);
      const table=tableBlocks?.get(i);if(table&&renderTable){if(i===table.start){const node=renderTable(table);if(table.owner)node.style.marginInlineStart=((table.owner.depth+1)*1.6)+'em';root.append(node);}return;}
      const f=fences.get(i);
      if(f){if(f.fence){if(i===f.block.start){pre=document.createElement('pre');pre.className='frb-md-fence';if(f.block.owner)pre.style.marginInlineStart=((f.block.owner.depth+1)*1.6)+'em';root.append(pre);}else pre=null;}else if(pre){if(i!==f.block.start+1)pre.append('\n');pre.append(f.block.local?.[i-f.block.start]??s);}return;}
      const line=document.createElement('span');line.className='frb-md-line';root.append(line);
      let body=s,m;
      const structure=lists.get(i);
      if(structure?.kind==='rule'){line.classList.add('frb-md-rule');if(structure.owner)line.style.marginInlineStart=((structure.depth+1)*1.6)+'em';return;}
      if(structure?.kind==='setext-underline'){if(structure.owner)line.style.paddingInlineStart=((structure.depth+1)*1.6)+'em';line.textContent=s.slice(structure.prefix);return;}
      if((m=/^ {0,3}(#{1,6})[ \t]+(?=\S)/.exec(s))){line.classList.add('frb-md-heading','frb-md-h'+m[1].length);body=s.slice(m[0].length);}
      else if(structure?.kind!=='code'&&(m=/^[ \t]*>[ \t]?/.exec(s))){line.classList.add('frb-md-quote');if(structure?.owner)line.style.marginInlineStart=((structure.depth+1)*1.6)+'em';body=s.slice(m[0].length);}
      else {const li=lists.get(i);
        if(li?.kind==='code'){line.classList.add('frb-md-indented-code');line.textContent=s;return;}
        if(li?.kind==='paragraph'){body=s.slice(li.prefix);}
        if(li?.kind==='continuation'){line.classList.add('frb-md-list-continuation');line.style.paddingInlineStart=((li.depth+1)*1.6)+'em';body=s.slice(li.prefix);}
        if(li?.kind==='item'){
          line.classList.add('frb-md-list');line.style.paddingInlineStart=(li.depth*1.6)+'em';body=s.slice(li.prefix);
          const task=/^\[([ xX])\](?:[ \t]+|$)/.exec(body);
          if(task){const box=document.createElement('input');box.type='checkbox';box.checked=task[1]!==' ';box.disabled=readOnly||!onChange;box.className='frb-md-task';box.setAttribute('aria-label','タスク');box.addEventListener('mousedown',e=>{e.stopPropagation();e.preventDefault();});box.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();if(!box.disabled){const at=start+li.prefix+1;onChange(raw.slice(0,at)+(task[1]===' '?'x':' ')+raw.slice(at+1));}});line.append(box);body=body.slice(task[0].length);}
          else {const marker=document.createElement('span');marker.className='frb-md-list-marker';marker.textContent=li.number===null?listSymbol(li.depth,symbols):li.number+'.';line.append(marker);}
        }
      }
      if(body){if(line.classList.contains('frb-md-list')){const content=document.createElement('span');content.className='frb-md-list-body';appendInline(content,body);line.append(content);}else appendInline(line,body);}
    });return root;
  }
  global.FRBMarkdownCore={codeRanges,renderCode,fenceInfo,escaped,inlineTokens,horizontalRule,listInfo,listMarker,listSymbol,columns,render,sourceButton,previewButton,expandButton,componentControls,sourceCopyButton,copyText,linkAttributes,openLink};
})(typeof window!=="undefined"?window:globalThis);
