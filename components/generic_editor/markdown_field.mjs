import {fieldReadonly,resolveRowAction} from './field_contract.mjs';
import {markdownStyles,markdownScripts,fieldStyles,fieldScripts} from './markdown_assets.mjs';
let loading,commands,logosHost;
const assets=new Map();
function asset(url,style){return assets.get(url)||loadAsset(url,style);}
function loadAsset(url,style){const task=new Promise((resolve,reject)=>{const node=document.createElement(style?'link':'script');if(style){node.rel='stylesheet';node.href=url;}else node.src=url;node.onload=resolve;node.onerror=()=>reject(Error('Markdown部品の読込失敗: '+url));document.head.append(node);});assets.set(url,task);return task;}
export async function prepareFieldComponents(){await Promise.all(fieldStyles.map(url=>asset(url,true)));for(const url of fieldScripts)await asset(url,false);}
export function prepareMarkdownFields(request,metrics=null){
 if(metrics)metrics.assets_reused=loading?1:0;
 if(!loading)loading=(async()=>{
  let started=metrics?performance.now():0;
  await Promise.all(markdownStyles.map(url=>asset(url,true)));
  if(metrics){metrics.css_ms=performance.now()-started;metrics.css_count=markdownStyles.length;}
  started=metrics?performance.now():0;
  for(const [index,url] of markdownScripts.entries()){
   const scriptStarted=metrics?performance.now():0;
   if(url.endsWith('/mermaid.min.js')){try{await asset(url,false);if(metrics)metrics.mermaid_loaded=1;}catch{if(metrics)metrics.mermaid_loaded=0;/* existing Diagram adapter preserves original when Mermaid absent */}}else await asset(url,false);
   if(metrics){const ms=performance.now()-scriptStarted;if(metrics.slowest_js_ms===undefined||ms>metrics.slowest_js_ms){metrics.slowest_js_ms=ms;metrics.slowest_js_index=index;}}
  }
  if(metrics){metrics.js_ms=performance.now()-started;metrics.js_count=markdownScripts.length;}
  started=metrics?performance.now():0;
  window.FRBDataExplorer.resolveRowAction=resolveRowAction;
  const registry=new window.FRBDataSource.Registry().register('sqlite',new window.FRBDataSource.SQLiteAdapter({request})).register('json',new window.FRBDataSource.JSONAdapter({request})).register('treasure',new window.FRBDataSource.TreasureAdapter({request}));commands=new window.FRBDocumentCommands(registry,{api:request});
  const history=(body)=>request('explorer/logos-history',{},body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  logosHost={registry,request,historyStore:{read:()=>history(),add:(kind,command)=>history({action:'add',kind,command}),delete:command=>history({action:'delete',command})}};

  if(metrics)metrics.registry_ms=performance.now()-started;
 })();return loading;
}
export function mountMarkdownField({field,value,wrap,onChange,propertyDefinitions,height,onResize,autoHeight=false,template=null,propertiesCollapsed=false,onPropertiesFold=null,allowAddProperties=false,startupMetrics=null,documentLayout=undefined,fieldComponentHost=null}){
 if(typeof value!=='string')throw Error((field.caption||field.field)+': Markdown文字列が必要です');
 const host=document.createElement('div');host.className='ge-markdown-host';if(autoHeight)host.classList.add('ge-markdown-auto-height');host.id='field_'+field.field.replace(/\W/g,'_');
 wrap.classList.add('ge-markdown-field');wrap.append(host);
 if(!autoHeight&&Number.isInteger(height)&&height>=80&&height<=20000)host.style.height=height+'px';
 // Native CSS resize writes an inline pixel height; viewport changes do not.
 // Capture only explicitly chosen sizes, so untouched fields stay responsive.
 const captureHeight=()=>{if(autoHeight)return;const h=Number.parseFloat(host.style.height);if(host.style.height.endsWith('px')&&Number.isFinite(h)&&h>=80&&h<=20000)onResize?.(Math.round(h));};
 const bar=document.createElement('div');bar.className='ge-markdown-bar';const live=document.createElement('button'),source=document.createElement('button');for(const b of [live,source])b.type='button';live.setAttribute('aria-label','Live Preview');live.title='Live Preview';source.setAttribute('aria-label','原文');source.title='原文';
 window.FRBMarkdownCore.previewButton(live);
 window.FRBMarkdownCore.sourceButton(source);
 // Comment-layer toggle: the bar owns its presence, badge and state.
 // No comments in the document means no icon at all.
 const commentToggle=document.createElement('button');commentToggle.hidden=true;let commentsVisible=true,currentMode='live-preview';
 const syncCommentToggle=()=>{const count=component.commentCount?.()||0;commentToggle.hidden=!count;if(count)window.FRBCommentComponent.toggleButton(commentToggle,count,commentsVisible);commentToggle.disabled=currentMode==='source';};
 commentToggle.onclick=()=>{commentsVisible=!commentsVisible;component.setCommentsVisible(commentsVisible);syncCommentToggle();};
 bar.append(commentToggle,live,source);
 // Forger document mode controls belong to the existing file header.
 const heading=wrap.classList.contains('forge-document-body')?document.querySelector('main>.heading'):null;
 (heading||host).append(bar);
 const defaultSymbols=['●','○','▪','▪','▪','▪'],symbolKey='frb.markdown.listSymbols.v1';
 const validSymbols=arr=>Array.isArray(arr)&&arr.length>0&&arr.length<=24&&arr.every(x=>typeof x==='string'&&Array.from(x).length===1&&!/\s/u.test(x));
 const savedSymbols=()=>{try{const a=JSON.parse(localStorage.getItem(symbolKey));return validSymbols(a)?a:null;}catch{return null;}};
 const listSymbols=validSymbols(field.list_symbols)?field.list_symbols:savedSymbols()||defaultSymbols;
 // Frame border on/off is per frame (2026-12-31): the border-off
 // token on that Box/Fieldset opening line, written through the
 // frame-scoped port its gear hands over. It is not an editor-wide
 // preference -- turning one Box off must not turn every Box off.
 // One settings dialog: the Body bar gear opens it without a frame
 // (no border row), a frame gear opens it with that frame's port.
 let openSettings=null;
 const component=new window.FRBMarkdownEditor({value,listSymbols,startupMetrics,documentLayout,logosHost,fieldComponentHost,onOpenSettings:port=>openSettings?.(port),label:field.caption||field.field,theme:document.documentElement.dataset.theme,readOnly:fieldReadonly(field),propertyDefinitions,template,tableIndent:field.table_indent,propertiesCollapsed,onPropertiesFold});
 const content=document.createElement('div');content.className='ge-markdown-content';host.append(content);
 let started=startupMetrics?performance.now():0;
 component.mount(content);
 if(startupMetrics){startupMetrics.markdown_mount_ms=(startupMetrics.markdown_mount_ms||0)+performance.now()-started;startupMetrics.markdown_fields=(startupMetrics.markdown_fields||0)+1;startupMetrics.markdown_chars=(startupMetrics.markdown_chars||0)+value.length;startupMetrics.markdown_lines=(startupMetrics.markdown_lines||0)+component.cm.lineCount();}
 started=startupMetrics?performance.now():0;
 const detach=commands.bind(component);
 if(startupMetrics)startupMetrics.markdown_bind_ms=(startupMetrics.markdown_bind_ms||0)+performance.now()-started;
 const themeObserver=new MutationObserver(()=>{const theme=document.documentElement.dataset.theme||"light";document.documentElement.classList.toggle("dark",theme==="dark");component.setTheme(theme);});themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});component.on('change',()=>{syncAdd();onChange();});const sizeObserver=new ResizeObserver(()=>{captureHeight();component.resize();});sizeObserver.observe(host);
 // Presentation preference, never part of the Markdown or DataJSON.
 const settings=document.createElement('button');settings.type='button';settings.textContent='⚙';settings.title='マークダウンエディターの設定';settings.setAttribute('aria-label',settings.title);bar.append(settings);
 const dialog=document.createElement('dialog');dialog.className='ge-markdown-list-settings';dialog.setAttribute('aria-label',settings.title);
 const title=document.createElement('strong');title.textContent=settings.title;dialog.append(title);const symbolsTitle=document.createElement('div');symbolsTitle.textContent='箇条書き記号';dialog.append(symbolsTitle);
 const inputs=[];for(let i=0;i<6;i++){const label=document.createElement('label');label.textContent='Level '+(i+1)+(i===5?' 以降':'');const input=document.createElement('input');input.type='text';input.setAttribute('aria-label',label.textContent);label.append(input);dialog.append(label);inputs.push(input);}
 const borderLabel=document.createElement('label');borderLabel.className='ge-frame-border-setting';const borderText=document.createElement('span');borderLabel.append(borderText);const borderInput=document.createElement('input');borderInput.type='checkbox';borderLabel.append(borderInput);dialog.append(borderLabel);
 const actions=document.createElement('div');actions.className='ge-markdown-list-settings-actions';const reset=document.createElement('button'),cancel=document.createElement('button'),save=document.createElement('button');for(const b of [reset,cancel,save])b.type='button';reset.textContent='標準に戻す';cancel.textContent='キャンセル';save.textContent='適用';actions.append(reset,cancel,save);dialog.append(actions);document.body.append(dialog);
 const fill=a=>inputs.forEach((input,i)=>{input.value=a[Math.min(i,a.length-1)];input.setCustomValidity('');});
 let framePort=null;
 openSettings=port=>{try{component.commitPendingEdits();framePort=port||null;fill(component.options.listSymbols||defaultSymbols);borderLabel.hidden=!framePort;if(framePort){borderText.textContent='この'+(framePort.kind==='fieldset'?'Fieldset':'Box')+'の枠線を表示する';borderInput.setAttribute('aria-label',borderText.textContent);borderInput.checked=framePort.border();}dialog.showModal();}catch{}};settings.onclick=()=>openSettings(null);
 reset.onclick=()=>{fill(defaultSymbols);borderInput.checked=true;};cancel.onclick=()=>dialog.close();save.onclick=()=>{const a=inputs.map(i=>i.value);if(!validSymbols(a)){for(const input of inputs)input.setCustomValidity(validSymbols([input.value])?'':'空白以外の1文字を入力してください');inputs.find(x=>!x.validity.valid)?.reportValidity();return;}try{localStorage.setItem(symbolKey,JSON.stringify(a));}catch{}component.setListSymbols(a);if(framePort)framePort.setBorder(borderInput.checked);dialog.close();window.dispatchEvent(new CustomEvent('frb-list-symbols-changed',{detail:{sender:component,symbols:a}}));};
 for(const input of inputs)input.addEventListener('input',()=>input.setCustomValidity(''));
 const updateSymbols=e=>{if(e.detail.sender!==component&&!validSymbols(field.list_symbols)&&!component._grids.some(g=>g.editing)&&!component._inlineEdit)component.setListSymbols(e.detail.symbols);};window.addEventListener('frb-list-symbols-changed',updateSymbols);
 const add=document.createElement('button');add.type='button';add.className='ge-add-properties';add.textContent='＋ プロパティを追加';add.title='文書先頭にプロパティを追加';add.onclick=()=>{if(component.addDocumentProperties())syncAdd();};if(allowAddProperties)bar.prepend(add);function syncAdd(){add.hidden=!allowAddProperties||component.cm.getOption('readOnly')||!!window.FRBDocumentProperties.parse(component.getValue());}syncAdd();
 const mode=v=>{try{component.setMode(v);}catch{host.querySelector('.frb-grid-source-input[aria-invalid=true]')?.focus({preventScroll:true});return;}currentMode=v;live.setAttribute('aria-pressed',String(v==='live-preview'));source.setAttribute('aria-pressed',String(v==='source'));syncCommentToggle();};live.onclick=()=>mode('live-preview');source.onclick=()=>mode("source");component.on('comments',syncCommentToggle);syncCommentToggle();
 started=startupMetrics?performance.now():0;
 mode("live-preview");
 if(startupMetrics)startupMetrics.markdown_mode_ms=(startupMetrics.markdown_mode_ms||0)+performance.now()-started;
 // Stop measuring before user interaction, even though this editor remains mounted.
 component.options.startupMetrics=null;
 return {input:host,component,setReadOnly:value=>{component.setReadOnly(value);syncAdd();},getValue:()=>component.getValue(),commit:()=>component.commitPendingEdits(),checkValidity:()=>true,refresh:()=>component.resize(),captureHeight,destroy:()=>{sizeObserver.disconnect();themeObserver.disconnect();detach();window.removeEventListener('frb-list-symbols-changed',updateSymbols);dialog.remove();component.destroy();bar.remove();}};
}
