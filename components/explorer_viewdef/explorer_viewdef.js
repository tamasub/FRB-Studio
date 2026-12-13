(function(g){'use strict';
const type=f=>f.format_type||f.type;
function display(v,f,config){return g.FRBValueFormatter.format(v,g.FRBValueFormatter.resolve(config,{explicit:f.format_ref,type:type(f)}).definition);}
function width(field,rows,config,defaults,measure){
 const w=defaults.grid.column_width,t=defaults.grid.type_defaults[type(field)]||defaults.grid.type_defaults[field.type]||{};
 if(t.width)return t.width;
 const header=measure(field.caption)+w.header_extra;
 const data=rows.length?Math.max(0,...rows.slice(0,w.sample_rows).map(r=>measure(display(r[field.field],field,config).slice(0,2048)))):w.empty_width-w.padding;
 return Math.ceil(Math.max(w.minimum,Math.min(w.maximum,Math.max(header,data)+w.padding)));
}
function resolve(fields,rows,profile,measure){
 const stored=new Map((profile.viewDef?.fields||[]).map(f=>[f.field,f]));
 const result=fields.map(f=>{const s=stored.get(f.field),t=profile.defaults.grid.type_defaults[type(f)]||profile.defaults.grid.type_defaults[f.type]||{};
  const next={...f,align:f.align||s?.align||t.align||'left'};
  if(s?.caption&&s.caption!==f.field&&f.caption===f.field)next.caption=s.caption;
  if(s?.visible===false)next.visible=false;
  if(s?.format_ref!==undefined)next.format_ref=s.format_ref;
  if(s?.width_source==='user'||!f.width&&s?.width)next.width=s.width;
  if(!Number.isFinite(Number(next.width))||Number(next.width)<=0)next.width=width(next,rows,profile.formats,profile.defaults,measure);
  const limits=profile.defaults.grid.column_width;next.width=Math.round(Math.max(limits.manual_minimum,Math.min(limits.manual_maximum,Number(next.width))));
  return next;
 });
 return {fields:result,missing:result.filter(f=>!stored.get(f.field)?.width&&profile.fields.includes(f.field)).map(f=>({field:f.field,width:f.width,width_source:'auto'}))};
}
function measureFor(list){const d=list.ownerDocument,canvas=d.createElement('canvas'),ctx=canvas.getContext('2d'),style=d.defaultView.getComputedStyle(list);if(ctx)ctx.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;return s=>ctx?Math.max(...String(s).split(/\r?\n/).map(t=>ctx.measureText(t).width)):String(s).length*8;}
const pending=new Set();
function track(p){pending.add(p);p.finally(()=>pending.delete(p)).catch(()=>{});return p;}
function flush(){return pending.size?Promise.allSettled([...pending]):null;}
// One existing ViewDef persistence route, also used by Grid. No new storage format.
function presentationStore(profile,adapter,onError){const enabled=!!adapter?.saveProfile;const save=(mode,fields)=>{if(!enabled)return Promise.resolve(null);return track(Promise.resolve().then(()=>adapter.saveProfile(profile,mode,fields)).catch(e=>{onError?.(Error('ViewDef 保存失敗: '+e.message));throw e;}));};return {enabled,restore(fields,rows,measure,restoreWidth=true){const source=restoreWidth?profile:{...profile,viewDef:{...profile.viewDef,fields:(profile.viewDef?.fields||[]).map(({width,width_source,...f})=>f)}};const result=resolve(fields,rows,source,measure);if(restoreWidth&&result.missing.length)save('initialize',result.missing).catch(()=>{});return result;},save};}
g.FRBExplorerViewDef=Object.freeze({resolve,width,display,measureFor,track,flush,presentationStore});
})(globalThis);
