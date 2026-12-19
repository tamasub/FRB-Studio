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
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'list',search:search.name,aggregate:null,graph:null});
 grid.input.value=grid.lastQuery='';grid.searchDefinitions.matchingName=()=>{throw Error('unexpected name validation');};
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'list',search:null,aggregate:null,graph:null});
 grid.aggregation.session={};
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:null});
 grid.graphPanel.definition=graph;
 assert.deepEqual(JSON.parse(JSON.stringify(method.call(grid))),{name:'既存',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:graph.name});
});
test('list mode restores raw scope; aggregate-only restores no graph and does not need a named filter',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.applyNamedSet,events=[],defs=()=>({selectedName:'元'}),parent={session:null};
 const grid={input:{value:'old'},completion:{close(){}},search(){events.push('all');return true;},searchDefinitions:{...defs(),apply(v){events.push(v.name);}},aggregation:{definitions:defs(),session:{parent},stack:[parent],capture(){return {session:this.session};},restore(s){this.session=s.session;events.push('restore');},paint(){},enter(){this.session={parent};events.push('enter');},applyDefinition(v){events.push(v.name);}},graphPanel:{definitions:defs(),captureState(){return {};},clearDefinition(){this.definitions.selectedName=null;events.push('clearGraph');},restoreState(){}},setDefinitions:defs(),paintSetName(){},setMessage(){},syncListControls(){},listControlsExpanded:true};
 method.call(grid,{definition:{name:'一覧',initial_mode:'list',search:null,aggregate:null,graph:null},search:null,aggregate:null,graph:null});
 assert.deepEqual(events,['restore','all','clearGraph']);assert.equal(grid.input.value,'');assert.equal(grid.aggregation.session,null);assert.equal(grid.aggregation.stack.length,0);assert.equal(grid.listControlsExpanded,false);assert.equal(grid.searchDefinitions.selectedName,null);
 events.length=0;method.call(grid,{definition:{name:'集計',initial_mode:'aggregate',search:null,aggregate:aggregate.name,graph:null},search:null,aggregate,graph:null});
 assert.deepEqual(events,['all','enter',aggregate.name,'clearGraph']);assert.equal(grid.graphPanel.definitions.selectedName,null);
});
test('compact controls are reversible and never hide aggregation controls',()=>{
 const method=boot().FRBDataExplorer.DataExplorer.prototype.syncListControls;
 const grid={panel:node(),listControlToggle:node(),listControlsExpanded:false,aggregation:{session:null}};
 const hidden=()=>grid.panel.classList.contains('frb-wls-list-controls-hidden');
 method.call(grid);assert.equal(hidden(),true);assert.equal(grid.listControlToggle.hidden,false);assert.equal(grid.listControlToggle.attrs['aria-expanded'],'false');
 grid.listControlsExpanded=true;method.call(grid);assert.equal(hidden(),false);assert.equal(grid.listControlToggle.attrs['aria-expanded'],'true');
 grid.listControlsExpanded=false;grid.aggregation.session={};method.call(grid);assert.equal(hidden(),false);assert.equal(grid.listControlToggle.hidden,true);
 grid.aggregation.session=null;method.call(grid);assert.equal(hidden(),true);assert.equal(grid.listControlToggle.hidden,false);
});
test('graph area hidden on raw list and shown for aggregation; explicitly supplied host graph remains supported',()=>{
 const {FRBWagamamaListSetGraph:G}=boot();
 const count=node();count.parentElement=node();const grid={aggregation:{session:null},count,list:node(),pager:node(),gridFrame:node(),fields:[{field:'x',type:'text'},{field:'y',type:'number'}],hits:[{r:{x:'a',y:1}}],features:{definitionPersistence:true}};
 const g=Object.assign(Object.create(G.prototype),{grid,session:null,externalGraph:false,section:node(),toggle:node(),options:node(),plot:node(),body:node(),open:node(),settings:node(),definitions:{plus:node(),select:node()},expanded:false,folded:true});
 g.sync();assert.equal(g.section.hidden,true);assert.equal(g.toggle.hidden,true);assert.equal(g.folded,false);assert.equal(grid.gridFrame.classList.contains('frb-wls-result-folded'),false);
 grid.aggregation.session={};g.sync();assert.equal(g.section.hidden,false);assert.equal(g.toggle.hidden,false);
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
