/* History and capability exploration are views of existing command/catalog data. */
(function(g){'use strict';
function tree(catalog){
 const {qiita:q,work:w,context:c}=catalog, byId=Object.fromEntries(q.definitions.map(d=>[d.id,d]));
 const entry=(label,path,children=[])=>({label,path,children});
 function qnode(id,prefix='',seen=[]){const d=byId[id];if(!d)return null;const path=prefix+d.name;const children=d.columns?d.columns.map(col=>entry(col.name,path+'('+col.name+')')):seen.includes(id)?[]:(d.next||[]).map(n=>qnode(n,path+'.',[...seen,id])).filter(Boolean);return entry(d.name+(d.columns?'(列)':''),path+(d.columns?'(':children.length?'.':''),children);}
 function members(kind,prefix,seen=[],suffix=''){if(seen.includes(kind))return [];return Object.entries(w?.members?.[kind]||{}).map(([name,m])=>{
  const p=prefix+name, next=path=>members(m.result,path+'.',[...seen,kind],suffix);
  if(m.args==='repositories'){const names=[...(c.groups||[]),...(c.repositories||[])];return entry(name+'(リポジトリ)',p+'(',names.map(n=>entry(n,p+'('+n+')',next(p+'('+n+')'))));}
  if(m.args==='filters'){const children=Object.entries(m.parameters||{}).map(([key,def])=>entry(key+':',p+'('+key+':',(def.examples||[]).map(v=>entry(v,p+'('+key+':'+v+')',next(p+'('+key+':'+v+')')))));return entry(name+'(条件)',p+'(',[...children,entry('条件なし',p+'()',next(p+'()'))]);}
  if(m.args==='positional_choices')return entry(name+'('+m.parameters.map(p=>p.name).join(', ')+')',p+'(');
  if(m.args==='string_pair')return entry(name+"('変更前','変更後')",p+'(');
  if(m.args==='expression')return entry(name+'(式)',p+'(', (c.folders||[]).map(n=>entry(n,p+'('+n+'.',members('folder',p+'('+n+'.',[...seen,kind],')'+suffix))));
  const children=next(p);return entry(name,p+(children.length?'.':suffix),children);
 });}
 return [...(Array.isArray(catalog.namedSets)?[entry('超わがままセット(名前)','超わがままセット(',catalog.namedSets.map(name=>entry(name,g.FRBLogosWagamama?.format(name)??'超わがままセット('+name+')')))]:[]),...q.roots.map(id=>qnode(id)).filter(Boolean),...Object.entries(w?.roots||{}).map(([n,k])=>entry(n,n+'.',members(k,n+'.'))),...(c.folders||[]).map(n=>entry(n,n+'.',members('folder',n+'.')))];
}
function mount(input,catalog,getCompletion,{plus,down,help,historyStore,onNotice,onHistory,onChange}){
 const document=input.ownerDocument;
 let popup=null, enabled=false, disposed=false, data={history:[],favorites:[]}, queue=Promise.resolve();
 const msg=s=>{if(!disposed)onNotice(s);};
 async function request(kind,command,action='add'){
  if(!historyStore)throw Error('履歴ストアがありません');
  const value=action==='delete'?await historyStore.delete(command):kind?await historyStore.add(kind,command):await historyStore.read();
  data=value;return value;
 }
 function save(kind,command){queue=queue.catch(()=>{}).then(()=>request(kind,command)).catch(e=>{msg('履歴保存失敗: '+e.message);});return queue;}
 function close(){popup?.destroy();popup=null;}
 function enable(flag){enabled=flag&&!disposed;plus.disabled=down.disabled=!enabled||!historyStore;help.disabled=!enabled;if(!enabled)close();}
 plus.onclick=async()=>{if(!input.value.trim()){msg('登録するコマンドを入力してください');input.focus();return;}await save('favorites',input.value);if(!disposed&&enabled){if(data.favorites.includes(input.value.trim()))msg('コマンドを登録しました');input.focus();}};
 const historyItems=()=>[...data.favorites.map(v=>({label:v,value:v,detail:'登録済み',deletable:true})),...data.history.filter(v=>!data.favorites.includes(v)).map(v=>({label:v,value:v,detail:'履歴',deletable:true}))];
 down.onclick=async()=>{close();getCompletion()?.close();await queue;try{await request();if(!enabled)return;const items=historyItems();if(items.length)getCompletion()?.showHistory(items);else msg('保存済みコマンドはありません');}catch(e){msg(e.message);}};
 async function deleteHistory(command){const task=queue.catch(()=>{}).then(()=>request(null,command,'delete'));queue=task.catch(()=>{});await task;if(!disposed)onHistory(data.history);return historyItems();}
 help.onclick=()=>{if(popup?.isOpen){close();return;}close();getCompletion()?.close();const p=g.FRBKeyboarderExWeb.createPopup(help,{width:480,align:'end',mount:help.closest('dialog[open]')});popup=p;p.panel.classList.add('logos-capability-popup');p.panel.setAttribute('data-frb-editor-enter','true');const title=document.createElement('strong');title.textContent='Logos 能力ツリー';const hint=document.createElement('small');hint.textContent='展開して探索 · 項目名を選ぶと入力欄へ（実行しません）';const root=document.createElement('div');root.className='logos-tree-list';p.panel.append(title,hint,root);
  function append(parent,n,depth){const row=document.createElement('div');row.className='logos-tree-row';const label=document.createElement('button');label.type='button';label.textContent=n.label;label.title=n.path;label.onclick=()=>{input.value=n.path;close();input.focus();input.setSelectionRange(n.path.length,n.path.length);onChange();};if(n.children.length){const details=document.createElement('details'), summary=document.createElement('summary');summary.append(document.createTextNode(n.label+' '));label.textContent='挿入';label.className='logos-tree-insert';label.setAttribute('aria-label',n.label+' を挿入');summary.append(label);details.append(summary);for(const ch of n.children)append(details,ch,depth+1);parent.append(details);}else{row.append(label);parent.append(row);}}
  for(const n of tree(catalog))append(root,n,0);if(p.show())p.focus(root.querySelector('summary')||help);
 };
 return {enable,close,deleteHistory,destroy(){disposed=true;enable(false);plus.onclick=down.onclick=help.onclick=null;},load:async()=>{if(!historyStore||disposed)return;try{await request();if(!disposed)onHistory(data.history);}catch(e){msg(e.message);}}};
}
g.FRBLogosCommandTools={tree,mount};
})(window);
