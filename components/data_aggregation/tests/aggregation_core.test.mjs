import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const corePath = new URL('../aggregation_core.js', import.meta.url);
const sumPath = new URL('../../../wwwroot/js/responsibilities/grid_aggregator.js', import.meta.url);
function load(withSum = true) {
  const c = vm.createContext({});
  if (withSum) vm.runInContext(readFileSync(sumPath, 'utf8'), c);
  vm.runInContext(readFileSync(corePath, 'utf8'), c);
  return c;
}
const plain = v => JSON.parse(JSON.stringify(v));
const fields = ['service', 'country', 'city', 'title'].map(field => ({field,type:'text'}))
  .concat(['pv','seconds'].map(field => ({field,type:'number'})));
const count = {operator:'count',as:'count'};
const metrics = [count,{operator:'sum',field:'pv',as:'views'},{operator:'sum',field:'seconds',as:'eng'}];
const rows = Object.freeze([
  {service:'A',country:'日本',city:'X',title:'記事1',pv:5,seconds:12},
  {service:'B',country:'米国',city:'Y',title:'記事2',pv:3,seconds:30},
  {service:'A',country:'米国',city:'Y',title:'記事1',pv:7,seconds:21},
  {service:'B',country:'日本',city:'Z',title:'記事3',pv:0,seconds:null},
  {service:'A',country:'米国',city:'W',title:'記事1改',pv:4,seconds:3},
  {service:'A',country:'米国',city:'Y',title:'記事4',pv:2,seconds:5}
].map(Object.freeze));
const run = (overrides = {}, c = load()) => c.FRBDataAggregation.aggregate({rows,fields,dimensions:['country'],metrics,...overrides});

