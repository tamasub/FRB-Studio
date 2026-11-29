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
  function inlineTokens(s, start) {
    const out=[];
    const re= /(?<code>`+)(?<codeBody>[^`\n]+?)\k<code>(?!`)|(?<link>\[(?<label>[^\]\n]+)\]\((?<url>[^\s()]+)(?:[ \t]+"(?<title>[^"\n]*)")?\))|(?<strong>\*\*|__)(?!\s)(?<strongBody>.+?)(?<!\s)\k<strong>|(?<strike>~~)(?!\s)(?<strikeBody>[^~\n]+?)(?<!\s)~~|(?<em>\*|_)(?!\s)(?<emBody>[^*_\n]+?)(?<!\s)\k<em>/g;
    re.lastIndex=start;
    for(let m;(m=re.exec(s));){
      const g=m.groups, from=m.index,to=from+m[0].length;
      if(escaped(s,from))continue;
      if(g.link){out.push({from,to,bodyFrom:from+1,bodyTo:from+1+g.label.length,cls:'link',url:g.url,title:g.title});continue;}
      const delim=g.code||g.strong||g.strike||g.em;
      if(escaped(s,to-delim.length))continue;
      if(delim[0]==='_'&&/[\p{L}\p{N}]/u.test(s[from-1]||''))continue;
      const body=g.codeBody||g.strongBody||g.strikeBody||g.emBody;
      if(!g.code&&(!body||/^\s|\s$/.test(body)))continue;
      out.push({from,to,bodyFrom:from+delim.length,bodyTo:to-delim.length,cls:g.code?'code':g.strong?'strong':g.strike?'strike':'em',color:g.code&&/^(?:#[\da-f]{3,8}|(?:rgba?|hsla?)\([^\n]+\))$/i.test(body)&&CSS.supports('color',body)?body:null});
    }
    return out;
  }
  const horizontalRule=s=>/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(s);

  function appendInline(parent,s){
    let last=0;
    const plain=t=>document.createTextNode(t.replace(/\\\|/g,'|'));
    for(const t of inlineTokens(s,0)){
      parent.append(plain(s.slice(last,t.from)));
      const tag={strong:'strong',em:'em',strike:'s',code:'code',link:'span'}[t.cls];
      const n=document.createElement(tag);n.className='frb-md-'+t.cls;
      const body=s.slice(t.bodyFrom,t.bodyTo);n.append(t.cls==='code'?document.createTextNode(body):plain(body));
      if(t.url)n.title=t.url;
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
        line.classList.add('frb-md-list');line.style.paddingInlineStart=Math.min(m[1].length,16)*.45+'em';body=s.slice(m[0].length);
        const task=/^\[([ xX])\](?:[ \t]+|$)/.exec(body);
        if(task){const box=document.createElement('input');box.type='checkbox';box.checked=task[1]!==' ';box.disabled=readOnly||!onChange;box.className='frb-md-task';box.setAttribute('aria-label','タスク');box.addEventListener('mousedown',e=>{e.stopPropagation();e.preventDefault();});box.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();if(!box.disabled){const at=start+m[0].length+1;onChange(raw.slice(0,at)+(task[1]===' '?'x':' ')+raw.slice(at+1));}});line.append(box);body=body.slice(task[0].length);}
        else {const marker=document.createElement('span');marker.className='frb-md-list-marker';marker.textContent=(m[2].length===1?'•':m[2])+' ';line.append(marker);}
      }
      if(body)appendInline(line,body);
    });return root;
  }
  global.FRBMarkdownCore={fenceInfo,escaped,inlineTokens,horizontalRule,render};
})(window);
