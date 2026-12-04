/* Pure resolver, shared by hosts; no filesystem or editor dependency. */
(function(g){'use strict';
 const pattern=()=>/%([\w-]+)%/g;
 function resolve(text,vars,{strict=false}={}){
  const errors=[];let count=0;
  const expand=(s,stack)=>String(s).replace(pattern(),(raw,key)=>{
   if(++count>1000||stack.length>=32||stack.includes(key)){errors.push('循環参照または展開上限: '+key);return raw;}
   if(!Object.prototype.hasOwnProperty.call(vars,key)||vars[key]===null||typeof vars[key]==='object'){errors.push('未定義変数: '+key);return raw;}
   return expand(vars[key],[...stack,key]);
  });
  const value=expand(text,[]);if(strict&&errors.length)throw Error(errors[0]);return {value,errors};
 }
 function properties(raw){const p=g.FRBDocumentProperties?.parse(raw);return Object.fromEntries((p?.properties||[]).filter(x=>x.editable&&['string','number','boolean'].includes(typeof x.value)).map(x=>[x.key,x.value]));}
 g.FRBVariableResolver={resolve,properties,pattern};
})(globalThis);