test('単一軸: COUNT と複数 SUM、Data に内部項目を混ぜない', () => {
  const result = run();
  assert.deepEqual(plain(result.rows), [{country:'日本',count:2,views:5,eng:12},{country:'米国',count:4,views:16,eng:59}]);
  assert.deepEqual(plain(result.sourceIndexes), [[0,3],[1,2,4,5]]);
});
test('複数軸と選択順: 列構成・グループの粒度が変化する', () => {
  const a=run({dimensions:['country','service']});
  const b=run({dimensions:['service','country']});
  assert.deepEqual(plain(a.rows), [
    {country:'日本',service:'A',count:1,views:5,eng:12},
    {country:'米国',service:'B',count:1,views:3,eng:30},
    {country:'米国',service:'A',count:3,views:13,eng:29},
    {country:'日本',service:'B',count:1,views:0,eng:null}
  ]);
  assert.deepEqual(Object.keys(b.rows[0]),['service','country','count','views','eng']);
  assert.deepEqual(plain(a.sourceIndexes),plain(b.sourceIndexes));
});
test('3軸以上も同一処理: 記事名やGA固有名を知らない', () => {
  const r=run({dimensions:['country','service','city','title']});
  assert.equal(r.rows.length,6);
  assert.deepEqual(Object.keys(r.rows[0]),['country','service','city','title','count','views','eng']);
});
test('軸なし総計・空データの契約', () => {
  assert.deepEqual(plain(run({dimensions:[]}).rows),[{count:6,views:21,eng:71}]);
  const empty=run({rows:[],dimensions:[]});
  assert.deepEqual(plain(empty.rows),[{count:0,views:null,eng:null}]);
  assert.deepEqual(plain(empty.drill([0])),[]);
  assert.deepEqual(plain(run({rows:[]}).rows),[]);
});
test('件数だけの汎用テーブルでは SUM 担当者も不要', () => {
  const r=run({metrics:[count],dimensions:['service']},load(false));
  assert.deepEqual(plain(r.rows),[{service:'A',count:4},{service:'B',count:2}]);
  assert.throws(()=>run({},load(false)),/未接続/);
});
test('絞り込み済みレコードだけを集計、検索ロジックを持たない', () => {
  const filtered=rows.filter(r=>r.city==='Y');
  const r=run({rows:filtered});
  assert.deepEqual(plain(r.rows),[{country:'米国',count:3,views:12,eng:56}]);
  assert.deepEqual(plain(r.drill([0])),plain(filtered));
});
test('集計元を選択・再集計・別方向へ掘る: 同じCoreで4階層、元データ不変', () => {
  const c=load(), before=JSON.stringify(rows), first=run({},c);
  const us=first.drill([1]);
  const second=run({rows:us,dimensions:['service']},c);
  assert.deepEqual(plain(second.rows),[{service:'B',count:1,views:3,eng:30},{service:'A',count:3,views:13,eng:29}]);
  const third=run({rows:second.drill([1]),dimensions:['city']},c);
  assert.deepEqual(plain(third.rows),[{city:'Y',count:2,views:9,eng:26},{city:'W',count:1,views:4,eng:3}]);
  const fourth=run({rows:third.drill([0]),dimensions:['title']},c);
  assert.deepEqual(plain(fourth.rows),[{title:'記事1',count:1,views:7,eng:21},{title:'記事4',count:1,views:2,eng:5}]);
  const branch=run({rows:first.drill([1]),dimensions:['title']},c);
  assert.equal(branch.rows.length,4);
  assert.equal(JSON.stringify(rows),before);
  assert.equal(first.drill([1])[0],rows[1]);
});
test('複数行選択の和集合: 重複選択は二重計上せず元の順序で返す', () => {
  const r=run();
  assert.deepEqual(plain(r.drill([1,0,1])),plain(rows));
  assert.deepEqual(plain(r.drill([])),[]);
  for(const selection of [[-1],[2],[0.2],['0'],null])assert.throws(()=>r.drill(selection),/選択/);
});
test('入力配列の順序変更で根拠がずれない・集計結果の索引を固定', () => {
  const source=[...rows]; const r=run({rows:source});source.reverse();source.pop();
  assert.deepEqual(plain(r.drill([0])),[rows[0],rows[3]]);
  assert.ok(Object.isFrozen(r.rows));assert.ok(Object.isFrozen(r.rows[0]));assert.ok(Object.isFrozen(r.sourceIndexes[0]));
});
test('区切り文字の衝突・数値文字列・真偽値・nullと欠損・空文字を区別', () => {
  const a=[{a:'x|y',b:'z'},{a:'x',b:'y|z'},{a:1,b:'z'},{a:'1',b:'z'},{a:true,b:'z'},{a:null,b:'z'},{b:'z'},{a:'',b:'z'}];
  const r=run({rows:a,fields:[{field:'a'},{field:'b'}],dimensions:['a','b'],metrics:[count]});
  assert.equal(r.rows.length,7);assert.deepEqual(plain(r.rows[5]),{a:null,b:'z',count:2});
  assert.deepEqual(plain(r.rows[6]),{a:'',b:'z',count:1});
});
test('null/欠損だけのSUMはnull・ゼロと負数を保持・同一項目の別名を許容', () => {
  const r=run({rows:[{pv:null,seconds:0},{seconds:-1},{seconds:0.5}],dimensions:[],metrics:[...metrics,{operator:'sum',field:'seconds',as:'eng2'}]});
  assert.deepEqual(plain(r.rows),[{count:3,views:null,eng:-0.5,eng2:-0.5}]);
});
test('不正な数値は黙って除外しない・非有限値とオーバーフローを拒否', () => {
  for (const pv of ['5','',true,{},NaN,Infinity]) assert.throws(()=>run({rows:[{pv}]}),/有限の数値/);
  assert.throws(()=>run({rows:[{pv:Number.MAX_VALUE},{pv:Number.MAX_VALUE}],dimensions:[]}),/有限の数値/);
});
test('不正な条件: 未定義軸・重複軸・別名衝突・未定義集計・数値型以外', () => {
  for (const o of [{dimensions:['missing']},{dimensions:['city','city']},{metrics:[]},{metrics:[{operator:'count',field:'title',as:'n'}]},{metrics:[{operator:'count',as:'country'}]},{metrics:[count,count]},{metrics:[{operator:'avg',field:'pv',as:'a'}]},{metrics:[{operator:'sum',field:'title',as:'s'}]},{metrics:[{operator:'sum',field:'unknown',as:'s'}]},{fields:[fields[0],fields[0]]}]) assert.throws(()=>run(o));
  for (const row of [null,[],42,{country:{name:'日本'}},{country:NaN}]) assert.throws(()=>run({rows:[row]}));
});
test('任意の列名: row / ドット / __proto__ を自前のキーとして扱う', () => {
  const data=[JSON.parse('{"row":"A","a.b":2,"__proto__":"X"}'),JSON.parse('{"row":"A","a.b":3,"__proto__":"X"}')];
  const r=run({rows:data,fields:[{field:'row'},{field:'__proto__'},{field:'a.b',type:'number'}],dimensions:['row','__proto__'],metrics:[{operator:'sum',field:'a.b',as:'sum'}]});
  assert.equal(r.rows[0].row,'A');assert.equal(r.rows[0].__proto__,'X');assert.equal(r.rows[0].sum,5);
  assert.ok(Object.hasOwn(r.rows[0],'__proto__'));
});
test('既存 GridAggregator.build を利用する（SUM の二重実装防止）', () => {
  const c=load();const original=c.GridAggregator.build;let calls=0;
  c.GridAggregator.build=opts=>{calls++;return original(opts);};
  const r=run({},c);assert.equal(calls,r.rows.length);
});
test('既存 TreasureAdapter と SmartSearch の検索結果をそのまま Core に渡す', async () => {
  const c=load(); c.window=c;
  for(const file of ['wwwroot/js/responsibilities/smart_search_engine.js','components/data_source/data_source.js']) {
    vm.runInContext(readFileSync(new URL('../../../'+file,import.meta.url),'utf8'),c);
  }
  const adapter=new c.FRBDataSource.TreasureAdapter({request:async()=>({rows,fields})});
  const snap=await adapter.snapshot({columns:[{field:'country',caption:'国',width:100,type:'text'},{field:'pv',caption:'値',width:80,type:'number'}]});
  const ast=c.StudioSmartSearch.parse('city!=X',snap.fields);
  const hits=snap.rows.filter(r=>c.StudioSmartSearch.evaluate(r,ast));
  const r=c.FRBDataAggregation.aggregate({rows:hits,fields:snap.fields,dimensions:['country'],metrics});
  assert.deepEqual(plain(r.rows),[{country:'米国',count:4,views:16,eng:59},{country:'日本',count:1,views:0,eng:null}]);
  assert.equal(r.drill([0])[0],rows[1]);
});
