import {prepareMarkdownFields} from './markdown_field.mjs';
import {fieldsFromViewDef,isMarkdownField,resolveReferencedViewDef} from './field_contract.mjs';
// Classify by the document's declared ViewDef, not by a string's name/content.
// No dereferencing external files or rewriting the source JSON.
function registerDocumentMarkdown(root,presentation){
 if(!root||typeof root!=='object'||Array.isArray(root))return;
 const defs=root.view_defs;
 const definition=(data,fallback)=>{try{return Object.hasOwn(data,'view_def_id')?resolveReferencedViewDef(data,defs):fallback;}catch{return null;}};
 const visit=(data,def,base)=>{
  if(!data||typeof data!=='object'||Array.isArray(data)||def?.editor!=='generic_editor')return;
  let fields;try{fields=fieldsFromViewDef(def);}catch{return;}
  for(const f of fields){let v=data,p=base;for(const key of f.field.split('.')){if(!v||typeof v!=='object'||!Object.hasOwn(v,key)){v=undefined;break;}v=v[key];p+='['+JSON.stringify(key)+']';}
   if(isMarkdownField(f)&&typeof v==='string')presentation.registerMarkdown(p,v);
   else if(f.type==='objectArray'&&Array.isArray(v))v.forEach((item,i)=>{if(item&&typeof item==='object'&&!Array.isArray(item))visit(item,definition(item,f.item_view_def),p+'['+i+']');});
  }
 };
 visit(root,definition(root,root.view_def),'$');
}

// Same read-only explorer, alternate output boundary for Launch.
export function copyResult(result){return window.FRBDataExplorer.copyResult(result);}
export async function startQuickDive(api){
 const state=window.frbQuickDiveState={done:false};
 document.querySelector('.container').style.display='none';
 let air;
 let finishing=false;const finish=result=>{if(state.done||finishing)return;finishing=true;try{if(result)state.text=copyResult(result);}catch(e){state.error=e.message;}const done=()=>{state.done=true;air?.destroy();};const pending=window.FRBExplorerViewDef?.flush();if(pending)pending.then(results=>{if(results.some(r=>r.status==='rejected'))state.error='ViewDef 保存失敗';done();});else done();};
 try{
  const {path,type}=await api('/api/quick-dive');await prepareMarkdownFields(api);
  const request=(endpoint,params,options)=>api('/api/data/'+endpoint+'?'+new URLSearchParams(params),options);
  const jsonAdapter=new window.FRBDataSource.JSONAdapter({request});
  const registry=new window.FRBDataSource.Registry().register('json',jsonAdapter).register('sqlite',new window.FRBDataSource.SQLiteAdapter({request}));
  const adapter=registry.get(type==='sqlite'?'sqlite':'json');
  const presentation=window.FRBMarkdownOutline.presentation({api});
  if(type==='markdown')adapter.readDescriptor=async()=>presentation.parse((await api('/api/quick-dive/markdown')).raw);
  else if(type!=='sqlite'){const read=adapter.readDescriptor.bind(adapter);adapter.readDescriptor=async descriptor=>{const root=await read(descriptor);registerDocumentMarkdown(root,presentation);return root;};}
  air=new window.FRBAirGrid({registry,adapter,descriptor:{type:type||'json',direct:true,path},presentation,copyMode:true,onInsert:finish,onClose:()=>finish(),onDismiss:()=>finish()});
  air.open();state.fallback=!air.frames[0]?.win;if(state.fallback)air.native=false;state.ready=true;
 }catch(e){state.error=e.message;finish();}
}

// Launch folder entry point. Same Treasure Box, same output template, native clipboard exit.
export async function startTreasureExplore(api){
 const state=window.frbQuickDiveState={done:false};
 document.querySelector('.container').style.display='none';
 document.documentElement.dataset.treasureExplore='true';
 let finishing=false;const finish=result=>{if(state.done||finishing)return;finishing=true;try{if(result)state.text=copyResult(result);}catch(e){state.error=e.message;}const done=()=>{state.done=true;};const pending=window.FRBExplorerViewDef?.flush();if(pending)pending.then(results=>{if(results.some(r=>r.status==='rejected'))state.error='ViewDef 保存失敗';done();});else done();};
 try{
  await api('/api/treasure-context');
  await prepareMarkdownFields(api);
  const request=(endpoint,params,options)=>api('/api/data/'+endpoint+'?'+new URLSearchParams(params),options);
  const registry=new window.FRBDataSource.Registry().register('treasure',new window.FRBDataSource.TreasureAdapter({request}));
  const explorer=new window.FRBDataExplorer.DataExplorer(registry,{copyMode:true,rowActionContext:{api}});
  const loading=explorer.openTreasure(finish,()=>finish());
  state.ready=true;
  await loading;
 }catch(e){state.error=e.message;finish();}
}
