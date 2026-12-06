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

  // One source-toggle presentation, independent of the editor host.
  const sourceIcon='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/></svg>';
  function sourceButton(button,label='原文'){
    button.type='button';button.classList.add('frb-source-button');button.innerHTML=sourceIcon;button.title=label;button.setAttribute('aria-label',label);return button;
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
  function render(value,{readOnly=true,onChange,tableBlocks,renderTable}={}){
    const root=document.createElement('span');root.className='frb-md-preview';
    const raw=String(value),lines=raw.split(/\r\n|\r|\n/),endings=raw.match(/\r\n|\r|\n/g)||[],fences=fenceInfo(lines);
    let offset=0,pre=null;
    lines.forEach((s,i)=>{
      const start=offset;offset+=s.length+(endings[i]?.length||0);
      const table=tableBlocks?.get(i);if(table&&renderTable){if(i===table.start)root.append(renderTable(table));return;}
      const f=fences.get(i);
      if(f){if(f.fence){if(i===f.block.start){pre=document.createElement('pre');pre.className='frb-md-fence';root.append(pre);}else pre=null;}else if(pre){if(i!==f.block.start+1)pre.append('\n');pre.append(s);}return;}
      const line=document.createElement('span');line.className='frb-md-line';root.append(line);
      let body=s,m;
      if(horizontalRule(s)){line.classList.add('frb-md-rule');return;}
      if((m=/^ {0,3}(#{1,6})[ \t]+(?=\S)/.exec(s))){line.classList.add('frb-md-heading','frb-md-h'+m[1].length);body=s.slice(m[0].length);}
      else if((m=/^\s*>[ \t]?/.exec(s))){line.classList.add('frb-md-quote');body=s.slice(m[0].length);}
      else if((m=/^(\s*)([-+*]|\d{1,9}[.)])([ \t]+)(?=\S)/.exec(s))){
        line.classList.add('frb-md-list');line.style.paddingInlineStart=(.8+Math.min(m[1].length,16)*.45)+'em';body=s.slice(m[0].length);
        const task=/^\[([ xX])\](?:[ \t]+|$)/.exec(body);
        if(task){const box=document.createElement('input');box.type='checkbox';box.checked=task[1]!==' ';box.disabled=readOnly||!onChange;box.className='frb-md-task';box.setAttribute('aria-label','タスク');box.addEventListener('mousedown',e=>{e.stopPropagation();e.preventDefault();});box.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();if(!box.disabled){const at=start+m[0].length+1;onChange(raw.slice(0,at)+(task[1]===' '?'x':' ')+raw.slice(at+1));}});line.append(box);body=body.slice(task[0].length);}
        else {const marker=document.createElement('span');marker.className='frb-md-list-marker';marker.textContent=(m[2].length===1?'•':m[2])+' ';line.append(marker);}
      }
      if(body){if(line.classList.contains('frb-md-list')){const content=document.createElement('span');content.className='frb-md-list-body';appendInline(content,body);line.append(content);}else appendInline(line,body);}
    });return root;
  }
  global.FRBMarkdownCore={fenceInfo,escaped,inlineTokens,horizontalRule,render,sourceButton,sourceCopyButton,copyText,linkAttributes,openLink};
})(typeof window!=="undefined"?window:globalThis);
