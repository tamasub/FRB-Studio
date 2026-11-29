import {fieldReadonly} from './field_contract.mjs';
import {markdownStyles,markdownScripts} from './markdown_assets.mjs';
let loading,commands;
function asset(url,style){return new Promise((resolve,reject)=>{const node=document.createElement(style?'link':'script');if(style){node.rel='stylesheet';node.href=url;}else node.src=url;node.onload=resolve;node.onerror=()=>reject(Error('Markdown部品の読込失敗: '+url));document.head.append(node);});}
export function prepareMarkdownFields(request){
 if(!loading)loading=(async()=>{await Promise.all(markdownStyles.map(url=>asset(url,true)));for(const url of markdownScripts){if(url.endsWith('/mermaid.min.js')){try{await asset(url,false);}catch{/* existing Diagram adapter preserves original when Mermaid absent */}}else await asset(url,false);}
  const registry=new window.FRBDataSource.Registry().register('sqlite',new window.FRBDataSource.SQLiteAdapter({request}));commands=new window.FRBDocumentCommands(registry);
 })();return loading;
}
export function mountMarkdownField({field,value,wrap,onChange}){
 if(typeof value!=='string')throw Error((field.caption||field.field)+': Markdown文字列が必要です');
 const host=document.createElement('div');host.className='ge-markdown-host';host.id='field_'+field.field.replace(/\W/g,'_');
 wrap.classList.add('ge-markdown-field');wrap.append(host);
 const bar=document.createElement('div');bar.className='ge-markdown-bar';const live=document.createElement('button'),source=document.createElement('button');for(const b of [live,source])b.type='button';live.textContent='Live Preview';source.textContent='原文';bar.append(live,source);host.before(bar);
 const component=new window.FRBMarkdownEditor({value,label:field.caption||field.field,theme:document.documentElement.dataset.theme,readOnly:fieldReadonly(field)});
 component.mount(host);const detach=commands.bind(component);component.on('change',onChange);
 const mode=v=>{component.setMode(v);live.setAttribute('aria-pressed',String(v==='live-preview'));source.setAttribute('aria-pressed',String(v==='source'));};live.onclick=()=>mode('live-preview');source.onclick=()=>mode('source');mode('live-preview');
 return {input:host,component,setReadOnly:value=>component.setReadOnly(value),getValue:()=>component.getValue(),commit:()=>component.commitPendingEdits(),checkValidity:()=>true,refresh:()=>component.resize(),destroy:()=>{detach();component.destroy();}};
}
