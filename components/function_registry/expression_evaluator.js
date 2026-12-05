(function(g){'use strict';
// Deliberately small grammar: =function([field],[field],...). No JS evaluation.
// Input field IDs are stable identifiers, not captions. No nested calls yet.
function compile(expression,{type,fields,registry=g.FRBFunctionRegistry.standard}={}){
  if(typeof expression!=='string'||expression.length>4096)throw Error('数式の定義が不正です');
  const match=/^\s*=\s*([\p{L}][\p{L}\p{N}_]*)\s*\(\s*([^()]*)\s*\)\s*$/u.exec(expression);
  if(!match)throw Error('数式は =関数([項目ID],[項目ID]) 形式で指定してください');
  const names=match[2].trim()?match[2].split(',').map(arg=>{
    const field=/^\s*\[([^\[\]\r\n]+)\]\s*$/u.exec(arg);
    if(!field||!field[1].trim())throw Error('数式の引数は [項目ID] で指定してください');
    return field[1];
  }):[];
  if(fields)for(const field of names)if(!fields.has(field))throw Error('数式の参照項目がありません: '+field);
  const run=registry.bind(match[1],{type,argCount:names.length});
  return row=>run(names.map(field=>Object.hasOwn(row,field)?row[field]:undefined));
}
g.FRBExpressionEvaluator=Object.freeze({compile,evaluate:(expression,row,options)=>compile(expression,options)(row)});
})(globalThis);
