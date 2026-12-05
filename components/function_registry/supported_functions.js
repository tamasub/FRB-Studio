(function(g){'use strict';
// The sole source of truth for shipped functions: metadata AND executable code.
// Register another compatible function here without changing the evaluator/UI.
g.FRBFunctionRegistry.standard.registerFunction({
  id:'max',
  caption:'最大値',
  description:'複数の数値または日時のうち最大値を返す。日時は実際の時刻で比較する。',
  keywords:['最大','最新','大きい方','新しい日付'],
  supportedTypes:['number','datetime'],
  arguments:[{kind:'field',repeat:true,type:'same_as_result'}],
  minArgs:2,
  maxArgs:null,
  nullPolicy:'ignore',
  execute(values,{type}){
    const comparable=v=>{
      if(type==='number'){
        if(typeof v==='number'&&Number.isFinite(v))return v;
        throw Error('max: 数値ではありません');
      }
      // Require an ISO timestamp with explicit timezone, never local-time guessing.
      if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(v)){
        const date=v.slice(0,10),d=new Date(date+'T00:00:00Z'),instant=Date.parse(v);
        if(Number.isFinite(instant)&&Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===date)return instant;
      }
      throw Error('max: タイムゾーン付きのISO日時ではありません');
    };
    let winner=values[0],best=comparable(winner);
    for(const v of values.slice(1)){const n=comparable(v);if(n>best){winner=v;best=n;}}
    return winner;
  }
});
})(globalThis);
