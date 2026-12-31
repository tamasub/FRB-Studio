(function(g){'use strict';
// Shared snippet catalog: insertion and selection wrapping use the same descriptors.
const entry=(id,label,template,placeholder='',block=false,wrap=null)=>({id,label,template,placeholder,block,wrap});
// Field component source from the registry strategy alone (label,
// default field, defaults): no per-type branch anywhere. The unique
// field name is judged against the whole document body, not only the
// text this editor holds -- a frame segment editor and the document
// caret child editor see only their segment/prose, so the parent
// passes fieldComponentBody for the full body (2026-12-30).
const fieldEntry=strategy=>entry(strategy.fence,strategy.label,editor=>{
 const whole=editor.options.fieldComponentBody?.(),own=editor.getValue();
 const body=typeof whole==='string'&&whole!==own?whole+'\n'+own:own;
 return g.FRBFieldRegistry.source({dataPath:'$',field:editor.options.fieldComponentHost.nextField(body,strategy.defaultField,strategy.valueKind),type:strategy.type,...strategy.defaults});
},'',true);
const groups=[
 {label:'見出し',items:Array.from({length:6},(_,i)=>entry('h'+(i+1),'H'+(i+1),'#'.repeat(i+1)+' 見出し','見出し',true,t=>'#'.repeat(i+1)+' '+t))},
 {label:'リスト',items:[entry('bullet','箇条書き','- 項目','項目',true,t=>t.split('\n').map(x=>'- '+x).join('\n')),entry('numbered','番号付き','1. 項目','項目',true,t=>t.split('\n').map((x,i)=>`${i+1}. ${x}`).join('\n')),entry('task','チェックボックス（未完了）','- [ ] タスク','タスク',true,t=>'- [ ] '+t),entry('done','チェックボックス（完了）','- [x] タスク','タスク',true,t=>'- [x] '+t),entry('definition','定義リスト','<dl>\n  <dt>用語</dt>\n  <dd>説明</dd>\n</dl>','用語',true)]},
 {label:'装飾・注記',items:[...['info','warn','alert'].map(k=>entry(k,({info:'Info',warn:'Warn',alert:'Alert'})[k],`:::note ${k}\n本文\n:::`, '本文',true,t=>`:::note ${k}\n${t}\n:::`)),entry('quote','引用','> 引用','引用',true,t=>t.split('\n').map(x=>'> '+x).join('\n')),entry('rule','水平線','---','',true),entry('bold','太字','**文字**','文字',false,t=>'**'+t+'**'),entry('italic','斜体','*文字*','文字',false,t=>'*'+t+'*'),entry('strike','打ち消し','~~文字~~','文字',false,t=>'~~'+t+'~~')]},
 {label:'コード',items:[entry('codeblock','コードブロック','```text\nコード\n```','コード',true,t=>{const fence='`'.repeat(Math.max(3,...(t.match(/`+/g)||[]).map(x=>x.length+1)));return fence+'text\n'+t+'\n'+fence;}),entry('inlinecode','インラインコード','`code`','code',false,t=>{const f='`'.repeat(Math.max(1,...(t.match(/`+/g)||[]).map(x=>x.length+1)));return f+(t.includes('`')?' '+t+' ':t)+f;}),...['#ffce44','rgb(255,0,0)','rgba(0,255,0,0.4)','hsl(100, 10%, 10%)','hsla(100, 24%, 40%, 0.5)'].map((c,i)=>entry('color'+i,c,'`'+c+'`',c))]},
 {label:'コンポーネント',items:[...(g.FRBFieldRegistry?.list()||[]).map(fieldEntry),entry('logos','Logos（超わがままセット）','```logos\n超わがままセット()\n```','',true),...['box','row','column','fieldset'].map(k=>entry(k,({box:'Box',row:'Row（上下Box）',column:'Column（左右Box）',fieldset:'Fieldset'})[k],()=>g.FRBLayoutCore.templates[k],'',true)),...['',' open'].map((a,i)=>entry('details'+i,i?'Details（開いた状態）':'Details（閉じた状態）',`<details${a}><summary>タイトル</summary>\n\n本文\n</details>`,'タイトル',true,t=>`<details${a}><summary>タイトル</summary>\n\n${t}\n</details>`)),entry('comment','コメント','<!-- コメント -->','コメント',true,t=>'<!-- '+t+' -->')]},
 {label:'表・図',items:[entry('table','表','| 項目 | 値 |\n| --- | --- |\n|  |  |','項目',true),entry('mermaid','Mermaid','```mermaid\nflowchart TD\nA[開始] --> B[完了]\n```','開始',true),entry('diagram','FRB Diagram',()=>g.FRBLayoutCore.templates.diagram,'',true)]},
 {label:'リンク',items:[entry('link','リンク','[リンクテキスト](https://example.com "タイトル")','リンクテキスト',false,t=>'['+t+'](https://example.com "タイトル")')]}
];
const all=groups.flatMap(x=>x.items);function apply(editor,id,selection=null){const cm=editor.cm,c=all.find(x=>x.id===id);if(!cm||!c||!allowed(editor,c)||cm.getOption('readOnly'))return false;const from=selection?.from||cm.getCursor('from'),to=selection?.to||cm.getCursor('to'),selected=selection?.text??cm.getSelection();const start=cm.indexFromPos(from);let text=selected&&c.wrap?c.wrap(selected):typeof c.template==='function'?c.template(editor):c.template;const indent=!g.FRBFieldRegistry?.fence(c.id)&&c.block&&!selected?editor.blockInsertionIndent?.(from,id)||0:0;let prefix=c.block&&from.ch>0?'\n\n':'',suffix=c.block?'\n\n':'';if(indent){const pad=' '.repeat(indent);text=text.split('\n').map(l=>l?pad+l:l).join('\n');if(!cm.getLine(from.line).trim()&&from.ch){prefix='';text=text.slice(indent);}}const index=selected&&c.wrap?-1:c.placeholder?text.indexOf(c.placeholder):-1;cm.operation(()=>{cm.replaceRange(prefix+text+suffix,from,to,'+input');if(index>=0)cm.setSelection(cm.posFromIndex(start+prefix.length+index),cm.posFromIndex(start+prefix.length+index+c.placeholder.length));else cm.setCursor(cm.posFromIndex(start+prefix.length+text.length+suffix.length));});cm.focus();return true;}
function allowed(editor,c){if(g.FRBFieldRegistry?.fence(c.id)){
  // A field component can be inserted wherever the insertion lands
  // on a field surface: the Body editor, a frame segment editor
  // (nestedFieldComponents), and the document caret child editor
  // between controls (blockInsertHost splices at the caret boundary
  // of the parent surface). Table cells and plain prose editors have
  // neither host, so they stay excluded (2026-12-30).
  const o=editor.options;
  return !!o.fieldComponentHost&&((!editor.depth&&!o.compact)||o.nestedFieldComponents===true||!!o.blockInsertHost);
 }if(c.id==='logos')return !!editor.options.logosHost&&!editor.depth;return c.id!=='table'||editor.options.allowTables!==false;}
g.FRBMarkdownSnippets={groups,apply,allowed};
// Legacy asset name retained for the shared snippet catalog; the popup is FRBContextMenu.
})(window);
