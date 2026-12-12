(function(g){'use strict';
// Presentation assembly only. The Core owns aggregate values and provenance.
function definition(fields, dimensions, metricKeys){
 const byId=new Map(fields.map(f=>[f.field,f]));
 const used=new Set(fields.map(f=>f.field));
 const unique=base=>{let id=base;while(used.has(id))id+='_' ;used.add(id);return id;};
 const countId=unique('__frb_count');
 const clean=(f,field=f.field)=>{const {value, ...rest}=f;return {...rest,field};};
 const columns=dimensions.map(id=>clean(byId.get(id)));
 const metrics=[];
 for(const key of metricKeys){
  if(key===null){metrics.push({operator:'count',as:countId});columns.push({field:countId,caption:'件数',width:80,type:'number'});}
  else {const f=byId.get(key),as=dimensions.includes(key)?unique(key+'_sum'):key;metrics.push({operator:'sum',field:key,as});columns.push({...clean(f,as),caption:dimensions.includes(key)?f.caption+'（合計）':f.caption,...(f.rawCaption!==undefined?{rawCaption:dimensions.includes(key)?f.rawCaption+'（合計）':f.rawCaption}:{})});}
 }
 return {columns,metrics};
}
g.FRBAggregationView=Object.freeze({definition});
})(globalThis);
