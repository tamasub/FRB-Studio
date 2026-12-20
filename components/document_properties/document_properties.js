(function(g){'use strict';
// Deliberately small YAML subset. Never rewrite the rest of the header.
const keyPattern=/^[\w-]+$/;
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function scalar(s){
 if(validDate(s))return {type:'date',value:s};
 if(/^"/.test(s)){try{const v=JSON.parse(s);return typeof v==='string'?{type:'text',value:v}:null;}catch{return null;}}
 if(/^'/.test(s))return /^'(?:[^']|'')*'$/.test(s)?{type:'text',value:s.slice(1,-1).replace(/''/g,"'")}:null;
 if(/^(true|false)$/i.test(s))return {type:'boolean',value:s.toLowerCase()==='true'};
 if(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)&&Number.isFinite(Number(s))&&(!Number.isInteger(Number(s))||Number.isSafeInteger(Number(s))))return {type:'number',value:Number(s)};
 if(/^\[/.test(s)){try{const v=JSON.parse(s);if(Array.isArray(v)&&v.every(x=>typeof x==='string'))return {type:'list',value:v};}catch{} // simple unquoted flow list
  if(/^\[\s*(?:[\w\p{L}.-]+\s*(?:,\s*[\w\p{L}.-]+\s*)*)?\]$/u.test(s)){const v=s.slice(1,-1).split(',').map(x=>x.trim()).filter(Boolean);if(v.every(x=>!/^(?:true|false|null|~|[-+]?\d|\.inf|\.nan)/i.test(x)))return {type:'list',value:v};}return null;}
 if(!s||/^(?:[!&*|>{}\[\]@`%?#,]|[-?:](?:\s|$))/.test(s)||/\s#|:\s|:$/.test(s)||/^(?:null|~|yes|no|on|off|[+-]?\.inf|\.nan)$/i.test(s)||/^[+-]?(?:0[xob][0-9a-f_]+|[0-9][0-9_]*(?:\.[0-9_]*)?(?:e[+-]?[0-9]+)?|\.[0-9]+)$/i.test(s)||/^\d{4}-\d{2}-\d{2}(?:$|[Tt ])/i.test(s))return null;
 return {type:'text',value:s};
}
function parse(value){const lines=String(value).replace(/\r\n?|\n/g,'\n').split('\n');if(lines[0]!=='---')return null;const end=lines.findIndex((l,i)=>i>0&&l==='---');if(end<1)return null;const properties=[];
 for(let i=1;i<end;i++){const m=/^([\w-]+):[ \t]*(.*)$/.exec(lines[i]);if(!m)continue;const raw=m[2].trim();let parsed=scalar(raw);let continuation=false;for(let j=i+1;j<end;j++){if(!lines[j].trim()||/^\s*#/.test(lines[j]))continue;continuation=/^\s|^-\s/.test(lines[j]);break;}
 let lastLine=i;
 // A simple YAML tags block list is safe only when every continuation is a plain
 // string entry; comments, anchors, nested values and mixed syntax stay raw.
 if(['tags','topics','actions'].includes(m[1])&&!raw&&continuation){const values=[];let j=i+1;for(;j<end;j++){const match=/^[ \t]*-[ \t]+(.+)$/.exec(lines[j]);if(!match)break;const item=scalar(match[1].trim());if(item?.type!=='text')break;values.push(item.value);}if(values.length&& (j===end||/^[\w-]+:/.test(lines[j])||lines.slice(j,end).every(x=>!x.trim()||/^#/.test(x)))){parsed={type:'list',value:values};lastLine=j-1;continuation=false;}}
 properties.push({key:m[1],line:i,lastLine,raw,value:parsed?.value??null,type:parsed?.type||'raw',editable:!!parsed&&!continuation});}
 for(const p of properties)if(properties.filter(x=>x.key===p.key).length!==1)p.editable=false;
 // Adding a new entry is safe only in an ordinary top-level mapping, not after
 // an unrecognized root expression or explicit YAML document directive.
 const canAdd=lines.slice(1,end).every(l=>!l.trim()||/^\s*#|^\s+|^-\s|^[\w-]+:/.test(l)) && !lines.slice(1,end).some(l=>/^-\s/.test(l)&&!properties.length);
 return {start:0,end,properties,lines:lines.slice(0,end+1),canAdd};}
function source(raw){const p=parse(raw), vals=p?.properties.filter(x=>x.key==='datasource')||[];if(vals.length!==1||!vals[0].editable||typeof vals[0].value!=='string'||!vals[0].value.trim())throw Error('文書先頭のプロパティ datasource にDBまたはJSONパスを1つ指定してください。');const path=vals[0].value;return {type:/\.json$/i.test(path)?'json':/\.(db|sqlite|sqlite3)$/i.test(path)?'sqlite':'unknown',path};}
function serialize(type,value){if(type==='date'){if(value==='')return '""';if(!validDate(value))throw Error('有効な日付を指定してください。');return value;}if(type==='text')return JSON.stringify(String(value));if(type==='list'){if(!Array.isArray(value)||!value.every(x=>typeof x==='string'))throw Error('文字列のリストを指定してください。');return JSON.stringify(value);}if(type==='boolean')return value?'true':'false';if(type==='number'){if(String(value).trim()===''||!Number.isFinite(Number(value))||(Number.isInteger(Number(value))&&!Number.isSafeInteger(Number(value))))throw Error('有効な数値を入力してください。');return String(Number(value));}throw Error('原文で編集してください。');}
// YAML is the document owner's responsibility. The Property Grid receives
// presentation descriptors and returns typed requests, never YAML source.
function render(block,onEdit,opts={}){
 const defs=Array.isArray(opts.definitions)?opts.definitions:[],writable=!!opts.start&&!opts.readOnly;
 const compatible=(p,d)=>p.type===d.type||d.type==='date'&&p.type==='text'&&(p.value===''||validDate(p.value));
 const initial=g.FRBPropertyGrid.defaultValue;
 const change=(p,d,value,remove=false)=>{const lines=block.lines.slice();if(remove){lines.splice(p.line,(p.lastLine??p.line)-p.line+1);}else{const raw=p&&compatible(p,d)&&JSON.stringify(value)===JSON.stringify(p.value)?p.raw:serialize(d.type,value);const line=d.key+': '+raw;if(p&&p.line!=null){if(raw!==p.raw)lines.splice(p.line,(p.lastLine??p.line)-p.line+1,line);}else lines.splice(block.end,0,line);}return lines.join('\n');};
 const rawRows=[...block.properties];for(const d of defs)if(d.standard&&!rawRows.some(p=>p.key===d.key))rawRows.unshift({key:d.key,line:null,type:d.type,value:initial(d),editable:true});
 const rows=rawRows.map(p=>{
  const d=defs.find(d=>d.key===p.key);
  const presentation=d?.key==='image_storage_id'&&d.editor==='combo'?{...d,choices:[...new Set([...(d.choices||[]),...block.properties.filter(x=>x.editable&&x.key!==p.key&&['text','number','boolean','date'].includes(x.type)).map(x=>'%'+x.key+'%')])]}:d;
  const definition=presentation?{...presentation,label:p.key,...(presentation.editor==='file-select'?{browseLabel:'JSONデータソースを選択'}:{})}:undefined;
  const canEdit=!!d&&p.editable&&compatible(p,d);
  return {...p,definition,canEdit,removable:canEdit&&!d.standard&&p.line!=null,readOnlyReason:'Forger未定義または複雑な値：原文を保持'};
 });
 const available=defs.filter(d=>!d.standard&&!rows.some(p=>p.key===d.key)).map(d=>({...d,label:d.key}));
 return g.FRBPropertyGrid.render({rows,available,canAdd:block.canAdd},{
  readOnly:!writable,start:opts.start,pick:opts.pick,collapsed:opts.collapsed,onFold:opts.onFold,onResize:el=>el.dispatchEvent(new Event('frb-diagram-resize')),
  prepareChange(req){const next=change(req.row,req.definition,req.value,req.operation==='remove');return ()=>opts.apply(next);}
 });
}
function update(raw,values){
 const header=parse(raw);if(!header)throw Error('文書プロパティがありません');
 const lines=header.lines.slice(),patches=[];
 for(const [key,value] of Object.entries(values)){
  if(!keyPattern.test(key)||typeof value!=='string'||['__proto__','constructor','prototype'].includes(key))throw Error('プロパティ更新定義が不正です');
  const found=header.properties.filter(p=>p.key===key);const p=found[0];
  if(found.length>1||(p&&!p.editable)||(!p&&!header.canAdd))throw Error(key+': 原文を安全に変更できません');
  if(p&&p.value===value)continue;
  patches.push({line:p?.line??header.end,count:p?(p.lastLine-p.line+1):0,text:key+': '+serialize('text',value)});
 }
 for(const p of patches.sort((a,b)=>b.line-a.line))lines.splice(p.line,p.count,p.text);
 return lines.join('\n');
}
g.FRBDocumentProperties={parse,source,render,update};
})(globalThis);
