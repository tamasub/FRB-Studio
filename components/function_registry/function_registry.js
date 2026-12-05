(function(g){'use strict';
// One registration contract for standard and future overlay providers.
class FunctionRegistry {
  #entries = new Map();
  registerFunction(def) {
    const {execute,...spec}=def;
    if(typeof execute!=='function'||typeof spec.id!=='string'||!/^\p{L}[\p{L}\p{N}_]*$/u.test(spec.id)||!Array.isArray(spec.supportedTypes)||!spec.supportedTypes.length||!Number.isInteger(spec.minArgs)||spec.minArgs<0||(spec.maxArgs!==null&&(!Number.isInteger(spec.maxArgs)||spec.maxArgs<spec.minArgs)))throw Error('関数登録定義が不正です');
    const id=spec.id.toLowerCase();
    if(this.#entries.has(id))throw Error('関数IDが重複しています: '+id);
    this.#entries.set(id,{spec:JSON.parse(JSON.stringify({...spec,id})),execute});
    return this;
  }
  catalog(){return {functions:[...this.#entries.values()].map(e=>JSON.parse(JSON.stringify(e.spec)))};}
  describe(id){const entry=this.#entries.get(String(id).toLowerCase());if(!entry)throw Error('未サポート関数: '+id);return JSON.parse(JSON.stringify(entry.spec));}
  bind(id,{type,argCount}){
    const spec=this.describe(id),entry=this.#entries.get(spec.id);
    if(!spec.supportedTypes.includes(type))throw Error(spec.id+' は型 '+type+' に対応していません');
    if(argCount<spec.minArgs||(spec.maxArgs!==null&&argCount>spec.maxArgs))throw Error(spec.id+' の引数の個数が不正です');
    return values=>{
      if(!Array.isArray(values)||values.length!==argCount)throw Error('引数の個数が不正です');
      const args=spec.nullPolicy==='ignore'?values.filter(v=>v!==null&&v!==undefined&&v!==''):values;
      if(spec.nullPolicy==='ignore'&&!args.length)return null;
      return entry.execute(args,{type});
    };
  }
}
g.FRBFunctionRegistry=Object.freeze({FunctionRegistry,standard:new FunctionRegistry()});
})(globalThis);
