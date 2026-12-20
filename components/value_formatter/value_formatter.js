(function(g){'use strict';
// Pure presentation: no source, ViewDef, DOM or aggregate dependencies.
const raw=v=>v==null?'':typeof v==='object'?JSON.stringify(v):String(v);
const resolver=()=>g.FRBCommonNamedAssetResolver;
const aliases=id=>resolver().prefixAliases(id,'studio.format.');
const options=id=>({aliases:aliases(id),accept:Boolean});
const result=found=>found.status==='RESOLVED'?{id:found.id,definition:found.definition}:undefined;
function lookup(config,id){
 return result(resolver().resolveFlat(id,config?.formats,options(id)));
}
function resolve(config,{explicit,fieldFormat,fieldTypeFormat,type}={}){
 const id=explicit??fieldFormat??fieldTypeFormat??resolver().own(config?.type_defaults,type)??'raw';
 return lookup(config,id)||{id,definition:{kind:'raw'}};
}
// Existing presentation fallback, distinct from the shared name resolution outcome.
function resolveInLayers(layers,opts={}){
 const list=Array.isArray(layers)?layers:[];
 const id=opts.explicit??opts.fieldFormat??opts.fieldTypeFormat;
 if(id!=null){
  return result(resolver().resolveLayers(id,list.map(layer=>({table:layer?.formats})),options(id)))||{id,definition:{kind:'raw'}};
 }
 const defaults=list.map(layer=>({table:layer?.formats,id:resolver().own(layer?.type_defaults,opts.type)}));
 return result(resolver().resolveLayerDefaults(defaults,{aliasesFor:aliases,accept:Boolean}))||resolve(list[list.length-1],opts);
}
function format(value,def){
 if(value==null)return '';const original=raw(value);if(!def)return original;
 try{
  if(def.kind==='number'){
   if(typeof value!=='number'||!Number.isFinite(value))return original;
   const n=value*(def.scale??1)/(def.divisor??1);if(!Number.isFinite(n))return original;
   return new Intl.NumberFormat('ja-JP',{useGrouping:!!def.grouping,maximumFractionDigits:def.digits??2,minimumFractionDigits:def.fixed?(def.digits??2):0}).format(n)+(def.suffix??'');
  }
  if(def.kind==='duration_hms'){
   if(typeof value!=='number'||!Number.isFinite(value)||!Number.isSafeInteger(Math.trunc(value)))return original;
   const n=Math.floor(Math.abs(value));return (value<0?'-':'')+[Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
  }
  if(def.kind==='date'||def.kind==='datetime'){
   if(typeof value!=='string')return original;
   const m=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
   if(!m)return original;
   const day=new Date(m[1]+'-'+m[2]+'-'+m[3]+'T00:00:00Z');if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==m.slice(1,4).join('-'))return original;
   if(m[4]&&(Number(m[4])>23||Number(m[5])>59||Number(m[6]||0)>59))return original;
   let date=m.slice(1,4).join('/'),time=[m[4]||'00',m[5]||'00',m[6]||'00'].join(':');
   if(m[7]){const d=new Date(value.replace(' ','T'));if(!Number.isFinite(+d))return original;const parts=Object.fromEntries(new Intl.DateTimeFormat('ja-JP',{timeZone:def.time_zone||'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));date=[parts.year,parts.month,parts.day].join('/');time=[parts.hour,parts.minute,parts.second].join(':');}
   return def.kind==='date'?date:date+' '+time;
  }
  if(def.kind==='time'&&typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value))return value.length===5?value+':00':value;
 }catch{/* invalid config/value never changes raw value */}
 return original;
}
// Data bars use the unrounded numeric column, with zero in the domain.
function dataBarDomain(values){
 let min=0,max=0;for(const v of values)if(typeof v==='number'&&Number.isFinite(v)){min=Math.min(min,v);max=Math.max(max,v);}
 return {min,max};
}
function dataBarRange(value,{min,max}){
 if(typeof value!=='number'||!Number.isFinite(value)||value===0||max===min)return null;
 const magnitude=Math.max(Math.abs(min),Math.abs(max));
 const lo=min/magnitude,hi=max/magnitude;
 const point=v=>Math.max(0,Math.min(100,(v/magnitude-lo)/(hi-lo)*100));
 const zero=point(0),end=point(value);
 return {start:Math.min(zero,end),end:Math.max(zero,end),negative:value<0};
}
g.FRBValueFormatter=Object.freeze({lookup,resolve,resolveInLayers,format,dataBarDomain,dataBarRange});
})(globalThis);
