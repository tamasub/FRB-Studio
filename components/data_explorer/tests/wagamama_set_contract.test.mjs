import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,readFile,writeFile,readdir,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {wagamamaDefinitions as store,resolveWagamamaSet as resolve,listWagamamaSets as list} from '../../../tools/option_settings/wagamama_definitions.mjs';
import {resolveTreasureSetSource,treasureSources} from '../../../tools/option_settings/treasure_box.mjs';
import {forgerLogosHistory} from '../../../tools/option_settings/forger_logos_history.mjs';
import '../../markdown_editor/document_layout.js';

const search={name:'明石のみ',query:'city=Akashi'};
const aggregate={name:'月別',dimensions:['month'],metrics:[{operator:'count',as:'__frb_count'}],formats:{},view:{definition_expanded:false,result_expanded:false}};
const graph={name:'推移',type:'line',x:'month',y:['__frb_count'],title:'アクセス推移',view:{expanded:true,definition_expanded:false}};
const set={name:'明石分析',search:search.name,aggregate:aggregate.name,graph:graph.name};
async function fixture(fn){
 const dir=await mkdtemp(path.join(tmpdir(),'frb-set-'));
 const args={userRoot:path.join(dir,'UserConfig'),systemRoot:path.join(dir,'config')};
 try{await mkdir(args.userRoot);await mkdir(args.systemRoot);await fn(args,dir);}finally{await rm(dir,{recursive:true,force:true});}
}
async function saveChildren(args,scope){for(const [kind,definition] of Object.entries({search,aggregate,graph}))await store(args,scope,{kind,definition});}
test('named set contains only references; same-name changes resolve live; unrelated source remains independent',()=>fixture(async(args,dir)=>{
 const scope=JSON.stringify({type:'qiita_articles',source:'https://qiita.com/api/v2/users/sample/items',table:null});
 await saveChildren(args,scope);await store(args,scope,{kind:'set',definition:{...set,rows:[1,2],searchCopy:search}});
 const root=path.join(dir,'UserData','WagamamaListSet','_sets'),files=await readdir(root);assert.equal(files.length,1);
 const stored=JSON.parse(await readFile(path.join(root,files[0]),'utf8'));assert.deepEqual(stored,{scope,definition:set});
 assert.deepEqual(await resolve(args,set.name),{scope,definition:set,search,aggregate,graph});
 assert.deepEqual(await list(args),[{name:set.name,scope}]);
 assert.deepEqual((await store(args,scope)).set,[set]);assert.deepEqual((await store(args,'other')).set,[]);
 const changed={...graph,type:'bar',view:{expanded:false,definition_expanded:true}};
 await store(args,scope,{kind:'graph',definition:changed});
 await store(args,scope,{kind:'aggregate',definition:{...aggregate,view:{definition_expanded:true,result_expanded:true}}});
 const latest=await resolve(args,set.name);assert.deepEqual(latest.graph,changed);assert.equal(latest.aggregate.view.definition_expanded,true);assert.deepEqual(latest.definition,set);
 assert.deepEqual(JSON.parse(await readFile(path.join(root,files[0]),'utf8')),stored);
}));
test('list/aggregate modes support optional search and graph; illegal dependency combinations never persist',()=>fixture(async(args,dir)=>{
 const scope='data-scope';await saveChildren(args,scope);
 const listOnly={name:'一覧',initial_mode:'list',search:search.name,aggregate:null,graph:null};
 const all={name:'全件',initial_mode:'list',search:null,aggregate:null,graph:null};
 const table={name:'集計のみ',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:null};
 const chart={name:'グラフ付き',initial_mode:'aggregate',search:search.name,aggregate:aggregate.name,graph:graph.name};
 for(const value of [listOnly,all,table,chart])await store(args,scope,{kind:'set',definition:value});
 assert.deepEqual(await resolve(args,listOnly.name),{scope,definition:listOnly,search,aggregate:null,graph:null});
 assert.deepEqual(await resolve(args,all.name),{scope,definition:all,search:null,aggregate:null,graph:null});
 assert.deepEqual(await resolve(args,table.name),{scope,definition:table,search:null,aggregate,graph:null});
 assert.deepEqual(await resolve(args,chart.name),{scope,definition:chart,search,aggregate,graph});
 for(const invalid of [{...all,graph:graph.name},{...all,aggregate:aggregate.name},{...all,initial_mode:'aggregate'},{...all,initial_mode:'bad'},{...listOnly,search:'missing'},{...listOnly,search:''}])await assert.rejects(store(args,scope,{kind:'set',definition:invalid}));
 assert.deepEqual((await resolve(args,all.name)).definition,all);
 const changed={...listOnly,name:chart.name};await store(args,scope,{kind:'set',definition:changed});assert.deepEqual((await resolve(args,chart.name)).definition,changed);
 const records=await readdir(path.join(dir,'UserData','WagamamaListSet','_sets'));assert.equal(records.length,4);
}));
test('missing child, invalid view and graph, global duplicate, deletion and revision contracts',()=>fixture(async(args)=>{
 await saveChildren(args,'A');await saveChildren(args,'B');
 await assert.rejects(store(args,'A',{kind:'set',definition:{...set,graph:'missing'}}),/見つかりません/);
 await store(args,'A',{kind:'set',definition:set});
 await assert.rejects(store(args,'B',{kind:'set',definition:set}),/同名/);
 await assert.rejects(store(args,'B',{kind:'set',action:'delete',name:set.name}),/同名/);
 await assert.rejects(store(args,'A',{kind:'graph',definition:{...graph,y:['month']}}),/不正/);
 await assert.rejects(store(args,'A',{kind:'graph',definition:{...graph,view:{expanded:'true'}}}),/不正/);
 await assert.rejects(store(args,'A',{kind:'aggregate',definition:{...aggregate,view:{result_expanded:0}}}),/不正/);
 assert.deepEqual((await resolve(args,set.name)).graph,graph);
 await store(args,'A',{kind:'graph',action:'delete',name:graph.name});
 await assert.rejects(resolve(args,set.name),/グラフ定義.*見つかりません/);
 assert.deepEqual((await store(args,'A')).set,[set]);
 await store(args,'A',{kind:'graph',definition:graph});
 assert.deepEqual((await resolve(args,set.name)).graph,graph);
 await store(args,'A',{kind:'set',action:'delete',name:set.name});
 assert.deepEqual(await list(args),[]);assert.deepEqual((await store(args,'A')).graph,[graph]);
}));
test('concurrent registration never claims the same set name for two scopes',()=>fixture(async(args)=>{
 await saveChildren(args,'A');await saveChildren(args,'B');
 const results=await Promise.allSettled(['A','B'].map(scope=>store(args,scope,{kind:'set',definition:set})));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await list(args)).length,1);assert.ok(['A','B'].includes((await resolve(args,set.name)).scope));
}));
test('scope resolves only against current authorized treasure entries; explicit tables take precedence',()=>fixture(async(args,dir)=>{
 const userData=path.join(dir,'UserData');await mkdir(userData);const db=path.join(dir,'ga.db');await writeFile(db,'fixture');
 const url='https://qiita.com/api/v2/users/sample/items',config=path.join(userData,'frb_treasure_box.json');
 const source={caption:'GA',data_type:'sqlite_table',url:db},specific={...source,caption:'GA詳細',table:'detail'};
 const write=async data_sources=>writeFile(config,JSON.stringify({data_sources}));
 await write([{caption:'記事',data_type:'qiita_articles',url},source,specific]);
 const sql=JSON.stringify({db_path:await realpath(db),table:'detail'});
 assert.equal((await resolveTreasureSetSource(args,sql)).name,'GA詳細');
 const qiita=JSON.stringify({type:'qiita_articles',source:url,table:null});
 assert.equal((await resolveTreasureSetSource(args,qiita)).id,'0');
 await write([specific,source,{caption:'記事',data_type:'qiita_articles',url}]);
 assert.equal((await resolveTreasureSetSource(args,qiita)).id,'2');
 await write([specific,{...specific,caption:'同じDB別定義'}]);await assert.rejects(resolveTreasureSetSource(args,sql),/複数/);
 await assert.rejects(resolveTreasureSetSource(args,qiita),/登録されていません/);
}));
test('same database registrations bind by registered name and remain stable across reorder; legacy assets can be rebound',()=>fixture(async(args,dir)=>{
 const userData=path.join(dir,'UserData');await mkdir(userData);const db=path.join(dir,'ga.db');await writeFile(db,'fixture');
 const config=path.join(userData,'frb_treasure_box.json');
 const a={caption:'GA詳細A',data_type:'sqlite_table',url:db,table:'detail',columns:[{field:'city',caption:'都市A'}]};
 const b={...a,caption:'GA詳細B',columns:[{field:'city',caption:'都市B'}]},generic={...a,caption:'GA全体',table:undefined};
 const write=async data_sources=>writeFile(config,JSON.stringify({data_sources}));
 await write([a,b,generic]);const [first,second,root]=await treasureSources(args);
 const scope=JSON.stringify({db_path:process.platform==='win32'?(await realpath(db)).toLowerCase():await realpath(db),table:'detail'});
 await saveChildren(args,scope);await store(args,scope,{kind:'set',definition:set});
 await assert.rejects(resolveTreasureSetSource(args,scope),/複数.*同じ名前で保存/);
 await store(args,scope,{kind:'set',definition:set,source_ref:second.registration_ref});
 const record=await resolve(args,set.name);
 assert.deepEqual(record.definition,set);assert.deepEqual(record.source_ref,second.registration_ref);
 assert.deepEqual((await store(args,scope)).set_sources,[{name:set.name,source_ref:second.registration_ref}]);
 const pick=async() => resolveTreasureSetSource(args,scope,(await resolve(args,set.name)).source_ref);
 assert.equal((await pick()).name,b.caption);
 await write([generic,{...b,columns:[{field:'city',caption:'都市B更新'}]},a]);
 assert.equal((await pick()).id,'1');assert.equal((await pick()).columns[0].caption,'都市B更新');
 // Older clients retain the binding when updating without registration metadata.
 await store(args,scope,{kind:'set',definition:set});assert.deepEqual((await resolve(args,set.name)).source_ref,second.registration_ref);
 // Invalid rebind requests do not overwrite the saved registration.
 await assert.rejects(store(args,scope,{kind:'set',definition:set,source_ref:{...first.registration_ref,table:'other'}}),/登録されていません/);
 await assert.rejects(store(args,scope,{kind:'set',definition:set,source_ref:{name:'broken'}}),/不正/);
 assert.deepEqual((await resolve(args,set.name)).source_ref,second.registration_ref);
 await write([a,generic]);await assert.rejects(pick(),/登録されていません/);
 // Explicitly selected generic root beats the legacy exact-table rule.
 await store(args,scope,{kind:'set',definition:set,source_ref:root.registration_ref});
 assert.equal((await pick()).name,generic.caption);assert.equal((await pick()).table,'detail');assert.equal((await pick()).registration_ref.table,null);
 await write([generic,generic,a]);await assert.rejects(pick(),/複数/);
}));
test('Forger history is personal, explicit and independent of assets',()=>fixture(async(args)=>{
 assert.deepEqual(await forgerLogosHistory(args),{history:[],favorites:[]});
 await forgerLogosHistory(args,{action:'add',kind:'favorites',command:'超わがままセット(明石分析)'});
 await forgerLogosHistory(args,{action:'add',kind:'history',command:'超わがままセット(明石分析)'});
 assert.deepEqual(await forgerLogosHistory(args),{history:['超わがままセット(明石分析)'],favorites:['超わがままセット(明石分析)']});
 assert.deepEqual(await list(args),[]);
 await forgerLogosHistory(args,{action:'delete',command:'超わがままセット(明石分析)'});assert.deepEqual(await forgerLogosHistory(args),{history:[],favorites:[]});
}));
const node=()=>({children:[],hidden:false,attrs:{},classList:{names:new Set(),toggle(name,on){if(on)this.names.add(name);else this.names.delete(name);},contains(name){return this.names.has(name);}},setAttribute(k,v){this.attrs[k]=v;},append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];}});
const boot=()=>{const window={},document={createElement:node},context=vm.createContext({window,document,console,globalThis:window});for(const relative of ['../../data_source/data_source.js','../wagamama_asset.js','../data_explorer.js','../../wagamama_graph/list_set_graph.js','../../logos_editor/completion.js','../../logos_editor/command_tools.js'])vm.runInContext(readFileSync(new URL(relative,import.meta.url),'utf8'),context);return window;};
test('Treasure adapter carries the original registered root reference to tables and selected table snapshot',async()=>{
 const ref={name:'GA全体',type:'sqlite_table',url:'ga.db',table:null},calls=[];
 const {TreasureAdapter}=boot().FRBDataSource;
 const adapter=new TreasureAdapter({request:async(endpoint,params)=>{calls.push([endpoint,JSON.parse(JSON.stringify(params))]);return endpoint.endsWith('/tables')?[]:{fields:[{field:'pv',type:'number'}],rows:[{pv:42}]};}});
 const source={id:'1',url:ref.url,name:ref.name,registration_ref:ref};
 await adapter.collections(source);await adapter.snapshot({...source,table:'detail',name:'GA全体 › detail'});
 assert.deepEqual(calls,[['treasure/tables',{id:'1',url:ref.url,source_ref:JSON.stringify(ref)}],['treasure/rows',{id:'1',url:ref.url,table:'detail',source_ref:JSON.stringify(ref)}]]);
});
test('legacy set selection allows re-save from the chosen registration; bound sets reject another registration',async()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.selectSet;
 const ref={name:'GA',type:'sqlite_table',url:'ga.db',table:'detail'},data={set:[set],search:[search],aggregate:[aggregate],graph:[graph],set_sources:[]};
 const applied=[];const grid={definitionScope:'scope',definitionRegistrationRef:ref,definitionRequest:async()=>data,loadDefinitionResponse(d){this.setDefinitions={items:d.set};},applyNamedSet(d){applied.push(d);}};
 assert.equal(await method.call(grid,set),true);assert.equal(applied.length,1);
 data.set_sources=[{name:set.name,source_ref:{...ref,name:'別データソース'}}];
 await assert.rejects(method.call(grid,set),/別データソース/);assert.equal(applied.length,1);
 data.set_sources=[{name:set.name,source_ref:ref}];assert.equal(await method.call(grid,set),true);assert.equal(applied.length,2);
});
test('Logos syntax, named completion and capability tree, no arbitrary executable command',()=>{
 const w=boot(),L=w.FRBLogosWagamama,catalog={qiita:{definitions:[],roots:[]},context:{},namedSets:['明石分析','計測(室内)']};
 assert.equal(L.parse('超わがままセット(明石分析)'),'明石分析');
 assert.equal(L.parse(L.format('計測(室内)')),'計測(室内)');
 assert.equal(L.parse('超わがままセット（明石分析）'),'明石分析');
 for(const bad of ['delete(x)','超わがままセット()','超わがままセット(A).更新','超わがままセット(A)\n超わがままセット(B)'])assert.throws(()=>L.parse(bad));
 const prefix='超わがままセット(';let result=w.FRBLogosCompletion.choices(prefix,prefix.length,catalog);
 assert.equal(result.items[0].value,'明石分析)');assert.equal(result.items[1].value,'"計測(室内)")');
 result=w.FRBLogosCompletion.choices(prefix+')',prefix.length,catalog);assert.equal(result.items[0].value,'明石分析');
 assert.equal(w.FRBLogosCommandTools.tree(catalog)[0].children[0].path,'超わがままセット(明石分析)');
});
test('stale child definition is not accepted as a matching reference; old aggregate defaults work',()=>{
 const {sameDefinition}=boot().FRBDataExplorer;
 assert.equal(sameDefinition('graph',graph,{...graph,title:'別タイトル'}),false);
 assert.equal(sameDefinition('aggregate',aggregate,{...aggregate,view:{definition_expanded:true,result_expanded:false}}),false);
 const {view,...legacy}=aggregate;
 assert.equal(sameDefinition('aggregate',legacy,{...legacy,view:{definition_expanded:true,result_expanded:true},show_total:false}),true);
 assert.equal(sameDefinition('search',search,{...search,query:'city=Kobe'}),false);
});
test('component outer layout independent of raw Logos; move with surrounding edits; reject bad dimensions',()=>{
 const L=globalThis.FRBDocumentLayout,body='```logos\n超わがままセット(明石分析)\n```';
 const store=new L.Store(L.empty(),body);const format={width:'75%',height:'360px',align:'center'};
 store.set('component',0,body.length,body,format);
 assert.deepEqual(L.validate(store.snapshot(),body).entries[0].format,format);
 store.change(0,0,'文章\n',null,body);
 assert.deepEqual(store.get('component',3,body.length+3,body),format);
 const changed='文章\n'+body;assert.throws(()=>L.validate({version:1,entries:[{...store.snapshot().entries[0],format:{height:'10%'}}]},changed));
});
test('applying a named set uses existing search, aggregation, graph in order; failed graph rolls back',()=>{
 const w=boot(),method=w.FRBDataExplorer.DataExplorer.prototype.applyNamedSet,events=[],defs=()=>({selectedName:'元'});
 const grid={
  searchDefinitions:{...defs(),apply(item){events.push(['search',item.name]);}},
  aggregation:{definitions:defs(),session:null,stack:[],capture(){return {session:null};},enter(){events.push(['enter']);this.session={};},applyDefinition(item){events.push(['aggregate',item.name]);},restore(previous){this.session=previous.session;events.push(['restore']);}},
  graphPanel:{definitions:defs(),captureState(){return {name:'元グラフ'};},applyDefinition(item){events.push(['graph',item.name]);},restoreState(state){events.push(['restoreGraph',state.name]);}},
  setDefinitions:defs(),paintSetName(name){events.push(['name',name]);},setMessage(){},
 };
 method.call(grid,{definition:set,search,aggregate,graph});
 assert.deepEqual(events,[['search',search.name],['enter'],['aggregate',aggregate.name],['graph',graph.name],['name',set.name]]);
 assert.equal(grid.setDefinitions.selectedName,set.name);assert.equal(grid.graphPanel.definitions.selectedName,graph.name);
 events.length=0;grid.aggregation.session=null;grid.graphPanel.applyDefinition=()=>{throw Error('グラフ定義が不適合');};
 assert.throws(()=>method.call(grid,{definition:set,search,aggregate,graph}),/不適合/);
 assert.deepEqual(events,[['search',search.name],['enter'],['aggregate',aggregate.name],['restore'],['restoreGraph','元グラフ'],['name',set.name]]);
 assert.equal(grid.setDefinitions.selectedName,set.name);
});

