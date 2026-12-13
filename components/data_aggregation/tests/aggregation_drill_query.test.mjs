import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const c=vm.createContext({});c.window=c;
for(const p of ['../../../wwwroot/js/responsibilities/smart_search_engine.js','../../../wwwroot/js/components/choice_combo/choice_combo.js','../../../wwwroot/js/ui/studio_smart_search_editor.js','../aggregation_core.js','../aggregation_explorer.js'])vm.runInContext(readFileSync(new URL(p,import.meta.url),'utf8'),c);
const search=c.StudioSmartSearch,build=c.FRBAggregationExplorer.buildDrillQuery;
const fields=[{field:'country',caption:'国',type:'text'},{field:'city',caption:'市区町村',type:'text'},{field:'service',caption:'サービス',type:'text'},{field:'num',caption:'数値',type:'number'}];
const rows=[{country:'Japan',city:'Akashi',service:'A',num:1},{country:'Japan',city:'Tokyo',service:'A',num:2},{country:'Japan',city:'Osaka',service:'B',num:3},{country:'US',city:'NY',service:'A',num:4},{country:'US',city:'LA',service:'B',num:5},{country:'Taiwan',city:'Taipei',service:'A',num:6}];
const matches=(rows,fields,q)=>rows.filter(r=>search.evaluate(r,search.parse(q,fields)));
function fixture({source=rows,schema=fields,query='',axes=['country'],indexes=[0]}={}){
 const result=c.FRBDataAggregation.aggregate({rows:matches(source,schema,query),fields:schema,dimensions:axes,metrics:[{operator:'count',as:'count'}]});
 const next=build({rows:source,fields:schema,query,axes,result,indexes});
 const hit=matches(source,schema,next),expected=Array.from(result.drill(indexes));assert.deepEqual(hit,expected);
 return {next,hit,result};
}
test('親条件と集計行条件を表示し、削除・全解除で元母体まで戻る',()=>{
 const {next,hit}=fixture({query:'市区町村!=Akashi'});assert.equal(next,'市区町村!=Akashi 国==Japan');assert.equal(hit.length,2);assert.equal(matches(rows,fields,'市区町村!=Akashi').length,5);assert.equal(matches(rows,fields,'').length,6);
});
test('親ORと複数軸・複数行は括弧で合成し、交差した別グループを拾わない',()=>{
 const {next,hit}=fixture({query:'国==Japan OR 国==US',axes:['country','service'],indexes:[0,3,0]});
 assert.equal(next,'(国==Japan OR 国==US) ((国==Japan サービス==A) OR (国==US サービス==B))');assert.deepEqual(hit.map(r=>r.num),[1,2,5]);
});
test('総計（軸なし）は親条件だけ、0件でも正常',()=>{
 assert.equal(fixture({query:'国==US',axes:[]}).next,'国==US');assert.equal(fixture({query:'国==missing',axes:[]}).hit.length,0);
});
test('大文字小文字、NULL/欠損、空文字、型違い、特殊文字を正確に逆引き',()=>{
 const values=['Japan','japan',null,undefined,'','1',1,true,'true','(not set)','a "quote" \\ b','a\nb','OR','=start'];
 const source=values.map((v,i)=>v===undefined?{id:i}:{id:i,country:v});
 const result=c.FRBDataAggregation.aggregate({rows:source,fields,dimensions:['country'],metrics:[{operator:'count',as:'count'}]});
 for(let i=0;i<result.rows.length;i++){const {next}=fixture({source,indexes:[i]});assert.ok(!/[\r\n]/.test(next));}
 assert.equal(fixture({source,indexes:[0]}).next,'国==="Japan"');
 assert.equal(fixture({source,indexes:[2]}).next,'国===null');
 assert.equal(fixture({source,indexes:[3]}).next,'国===""');
});
test('日付の同一時刻・異なる文字列も集計Coreと同じ単位で逆引き',()=>{
 const schema=[{field:'date',caption:'日時',type:'datetime'}],source=[{date:'2026-12-06T10:00:00'},{date:'2026-12-06 10:00:00'}];
 assert.match(fixture({source,schema,axes:['date']}).next,/===/);
});
test('既存検索の包含・大文字小文字無視・数値比較・括弧は変更しない',()=>{
 const source=[{country:'Japan',num:1},{country:'japan',num:2},{country:'Japan Sea',num:3},{country:'US',num:4},{country:null,num:5}];
 assert.equal(matches(source,fields,'国=Japan').length,3);assert.equal(matches(source,fields,'国==Japan').length,2);assert.equal(matches(source,fields,'国!=Japan').length,1);assert.equal(matches(source,fields,'(国=Japan OR 国=US) 数値>=3').length,2);
 assert.equal(matches(source,fields,'国==="Japan"').length,1);assert.throws(()=>search.parse('国===[]',fields));assert.throws(()=>search.parse('国===',fields),{code:'MISSING_VALUE'});
});
test('項目名の重複や特殊文字は安全な項目IDで指定',()=>{
 const schema=[{field:'a',caption:'同名',type:'text'},{field:'b',caption:'同名',type:'text'},{field:'x=y',caption:'x=y',type:'text'}],source=[{a:'X',b:'Y','x=y':'V'},{a:'X',b:'X','x=y':'W'}];
 assert.equal(fixture({source,schema,axes:['b']}).next,'b==Y');assert.equal(fixture({source,schema,axes:['x=y']}).next,'"x=y"==="V"');
});
test('厳密一致の補完は文字列と数値、空文字、NULLを区別する',()=>{
 const f=fields[0],source=[{country:1},{country:'1'},{country:''},{country:null},{}];
 const e=c.StudioSmartSearchEditor;
 assert.deepEqual(Array.from(e.strictValueChoices(f,source),x=>x.insertValue),['1','"1"','""','null']);assert.equal(e.valueContext('国===',fields,source).strict,true);
});
