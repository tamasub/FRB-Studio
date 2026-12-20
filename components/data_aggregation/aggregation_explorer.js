(function(g){'use strict';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(label,fn,cls)=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b;};
// Reuse the shared search language. The Core's membership is the reference
// for the hand-off, never an irreversible restriction on the next view.
function buildDrillQuery({rows,fields,query,axes,result,indexes}){
 const search=g.StudioSmartSearch,quote=g.StudioSmartSearchEditor.quoteAtom;
 const expected=result.drill(indexes),selected=[...new Set(indexes)];
 const byId=new Map(fields.map(f=>[f.field,f]));
 const term=(id,value)=>{
  const f=byId.get(id);if(!f)throw Error('集計軸が未定義です: '+id);
  const names=[...new Set([f.caption||id,id])];
  // Standard exact search remains the readable default. It may be broader
  // than a typed group (case, null/empty, numeric strings, dates, etc.).
  for(const name of names){
   if(value==null||value===''||/[\r\n]/u.test(String(value)+name))continue;
   const text=quote(name)+'=='+quote(value);
   try{const ast=search.parse(text,fields);if(ast.field===id&&rows.every(r=>search.evaluate(r,ast)===((Object.hasOwn(r,id)?r[id]??null:null)===value)))return text;}catch{}
  }
  for(const name of names){
   const text=(/^[^\s()"'!=<>\\]+$/u.test(name)?name:JSON.stringify(name))+'==='+JSON.stringify(value);
   try{const ast=search.parse(text,fields);if(ast.field===id&&ast.kind==='scalar_exact')return text;}catch{}
  }
  throw Error('集計軸の検索条件を生成できません: '+id);
 };
 const groups=axes.length?selected.map(i=>axes.map(id=>term(id,result.rows[i][id])).join(' ')):[];
 const parent=String(query??'').trim();
 const group=groups.length>1?'('+groups.map(q=>'('+q+')').join(' OR ')+')':groups[0]||'';
 const prefix=parent&&group&&search.tokenize(parent).some(t=>t.type==='OR')?'('+parent+')':parent;
 const next=[prefix,group].filter(Boolean).join(' ');
 // Validate membership with the *same* evaluator used by the actual list.
 // No hidden filter; editing or clearing the text can reach the whole root.
 const ast=search.parse(next,fields),actual=rows.filter(r=>search.evaluate(r,ast));
 if(actual.length!==expected.length||actual.some((r,i)=>r!==expected[i]))throw Error('深掘り条件と集計元データが一致しません');
 return next;
}
class AggregationExplorer{
 static buildDrillQuery(args){return buildDrillQuery(args);}
 constructor(grid){
  this.grid=grid;this.stack=[];
  this.entry=button('Σ',()=>this.enter(),'frb-wls-icon frb-agg-entry');this.entry.title='超わがまま集計';this.entry.setAttribute('aria-label',this.entry.title);this.entry.hidden=true;grid.searchToolbar.prepend(this.entry);
  this.definitions=new g.FRBDataExplorer.NamedDefinitions(grid,'aggregate','集計定義',()=>this.captureDefinition(),item=>this.applyDefinition(item));
  this.navigation=el('div','frb-agg-bar');this.navigation.hidden=true;grid.panel.insertBefore(this.navigation,grid.searchSection);this.searchLabel=el('span','frb-agg-search-label','集計母体の抽出条件');
  this.area=el('section','frb-agg-area');this.area.hidden=true;grid.searchSection.after(this.area);
 }
 reset(){this.grid.panel.classList.remove('frb-agg-frame-active','frb-agg-result-folded');this.definitions.reset();this.stack=[];this.session=null;this.dragId=null;this.summary=null;this.navigation.hidden=true;this.navigation.replaceChildren();this.grid.setHistoryBack?.(null);this.active=false;this.entry.hidden=true;this.area.hidden=true;this.area.replaceChildren();this.grid.drill=this.grid.baseDrill||null;}
 ready(){this.active=true;this.sync();}
 sync(){const v=this.grid;this.entry.hidden=!this.active||v.mode==='view';this.entry.disabled=!v.valid||!!this.session;if(this.summary&&this.session){const s=this.session;this.summary.textContent=v.valid?`集計母体：${s.filteredCount.toLocaleString()} / ${s.rows.length.toLocaleString()} 件`:'集計母体：検索条件未確定';}}
 capture(){const v=this.grid;return {rows:v.rows,fields:v.fields,visibleFields:v.visibleFields,baseVisibleFields:v.baseVisibleFields,drillEvidence:v.drillEvidence,source:v.source,rowActions:v.rowActions,sort:v.sort,query:v.input.value,selected:new Set(v.selected),columns:new Set(v.columns),page:v.page,scroll:[v.list.scrollLeft,v.list.scrollTop],crumb:v.crumb.textContent,crumbParts:v.crumbParts,session:this.session,drill:v.drill,outputPolicy:{...v.outputPolicy}};}
 restore(s){const v=this.grid;clearTimeout(v.timer);v.completion.close();v.closeRowAction();Object.assign(v,{rows:s.rows,fields:s.fields,visibleFields:s.visibleFields,baseVisibleFields:s.baseVisibleFields,drillEvidence:s.drillEvidence,source:s.source,rowActions:s.rowActions,sort:s.sort,selected:new Set(s.selected),columns:new Set(s.columns),drill:s.drill});this.session=s.session;if(s.crumbParts)v.paintCrumb(s.crumbParts);else v.crumb.textContent=s.crumb;v.input.value=s.query;v.setOutputPolicy(s.outputPolicy);v.drawColumns();v.search();v.selected=new Set(s.selected);v.page=Math.min(s.page,Math.max(0,Math.ceil(v.hits.length/100)-1));v.drawRows();[v.list.scrollLeft,v.list.scrollTop]=s.scroll;this.paint();}
 output(){this.grid.setOutputPolicy({template:false,value:false,columns:false});}
 back(){const s=this.stack.pop();if(s)this.restore(s);}
 commit(){const v=this.grid;if(v.input.value!==v.lastQuery||!v.valid)v.search();return v.valid;}
 enter(){const v=this.grid;if(!this.active||this.session||!this.commit())return;const parent=this.capture();const rows=v.rows;const fields=v.fields;
  const scalar=f=>rows.every(r=>r[f.field]==null||['string','boolean'].includes(typeof r[f.field])||typeof r[f.field]==='number'&&Number.isFinite(r[f.field]));
  const candidates=fields.filter(scalar);const numeric=candidates.filter(f=>f.type==='number'&&rows.every(r=>r[f.field]==null||typeof r[f.field]==='number'&&Number.isFinite(r[f.field])));
  const session={parent,rows,fields,candidates,numeric,axes:[],metricKeys:[null,...numeric.map(f=>f.field)],expanded:true,result:null,showTotal:false};
  this.stack.push(parent);this.session=session;this.definitions.selectedName=null;
  v.sort=null;if(!v.search()){this.stack.pop();this.restore(parent);return;}this.paint();
 }
 // The shared search engine has already filtered the raw scope. Never
 // apply the query to aggregate rows or use aggregate values as new input.
 rebuild(filteredRows){const v=this.grid,s=this.session;
  const def=g.FRBAggregationView.definition(s.fields,s.axes,s.metricKeys);
  const result=g.FRBDataAggregation.aggregate({rows:filteredRows,fields:s.fields,dimensions:s.axes,metrics:def.metrics});
  const changed=s.appliedQuery!==v.input.value||s.appliedAxes!==s.axes||s.appliedMetrics!==s.metricKeys;
  s.total=s.showTotal&&s.axes.length?g.FRBDataAggregation.aggregate({rows:filteredRows,fields:s.fields,dimensions:[],metrics:def.metrics}).rows[0]:null;
  s.result=result;s.definition=def;s.filteredCount=filteredRows.length;s.appliedQuery=v.input.value;s.appliedAxes=s.axes;s.appliedMetrics=s.metricKeys;
  if(s.presentation)for(const f of def.columns)Object.assign(f,s.presentation.get(f.field)||{});v.rows=result.rows;v.fields=def.columns;v.visibleFields=def.columns;v.rowActions=[];
  v.hits=result.rows.map((r,i)=>({r,i}));
  if(changed){v.selected.clear();v.list.scrollTop=0;v.list.scrollLeft=0;}
  if(v.sort&&!def.columns.some(f=>f.field===v.sort.field))v.sort=null;
  v.columns=new Set(def.columns.map(f=>f.field));v.drill=i=>this.drill([i]);v.crumb.textContent=s.parent.crumb+' › 集計';this.output(true);
 }
 totalPresentation(fields){const s=this.session,v=this.grid;if(!v.valid||!s?.total)return null;const byId=new Map(fields.map(f=>[f.field,f]));return {label:'集計母体全体の合計',title:'集計母体全体（全ページ）の合計',cell:c=>{const f=byId.get(c.id),numeric=s.definition.metrics.some(m=>m.as===f.field);return {numeric,text:numeric?v.displayValue(s.total[f.field],f):f.field===s.axes[0]?'合計':''};}};}
 captureDefinition(){const s=this.session,v=this.grid;if(!s||!this.commit())return null;const formats=Object.create(null);if(v.profile)for(const f of v.fields)formats[f.field]=f.format_ref??g.FRBValueFormatter.resolve(v.profile.formats,{type:f.format_type||f.type}).id;return {name:s.name||'',dimensions:[...s.axes],metrics:s.definition.metrics.map(m=>({...m})),formats,...(s.showTotal?{show_total:true}:{}),view:{definition_expanded:s.expanded,result_expanded:!v.graphPanel?.folded}};}
 applyDefinition(item){const s=this.session,v=this.grid;if(!s||!this.commit())throw Error('集計定義を適用できません。');const axes=item.dimensions,keys=item.metrics?.map(m=>m.operator==='count'?null:m.field);if(!Array.isArray(axes)||!Array.isArray(keys)||!keys.length||new Set(axes).size!==axes.length||new Set(keys).size!==keys.length||axes.some(k=>!s.candidates.some(f=>f.field===k))||keys.some(k=>k!==null&&!s.numeric.some(f=>f.field===k))||item.metrics.some(m=>!['count','sum'].includes(m.operator)))throw Error('このデータでは集計定義を再利用できません。');const def=g.FRBAggregationView.definition(s.fields,axes,keys),presentation=new Map();if(def.metrics.some((m,i)=>m.as!==item.metrics[i].as))throw Error('集計結果の項目IDが一致しません。');for(const [id,format] of Object.entries(item.formats||{})){const resolved=g.FRBValueFormatter.lookup(v.profile?.formats,format);if(!def.columns.some(f=>f.field===id)||!resolved)throw Error('集計定義の表示形式または項目が一致しません: '+id);presentation.set(id,{format_ref:resolved.id});}const old={axes:s.axes,metricKeys:s.metricKeys,presentation:s.presentation,name:s.name,showTotal:s.showTotal,expanded:s.expanded};Object.assign(s,{axes:[...axes],metricKeys:keys,presentation,name:item.name,showTotal:item.show_total===true,expanded:item.view?.definition_expanded!==false});if(!v.search()){Object.assign(s,old);v.search();throw Error('集計定義を適用できません。');}if(v.graphPanel){v.graphPanel.folded=item.view?.result_expanded===false;v.graphPanel.sync();}this.paint();}
 change(key,next){const s=this.session,v=this.grid;if(!this.commit()){this.paint();return;}const old=s[key];s[key]=next;if(!v.search())s[key]=old;this.paint();}
 drill(indexes){const s=this.session,v=this.grid;if(!s||!indexes.length)return;
  // A click on a stale rendered row cannot address a freshly rebuilt result.
  if(v.input.value!==s.appliedQuery||!v.valid){this.commit();return;}
  if(!this.commit())return;try{const query=buildDrillQuery({rows:s.rows,fields:s.fields.map(f=>v.displayField(f)),query:v.input.value,axes:s.axes,result:s.result,indexes});const saved=this.capture();this.stack.push(saved);this.session=null;v.completion.close();v.closeRowAction();v.rows=s.rows;v.fields=s.parent.fields;v.visibleFields=s.parent.visibleFields;v.baseVisibleFields=s.parent.baseVisibleFields;v.drillEvidence=[...new Set([...(s.parent.drillEvidence||[]),...s.axes,...s.metricKeys.filter(k=>k!==null)])];v.source=s.parent.source;v.rowActions=s.parent.rowActions;v.sort=s.parent.sort;v.selected.clear();v.columns=new Set(s.parent.columns);v.input.value=query;v.drill=s.parent.drill;v.paintCrumb([...(saved.crumbParts||[{label:saved.crumb}]),{label:'素データ'}]);v.setOutputPolicy(s.parent.outputPolicy);v.drawColumns();v.search();v.list.scrollTop=0;v.list.scrollLeft=0;this.paint();}catch(e){v.showError(e);}}
 paint(){this.definitions.close();const v=this.grid,s=this.session;this.summary=null;this.area.replaceChildren();this.area.hidden=!s;
  this.navigation.replaceChildren();this.navigation.hidden=!this.stack.length;
  v.setHistoryBack?.(this.stack.length?()=>this.back():null,s?'前の一覧へ戻る':'集計結果へ戻る');if(this.stack.length){if(s){this.summary=el('span','frb-agg-summary');this.navigation.append(this.searchLabel,this.summary);}else this.navigation.append(el('span','frb-agg-summary','集計元の素データ・検索条件を変更して再集計できます'));}
  v.panel.classList.toggle('frb-agg-frame-active',!!s);
  if(s){const definitionBar=el('div','frb-wls-aggregate-def frb-agg-frame-head');const folded=!!v.graphPanel?.folded;const resultToggle=button((folded?'▸ ':'▾ ')+'集計：'+v.hits.length.toLocaleString()+'件',()=>{if(v.graphPanel){v.graphPanel.folded=!v.graphPanel.folded;if(v.graphPanel.folded)s.expanded=false;v.graphPanel.sync();}this.paint();},'frb-agg-result-toggle');resultToggle.setAttribute('aria-expanded',String(!folded));if(s.name)resultToggle.title='集計定義：'+s.name;const toggle=button('',()=>{s.expanded=!s.expanded;this.paint();},'frb-def-toggle'+(s.expanded?' frb-def-toggle-on':''));toggle.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>';toggle.title='集計定義';toggle.setAttribute('aria-pressed',String(s.expanded));toggle.setAttribute('aria-label','集計定義');const totalLabel=el('label','frb-agg-total-toggle');const totalCheck=el('input');totalCheck.type='checkbox';totalCheck.checked=s.showTotal;totalCheck.onchange=()=>this.change('showTotal',totalCheck.checked);totalLabel.append(totalCheck,el('span','','合計行'));totalLabel.title='集計母体全体（全ページ）の合計を表示。選択行・コピー対象には含めません。';toggle.hidden=folded;totalLabel.hidden=folded;definitionBar.append(resultToggle,v.eyeButton('aggregate','集計'),toggle,totalLabel,this.definitions.plus,this.definitions.select);this.definitions.load(v.definitionItems||[]);this.area.append(definitionBar);}
  if(s&&s.expanded){const layout=el('div','frb-agg-layout');const left=el('div','frb-agg-group'),right=el('div','frb-agg-group'),metrics=el('div','frb-agg-group');left.append(el('strong','','集計軸候補'));right.append(el('strong','','集計軸・順序'));metrics.append(el('strong','','集計対象'));
   const l=el('div','frb-agg-items'),r=el('div','frb-agg-items'),m=el('div','frb-agg-items');
   for(const f of s.candidates.filter(f=>!s.axes.includes(f.field)))l.append(button(v.fieldCaption(f)+' ＋',()=>this.change('axes',[...s.axes,f.field]),'frb-agg-candidate'));
   if(!l.children.length)l.append(el('small','','候補なし'));
   s.axes.forEach((id,i)=>{const f=s.fields.find(f=>f.field===id),item=el('div','frb-agg-axis');item.dataset.field=id;item.draggable=true;const handle=el('span','frb-agg-handle','⠿');handle.title='ドラッグして並べ替え';item.append(handle,el('span','frb-agg-axis-label',`${i+1}. ${v.fieldCaption(f)}`));const remove=button('×',()=>this.change('axes',s.axes.filter(k=>k!==id)));remove.setAttribute('aria-label',v.fieldCaption(f)+' を削除');item.append(remove);
    item.ondragstart=e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);this.dragId=id;item.classList.add('dragging');};item.ondragend=()=>{this.dragId=null;item.classList.remove('dragging');for(const n of r.children)n.classList.remove('drop-before','drop-after');};item.ondragover=e=>{if(!this.dragId||this.dragId===id)return;e.preventDefault();e.dataTransfer.dropEffect='move';const after=e.clientY>item.getBoundingClientRect().top+item.offsetHeight/2;item.classList.toggle('drop-before',!after);item.classList.toggle('drop-after',after);};item.ondragleave=()=>item.classList.remove('drop-before','drop-after');item.ondrop=e=>{e.preventDefault();const from=this.dragId;if(!from||from===id||!s.axes.includes(from))return;const next=s.axes.filter(k=>k!==from);next.splice(next.indexOf(id)+(e.clientY>item.getBoundingClientRect().top+item.offsetHeight/2?1:0),0,from);this.dragId=null;this.change('axes',next);};r.append(item);});
   if(!s.axes.length)r.append(el('small','','未選択：全体の合計'));
   for(const [key,label] of [[null,'件数（レコード）'],...s.numeric.map(f=>[f.field,v.fieldCaption(f)+'（SUM）'])]){const lab=el('label');const c=el('input');c.type='checkbox';c.checked=s.metricKeys.includes(key);c.disabled=c.checked&&s.metricKeys.length===1;c.onchange=()=>{const keys=c.checked?[...s.metricKeys,key]:s.metricKeys.filter(k=>k!==key);this.change('metricKeys',keys);};lab.append(c,el('span','',label));m.append(lab);}
   left.append(l);right.append(r);metrics.append(m);layout.append(left,right,metrics);this.area.append(layout);
  }v.syncSectionVisibility?.();this.sync();
 }
}
g.FRBAggregationExplorer=AggregationExplorer;
})(window);