test('capture set determines the current mode automatically and only requires relevant named refs',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.captureSet;
 const grid={valid:true,lastQuery:'city=Akashi',input:{value:'city=Akashi'},setDefinitions:{selectedName:'既存'},searchDefinitions:{matchingName:()=>search.name},aggregation:{session:null,definitions:{matchingName:()=>aggregate.name}},graphPanel:{definition:null,definitions:{matchingName:()=>graph.name}}};
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'list',search:search.name,aggregate:null,graph:null,view:{list_controls_expanded:false,search_visible:true},sort:null});
 grid.input.value=grid.lastQuery='';grid.searchDefinitions.matchingName=()=>{throw Error('unexpected name validation');};
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'list',search:null,aggregate:null,graph:null,view:{list_controls_expanded:false,search_visible:true},sort:null});
 grid.aggregation.session={};
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:null,view:{list_controls_expanded:false,search_visible:true,aggregate_definition_expanded:false,result_expanded:true,graph_expanded:false,graph_definition_expanded:false,aggregate_visible:true,graph_visible:true},sort:null});
 grid.graphPanel.definition=graph;
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:graph.name,view:{list_controls_expanded:false,search_visible:true,aggregate_definition_expanded:false,result_expanded:true,graph_expanded:false,graph_definition_expanded:false,aggregate_visible:true,graph_visible:true},sort:null});
});
test('list mode restores raw scope; aggregate-only restores no graph and does not need a named filter',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.applyNamedSet,events=[],defs=()=>({selectedName:'元'}),parent={session:null};
 const grid={input:{value:'old'},completion:{close(){}},search(){events.push('all');return true;},searchDefinitions:{...defs(),apply(v){events.push(v.name);}},aggregation:{definitions:defs(),session:{parent},stack:[parent],capture(){return {session:this.session};},restore(s){this.session=s.session;events.push('restore');},paint(){},enter(){this.session={parent};events.push('enter');},applyDefinition(v){events.push(v.name);}},graphPanel:{definitions:defs(),captureState(){return {};},clearDefinition(){this.definitions.selectedName=null;events.push('clearGraph');},restoreState(){}},setDefinitions:defs(),paintSetName(){},setMessage(){},syncListControls(){},listControlsExpanded:true};
 method.call(grid,{definition:{name:'一覧',initial_mode:'list',search:null,aggregate:null,graph:null},search:null,aggregate:null,graph:null});
 assert.deepEqual(events,['restore','all','clearGraph']);assert.equal(grid.input.value,'');assert.equal(grid.aggregation.session,null);assert.equal(grid.aggregation.stack.length,0);assert.equal(grid.listControlsExpanded,false);assert.equal(grid.searchDefinitions.selectedName,null);
 events.length=0;method.call(grid,{definition:{name:'集計',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:null},search:null,aggregate,graph:null});
 assert.deepEqual(events,['all','enter',aggregate.name,'clearGraph']);assert.equal(grid.graphPanel.definitions.selectedName,null);
});
test('set view and sort snapshots persist and are re-asserted over child state on apply',()=>fixture(async(args)=>{
 await saveChildren(args,'A');
 const view={list_controls_expanded:false,aggregate_definition_expanded:false,result_expanded:false,graph_expanded:true,graph_definition_expanded:false,search_visible:false,aggregate_visible:true,graph_visible:false};
 const sort={field:'__frb_count',desc:true};
 const withState={name:'表示付き',initial_mode:'aggregate',search:search.name,aggregate:aggregate.name,graph:graph.name,view,sort};
 await store(args,'A',{kind:'set',definition:withState});
 assert.deepEqual((await resolve(args,withState.name)).definition,withState);
 await assert.rejects(store(args,'A',{kind:'set',definition:{...withState,view:{result_expanded:'no'}}}),/不正/);
 await assert.rejects(store(args,'A',{kind:'set',definition:{...withState,view:{search_visible:'no'}}}),/不正/);
 for(const bad of [{field:'x'}, {field:'x',desc:'yes'}, {desc:true}, {field:'',desc:false}, {field:'x',desc:false,extra:1}, 'x', 3])
  await assert.rejects(store(args,'A',{kind:'set',definition:{...withState,sort:bad}}),/ソート指定が不正/);
 // Explicit null sort persists (clears a previously saved sort on re-save).
 await store(args,'A',{kind:'set',definition:{...withState,sort:null}});
 assert.equal((await resolve(args,withState.name)).definition.sort,null);
 const method=boot().FRBDataExplorer.DataExplorer.prototype.applyNamedSet,defs=()=>({selectedName:'元'});
 // Children claim everything open; the set snapshot says closed result.
 const openAggregate={...aggregate,view:{definition_expanded:true,result_expanded:true}};
 const openGraph={...graph,view:{expanded:true,definition_expanded:true}};
 const grid={fields:[{field:'month',type:'text'},{field:'__frb_count',type:'number'}],hits:[{r:{month:'2026-11',__frb_count:10},i:0},{r:{month:'2026-12',__frb_count:30},i:1},{r:{month:'2026-10',__frb_count:20},i:2}],page:2,sort:null,
  sortHits(){const f=this.fields.find(f=>f.field===this.sort?.field);if(f)this.hits.sort((a,b)=>(a.r[f.field]-b.r[f.field])*(this.sort.desc?-1:1)||a.i-b.i);},
  drawRows(){this.drawn=this.hits.map(h=>h.r.__frb_count);},
  searchDefinitions:{...defs(),apply(){}},aggregation:{definitions:defs(),session:null,stack:[],capture(){return {session:null};},enter(){this.session={expanded:true};},applyDefinition(){this.session.expanded=true;},restore(){},paint(){}},graphPanel:{definitions:defs(),captureState(){return {};},applyDefinition(){this.expanded=true;this.editing=true;this.folded=false;},clearDefinition(){},restoreState(){},sync(){}},setDefinitions:defs(),paintSetName(){},setMessage(){},syncListControls(){},listControlsExpanded:true};
 method.call(grid,{definition:withState,search,aggregate:openAggregate,graph:openGraph});
 assert.equal(grid.aggregation.session.expanded,false);
 assert.equal(grid.graphPanel.folded,true);
 assert.equal(grid.graphPanel.expanded,true);
 assert.equal(grid.graphPanel.editing,false);
 assert.equal(grid.listControlsExpanded,false);
 assert.deepEqual(JSON.parse(JSON.stringify(grid.sectionVisible)),{search:false,aggregate:true,graph:false});
 assert.deepEqual(JSON.parse(JSON.stringify(grid.sort)),sort);
 assert.deepEqual(grid.drawn,[30,20,10]);
 assert.equal(grid.page,0);
 // Saved column gone: sort drops silently to the initial order.
 grid.hits=[{r:{month:'2026-11',__frb_count:10},i:0},{r:{month:'2026-12',__frb_count:30},i:1}];
 method.call(grid,{definition:{...withState,sort:{field:'gone',desc:false}},search,aggregate:openAggregate,graph:openGraph});
 assert.equal(grid.sort,null);
 assert.deepEqual(grid.drawn,[10,30]);
 // Explicit null clears; a legacy set without the sort key leaves order alone.
 grid.sort={field:'month',desc:false};
 method.call(grid,{definition:{...withState,sort:null},search,aggregate:openAggregate,graph:openGraph});
 assert.equal(grid.sort,null);
 grid.sort={field:'month',desc:true};
 const legacy={name:'旧セット',initial_mode:'aggregate',search:search.name,aggregate:aggregate.name,graph:graph.name};
 method.call(grid,{definition:legacy,search,aggregate:openAggregate,graph:openGraph});
 assert.deepEqual(grid.sort,{field:'month',desc:true});
 // Legacy sets without visibility keys reproduce with every section visible.
 assert.deepEqual(JSON.parse(JSON.stringify(grid.sectionVisible)),{search:true,aggregate:true,graph:true});
}));
test('compact controls are reversible and never hide aggregation controls',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.syncListControls;
 const grid={panel:node(),listControlToggle:node(),listControlsExpanded:false,mode:'view',aggregation:{session:null}};
 const hidden=()=>grid.panel.classList.contains('frb-wls-list-controls-hidden');
 method.call(grid);assert.equal(hidden(),true);assert.equal(grid.listControlToggle.hidden,false);assert.equal(grid.listControlToggle.attrs['aria-expanded'],'false');
 grid.listControlsExpanded=true;method.call(grid);assert.equal(hidden(),false);assert.equal(grid.listControlToggle.attrs['aria-expanded'],'true');
 grid.listControlsExpanded=false;grid.aggregation.session={};method.call(grid);assert.equal(hidden(),false);assert.equal(grid.listControlToggle.hidden,true);
 grid.aggregation.session=null;method.call(grid);assert.equal(hidden(),true);assert.equal(grid.listControlToggle.hidden,false);
 // Edit mode always shows the list controls (search + count/output row).
 grid.mode='edit';method.call(grid);assert.equal(hidden(),false);assert.equal(grid.listControlToggle.hidden,true);
});
test('graph area hidden on raw list and shown for aggregation; explicitly supplied host graph remains supported',()=>{
 const {FRBWagamamaListSetGraph:G}=boot();
 const count=node();count.parentElement=node();const grid={aggregation:{session:null},count,list:node(),pager:node(),gridFrame:node(),fields:[{field:'x',type:'text'},{field:'y',type:'number'}],hits:[{r:{x:'a',y:1}}],features:{definitionPersistence:true}};
 const g=Object.assign(Object.create(G.prototype),{grid,session:null,externalGraph:false,section:node(),toggle:node(),options:node(),plot:node(),body:node(),open:node(),settings:node(),definitions:{plus:node(),select:node()},expanded:false,folded:true});
 g.sync();assert.equal(g.section.hidden,true);assert.equal(g.toggle.hidden,true);assert.equal(g.folded,false);assert.equal(grid.gridFrame.classList.contains('frb-wls-result-folded'),false);
 grid.aggregation.session={};g.sync();assert.equal(g.section.hidden,false);assert.equal(g.toggle.hidden,true); // result fold is owned by the aggregate frame header
 grid.aggregation.session=null;g.sync();assert.equal(g.section.hidden,true);
 g.externalGraph=true;g.definition={type:'bar',x:'x',y:['y']};g.expanded=false;g.sync();assert.equal(g.section.hidden,false);assert.equal(g.toggle.hidden,false);
});
test('pager has no visible row for zero or one page and returns at 101 matches',()=>{
 const {DataExplorer:D}=boot().FRBDataExplorer;
 const grid={closeRowAction(){},updateCount(){},updateButtons(){},syncListControls(){},selected:new Set(),columns:new Set(),fields:[],descriptor:{type:'json'},page:0,pager:node(),resultGrid:{render(result){this.result=result;}}};
 for(const n of [0,1,100,101,200,2]){
  grid.hits=Array.from({length:n},(_,i)=>({r:{},i}));D.prototype.drawRows.call(grid);
  assert.equal(grid.pager.hidden,n<=100);assert.equal(grid.resultGrid.result.pageRows.length,Math.min(n,100));
  assert.equal(grid.pager.children[0].disabled,true);assert.equal(grid.pager.children[2].disabled,n<=100);
 }
});

