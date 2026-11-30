import {fieldReadonly} from './field_contract.mjs';
import {markdownStyles,markdownScripts} from './markdown_assets.mjs';
let loading,commands;
function asset(url,style){return new Promise((resolve,reject)=>{const node=document.createElement(style?'link':'script');if(style){node.rel='stylesheet';node.href=url;}else node.src=url;node.onload=resolve;node.onerror=()=>reject(Error('Markdown部品の読込失敗: '+url));document.head.append(node);});}
export function prepareMarkdownFields(request){
 if(!loading)loading=(async()=>{await Promise.all(markdownStyles.map(url=>asset(url,true)));for(const url of markdownScripts){if(url.endsWith('/mermaid.min.js')){try{await asset(url,false);}catch{/* existing Diagram adapter preserves original when Mermaid absent */}}else await asset(url,false);}
  const registry=new window.FRBDataSource.Registry().register('sqlite',new window.FRBDataSource.SQLiteAdapter({request})).register('json',new window.FRBDataSource.JSONAdapter({request}));commands=new window.FRBDocumentCommands(registry);
 })();return loading;
}
export function mountMarkdownField({field,value,wrap,onChange,propertyDefinitions}){
 if(typeof value!=='string')throw Error((field.caption||field.field)+': Markdown文字列が必要です');
 const host=document.createElement('div');host.className='ge-markdown-host';host.id='field_'+field.field.replace(/\W/g,'_');
 wrap.classList.add('ge-markdown-field');wrap.append(host);
 const bar=document.createElement('div');bar.className='ge-markdown-bar';const live=document.createElement('button'),source=document.createElement('button');for(const b of [live,source])b.type='button';live.setAttribute('aria-label','Live Preview');live.title='Live Preview';source.setAttribute('aria-label','原文');source.title='原文';
 live.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 5C9 3.5 5 4 3 5v14c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0V5c-2-1-6-1.5-9 0zM12 5v14"/></svg>';
 source.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/></svg>';bar.append(live,source);host.append(bar);
 const component=new window.FRBMarkdownEditor({value,label:field.caption||field.field,theme:document.documentElement.dataset.theme,readOnly:fieldReadonly(field),propertyDefinitions});
 const content=document.createElement('div');content.className='ge-markdown-content';host.append(content);component.mount(content);const detach=commands.bind(component);const themeObserver=new MutationObserver(()=>{const theme=document.documentElement.dataset.theme||"light";document.documentElement.classList.toggle("dark",theme==="dark");component.setTheme(theme);});themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});component.on('change',onChange);
 const mode=v=>{try{component.setMode(v);}catch{host.querySelector('.frb-grid-source-input[aria-invalid=true]')?.focus({preventScroll:true});return;}live.setAttribute('aria-pressed',String(v==='live-preview'));source.setAttribute('aria-pressed',String(v==='source'));};live.onclick=()=>mode('live-preview');source.onclick=()=>mode('source');mode('live-preview');
 return {input:host,component,setReadOnly:value=>component.setReadOnly(value),getValue:()=>component.getValue(),commit:()=>component.commitPendingEdits(),checkValidity:()=>true,refresh:()=>component.resize(),destroy:()=>{themeObserver.disconnect();detach();component.destroy();}};
}
