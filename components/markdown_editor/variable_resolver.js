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
 // Only substituted folder-name fragments are normalized; literal paths remain
 // subject to strict server-side validation. Preview text is never normalized.
 function storageName(expression,vars){
  if(typeof expression!=='string'||!expression)throw Error('画像収録フォルダー名が未設定です');
  const token=pattern(),literal=expression.replace(token,'');
  if(/[<>:"/\\|?*\x00-\x1f]/.test(literal))throw Error('画像収録フォルダー名が不正です');
  const value=expression.replace(pattern(),(raw)=>{
   const v=resolve(raw,vars,{strict:true}).value;
   if(v.split(/[\\/]/).some(x=>x==='..'||x==='.'))throw Error('画像収録フォルダー名が不正です');
   return v.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
  });
  if(!pattern().test(expression))return value;
  let name=value.replace(/[. ]+$/g,m=>'_'.repeat(m.length));
  if(/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name))name='_'+name;
  if(!name||name.length>180)throw Error('画像収録フォルダー名が不正です（空または180文字超）');
  return name;
 }
 g.FRBVariableResolver={resolve,properties,pattern,storageName};
})(globalThis);