test('capture set records eye-off sections; mode is not part of the set data',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.captureSet;
 const grid={valid:true,lastQuery:'',input:{value:''},mode:'view',sectionVisible:{search:false,aggregate:false,graph:true},setDefinitions:{selectedName:'既存'},searchDefinitions:{matchingName:()=>search.name},aggregation:{session:{expanded:true},definitions:{matchingName:()=>aggregate.name}},graphPanel:{definition:graph,folded:false,expanded:true,editing:false,definitions:{matchingName:()=>graph.name}}};
 const captured=JSON.parse(JSON.stringify(method.call(grid)));
 assert.equal(captured.view.search_visible,false);
 assert.equal(captured.view.aggregate_visible,false);
 assert.equal(captured.view.graph_visible,true);
 assert.equal(Object.hasOwn(captured,'mode'),false);
 assert.equal(Object.hasOwn(captured.view,'mode'),false);
});
test('mountArray reproduces snapshot ViewDef visible fields',()=>{
  assert.match(readFileSync(new URL('../data_explorer.js',import.meta.url),'utf8'),/snap\.visibleFields\.map\(v=>this\.fields\.find/);
});
test('edit capability follows mode, not host: save/select/output/columns/selection',()=>{
 const {DataExplorer:D}=boot().FRBDataExplorer;
 const defs=()=>({plus:node(),select:node()});
 const grid={mode:'view',definitionRequest:async()=>{},features:{columns:true,output:true},outputPolicy:{columns:true},cols:node(),selectAllButton:node(),clearSelectionButton:node(),selectionMode:'multiple',panel:{dataset:{}},searchDefinitions:defs(),aggregation:{definitions:defs(),sync(){}},graphPanel:{definitions:defs()},setDefinitions:defs(),setBar:node(),outputControl:{update(){this.groupHidden=grid.mode==='view';}},effectiveSelectionMode:D.prototype.effectiveSelectionMode};
 const sync=()=>D.prototype.syncEditCapabilities.call(grid);
 sync();
 for(const d of [grid.searchDefinitions,grid.aggregation.definitions,grid.graphPanel.definitions,grid.setDefinitions])assert.equal(d.plus.hidden&&d.select.hidden,true);
 assert.equal(grid.cols.hidden,true);assert.equal(grid.selectAllButton.hidden,true);
 assert.equal(grid.panel.dataset.selectionMode,'none');assert.equal(grid.setBar.hidden,false);
 grid.mode='edit';sync();
 for(const d of [grid.searchDefinitions,grid.aggregation.definitions,grid.graphPanel.definitions,grid.setDefinitions])assert.equal(d.plus.hidden||d.select.hidden||d.plus.disabled,false);
 assert.equal(grid.cols.hidden,false);assert.equal(grid.selectAllButton.hidden,false);
 assert.equal(grid.panel.dataset.selectionMode,'multiple');
 // No port supplied by the host: controls stay hidden even in edit mode.
 grid.definitionRequest=null;sync();
 assert.equal(grid.setDefinitions.plus.hidden,true);
});
test('Forger mount supplies the same ports as the treasure box',()=>{
 const asset=readFileSync(new URL('../wagamama_asset.js',import.meta.url),'utf8');
 assert.match(asset,/definitionRequest:request,outputRequest:request/);
 assert.match(asset,/selectionMode:'multiple'/);
 assert.doesNotMatch(asset,/definitionPersistence:false/);
 assert.match(asset,/profileAdapter:adapter/);
 assert.match(asset,/registrationRef:resolved\.source_ref/);
 const explorer=readFileSync(new URL('../data_explorer.js',import.meta.url),'utf8');
 assert.match(explorer,/registrationRef\|\|source\?\.registration_ref/);
 assert.match(explorer,/setOutputPolicy\(\{template:hasTemplate,value:false,columns:!hasTemplate\}\)/);
});

test('back navigation separates place (breadcrumb link) from history (round arrow)',()=>{
  const explorer=readFileSync(new URL('../data_explorer.js',import.meta.url),'utf8');
  const aggregation=readFileSync(new URL('../../data_aggregation/aggregation_explorer.js',import.meta.url),'utf8');
  assert.doesNotMatch(explorer,/‹ 宝箱へ/);
  assert.match(explorer,/paintCrumb\(\[\{label:'宝箱',onclick:/);
  // Only the treasure-box segment is a link; the parent source is text.
  assert.doesNotMatch(explorer,/label:rootSource\.name,onclick/);
  assert.match(explorer,/frb-wls-history-back/);
  assert.match(aggregation,/setHistoryBack/);
  assert.doesNotMatch(aggregation,/button\('戻る'/);
});
test('round button is resident: back arrow with history, reload without',()=>{
  const explorer=readFileSync(new URL('../data_explorer.js',import.meta.url),'utf8');
  const asset=readFileSync(new URL('../wagamama_asset.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../data_explorer.css',import.meta.url),'utf8');
  // Never hidden just for lacking history; the icon switches instead.
  assert.doesNotMatch(explorer,/historyBack\.hidden=!handler/);
  assert.match(explorer,/dataset\.action=back\?'back':'reload'/);
  assert.match(explorer,/最新の定義とデータで更新/);
  // Document host supplies reload through the port and drops its own
  // refresh button; the treasure box reloads its current source itself.
  assert.match(asset,/onReload:load/);
  assert.doesNotMatch(asset,/frb-logos-set-refresh/);
  assert.doesNotMatch(css,/frb-logos-set-refresh/);
  assert.match(explorer,/reloadTreasure\(\)/);
  assert.match(explorer,/selectSet\(\{name\}\)/);
  // Breadcrumb link is calm: plain colour, underline only on hover.
  assert.doesNotMatch(css,/frb-data-crumb-link\{[^}]*#7956bb/);
  assert.match(css,/frb-data-crumb-link:hover\{text-decoration:underline\}/);
});
