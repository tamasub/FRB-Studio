import {fieldReadonly,resolveRowAction} from './field_contract.mjs';
import {markdownStyles,markdownScripts} from './markdown_assets.mjs';
let loading,commands;
function asset(url,style){return new Promise((resolve,reject)=>{const node=document.createElement(style?'link':'script');if(style){node.rel='stylesheet';node.href=url;}else node.src=url;node.onload=resolve;node.onerror=()=>reject(Error('Markdown部品の読込失敗: '+url));document.head.append(node);});}
export function prepareMarkdownFields(request){
 if(!loading)loading=(async()=>{await Promise.all(markdownStyles.map(url=>asset(url,true)));for(const url of markdownScripts){if(url.endsWith('/mermaid.min.js')){try{await asset(url,false);}catch{/* existing Diagram adapter preserves original when Mermaid absent */}}else await asset(url,false);}
  window.FRBDataExplorer.resolveRowAction=resolveRowAction;
  const registry=new window.FRBDataSource.Registry().register('sqlite',new window.FRBDataSource.SQLiteAdapter({request})).register('json',new window.FRBDataSource.JSONAdapter({request})).register('treasure',new window.FRBDataSource.TreasureAdapter({request}));commands=new window.FRBDocumentCommands(registry,{api:request});
 })();return loading;
}
export function mountMarkdownField({field,value,wrap,onChange,propertyDefinitions,height,onResize,autoHeight=false,template=null,propertiesCollapsed=false,onPropertiesFold=null,allowAddProperties=false}){
 if(typeof value!=='string')throw Error((field.caption||field.field)+': Markdown文字列が必要です');
 const host=document.createElement('div');host.className='ge-markdown-host';if(autoHeight)host.classList.add('ge-markdown-auto-height');host.id='field_'+field.field.replace(/\W/g,'_');
 wrap.classList.add('ge-markdown-field');wrap.append(host);
 if(!autoHeight&&Number.isInteger(height)&&height>=80&&height<=20000)host.style.height=height+'px';
 // Native CSS resize writes an inline pixel height; viewport changes do not.
 // Capture only explicitly chosen sizes, so untouched fields stay responsive.
 const captureHeight=()=>{if(autoHeight)return;const h=Number.parseFloat(host.style.height);if(host.style.height.endsWith('px')&&Number.isFinite(h)&&h>=80&&h<=20000)onResize?.(Math.round(h));};
 const bar=document.createElement('div');bar.className='ge-markdown-bar';const live=document.createElement('button'),source=document.createElement('button');for(const b of [live,source])b.type='button';live.setAttribute('aria-label','Live Preview');live.title='Live Preview';source.setAttribute('aria-label','原文');source.title='原文';
 live.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 5C9 3.5 5 4 3 5v14c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0V5c-2-1-6-1.5-9 0zM12 5v14"/></svg>';
 window.FRBMarkdownCore.sourceButton(source);bar.append(live,source);
 // Forger document mode controls belong to the existing file header.
 const heading=wrap.classList.contains('forge-document-body')?document.querySelector('main>.heading'):null;
 (heading||host).append(bar);
 const component=new window.FRBMarkdownEditor({value,label:field.caption||field.field,theme:document.documentElement.dataset.theme,readOnly:fieldReadonly(field),propertyDefinitions,template,tableIndent:field.table_indent,propertiesCollapsed,onPropertiesFold});
 const content=document.createElement('div');content.className='ge-markdown-content';host.append(content);component.mount(content);const detach=commands.bind(component);const themeObserver=new MutationObserver(()=>{const theme=document.documentElement.dataset.theme||"light";document.documentElement.classList.toggle("dark",theme==="dark");component.setTheme(theme);});themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});component.on('change',()=>{syncAdd();onChange();});const sizeObserver=new ResizeObserver(()=>{captureHeight();component.resize();});sizeObserver.observe(host);
 const add=document.createElement('button');add.type='button';add.className='ge-add-properties';add.textContent='＋ プロパティを追加';add.title='文書先頭にプロパティを追加';add.onclick=()=>{if(component.addDocumentProperties())syncAdd();};if(allowAddProperties)bar.prepend(add);function syncAdd(){add.hidden=!allowAddProperties||component.cm.getOption('readOnly')||!!window.FRBDocumentProperties.parse(component.getValue());}syncAdd();
 const mode=v=>{try{component.setMode(v);}catch{host.querySelector('.frb-grid-source-input[aria-invalid=true]')?.focus({preventScroll:true});return;}live.setAttribute('aria-pressed',String(v==='live-preview'));source.setAttribute('aria-pressed',String(v==='source'));};live.onclick=()=>mode('live-preview');source.onclick=()=>mode('source');mode('live-preview');
 return {input:host,component,setReadOnly:value=>{component.setReadOnly(value);syncAdd();},getValue:()=>component.getValue(),commit:()=>component.commitPendingEdits(),checkValidity:()=>true,refresh:()=>component.resize(),captureHeight,destroy:()=>{sizeObserver.disconnect();themeObserver.disconnect();detach();component.destroy();bar.remove();}};
}
