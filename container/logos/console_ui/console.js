'use strict';
const $ = id => document.getElementById(id);
const button = $('run'), history = $('history');
let config, editor;
function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
}
function addBlockClose(entry, label){const close=FRBKeyboarderExWeb.historyDeleteButton(document,label,()=>{entry.querySelectorAll('.logos-list').forEach(el=>el._logosGrid?.close(false));entry.remove();});close.classList.add('logos-block-close');const line=entry.querySelector('.command-line');line.insertBefore(close,line.querySelector('.logos-block-run'));}
function renderResult(entry, result) {
    const surface = node('div', undefined, 'frb-data-explorer logos-list');
    entry.append(surface);
    const fields = result.columns.map((caption, i) => ({field: result.graph?caption:`col_${i}`, caption, type:result.graph&&result.rows.some(row=>typeof row[i]==='number')?'number':'text'}));
    const rows = result.rows.map(row => Object.fromEntries(fields.map((f,i) => [f.field, Array.isArray(row[i]) ? row[i].join(', ') : row[i]])));
    const grid = new FRBWagamamaListSet.ListSet({}, {surface, selectionMode:'multiple', copyMode:true, outputLabel:'選択結果をコピー',features:{columns:false,definitionPersistence:false},outputRequest:async(_endpoint,_params,options)=>{const res=await fetch('api/outputs',options);const data=await res.json();if(!res.ok)throw Error(data.error||'Output CV 実行失敗');return data;}});
    surface._logosGrid=grid;
    grid.mountArray({fields, rows, profile:{defaults:config.defaults, formats:config.formats, fields:[], viewDef:{fields:[]}}}, null,
        {defaultColumns:fields.map(f=>f.field), row_actions:config.row_actions});
    if(result.graph) grid.graphPanel.show(result.graph);
    entry.append(node('div', result.completion || '✓ 実行完了（読み取りのみ）', result.outcome === 'error' ? 'error' : result.outcome === 'cancelled' ? 'meta' : 'done'));
    const details = node('details'); details.append(node('summary', '実行ログ'));
    details.append(node('pre', result.trace.map(e => [e.step, e.path && !e.executor && `操作対象を設定: ${e.path}`, e.targets != null && `操作対象: ${e.targets}件`, e.executor && `個別プログラム: ${e.executor} / 呼び出し: ${e.calls}回`].filter(Boolean).join('\n')).join('\n\n')));
    entry.append(details);
}
// Both inspection views consume the actual compiler output, never a reconstructed plan.
function previewButton(label, action) {
    const btn=node('button',label,'logos-preview-button'); btn.type='button';
    btn.addEventListener('click',action); return btn;
}
function refText(ref) { return `${ref.def_type} / ${ref.id}`; }
function renderCV(data) {
    const view=node('div',undefined,'logos-cv-tree');
    const inputBox=node('div',undefined,'logos-cv-input');
    inputBox.append(node('strong','Input'),node('div',`Context: ${data.input.context.id}`));
    if(data.input.action) inputBox.append(node('div',`Action: ${refText(data.input.action)}`));
    for(const [name,value] of Object.entries(data.input)) {
        if(name==='context'||name==='action') continue;
        if(value && value.input && Array.isArray(value.cv)) {
            const nested=node('details'); nested.open=true;
            nested.append(node('summary',`引数: ${name}`),renderCV(value)); inputBox.append(nested);
        } else inputBox.append(node('pre',`${name}: ${JSON.stringify(value,null,2)}`));
    }
    view.append(inputBox);
    data.cv.forEach((pair,i)=>{
        const cv=node('div',undefined,'logos-cv-pair');
        cv.append(node('strong',`CV ${String(i+1).padStart(3,'0')}`),node('div',`Condition: ${refText(pair.condition)}`),node('div',`Value: ${refText(pair.value)}`));
        view.append(node('div','↓','logos-cv-arrow'),cv);
    });
    view.append(node('div','↓ Output（未実行）','meta')); return view;
}
async function showPreview(target,command,mode) {
    if(button.disabled || !command.trim()) return;
    editor.closePopups(); setBusy(true);
    target.replaceChildren();
    const panel=node('section',undefined,'logos-preview-panel');
    const heading=node('div',undefined,'logos-preview-heading');
    const close=node('button','×','logos-block-close'); close.type='button'; close.setAttribute('aria-label','プレビューを閉じる'); close.addEventListener('click',()=>target.replaceChildren());
    heading.append(node('strong',mode==='json'?'実行JSON':'CV構造'),close);
    panel.append(heading,node('div',command,'logos-preview-command'),node('div','コンパイルのみ・未実行','meta'));
    const content=node('div','取得中...','logos-preview-content'); panel.append(content); target.append(panel);
    try {
        const response=await fetch('api/compile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command})});
        const result=await response.json();
        if(!response.ok || result.error) throw Error(result.error||'コンパイル失敗');
        content.replaceChildren();
        if(result.format==='LegacyFlow') {
            content.append(node('div','旧実行経路（CV未移行）','meta'));
            if(mode==='cv') { content.append(node('div','CV構造はありません。実行JSONで旧定義を確認できます。','meta')); return; }
        }
        if(mode==='json') {
            const text=JSON.stringify(result.data,null,2);
            const copy=node('button','JSONコピー','logos-preview-copy'); copy.type='button';
            copy.addEventListener('click',async()=>{try {const ok=await FRBMarkdownCore.copyText(text);copy.textContent=ok?'コピー済み':'コピー失敗';}catch(_){copy.textContent='コピー失敗';}});
            content.append(copy,node('pre',text,'logos-preview-json'));
        } else content.append(renderCV(result.data));
    } catch(err) { content.replaceChildren(node('div',err.message,'error')); }
    finally { setBusy(false); }
}
$('preview-json').addEventListener('click',()=>showPreview($('prompt-preview'),editor.getValue().trim(),'json'));
$('preview-cv').addEventListener('click',()=>showPreview($('prompt-preview'),editor.getValue().trim(),'cv'));
// A block owns a command definition; execution is a separate explicit action.
function clearResult(entry) {
    entry.querySelectorAll('.logos-list').forEach(el=>el._logosGrid?.close(false));
    for(const child of [...entry.children].slice(1)) {
        if(child.classList.contains('logos-block-preview')) { child.replaceChildren(); continue; }
        child.remove();
    }
    entry.querySelector('.logos-block-close')?.remove();
}
function createBlock(command) {
    const entry=node('article',undefined,'entry'), line=node('div',undefined,'command-line');
    const run=node('button','▷ 実行','logos-block-run'); run.type='button';
    run.addEventListener('click',()=>executeBlock(entry,command,run));
    const preview=node('div',undefined,'logos-block-preview');
    const jsonButton=previewButton('実行JSON',()=>showPreview(preview,command,'json'));
    const cvButton=previewButton('CV構造',()=>showPreview(preview,command,'cv'));
    line.append(node('span','❯','arrow'),node('span',command,'command-text'),jsonButton,cvButton,run);
    entry.append(line,node('div','未実行','meta'),preview); history.append(entry);
    addBlockClose(entry,'未実行ブロックを削除');
    return {entry,run};
}
function setBusy(busy) {
    button.disabled=busy;editor.setDisabled(busy);
    document.querySelectorAll('.logos-block-run,.logos-preview-button').forEach(el=>el.disabled=busy);
}
async function executeBlock(entry,command,run) {
    if(button.disabled) return;
    editor.closePopups(); setBusy(true);
    editor.rememberCommand(command);
    clearResult(entry);
    const pending=node('div','実行中...','meta');entry.append(pending);
    let closeLabel='エラーブロックを削除';
    try {
        const response=await fetch('api/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command})});
        const result=await response.json();
        if(!response.ok || result.error) throw new Error(result.error || '実行失敗');
        renderResult(entry,result);
        closeLabel=result.outcome==='error'?'エラーブロックを削除':result.outcome==='cancelled'?'キャンセル済みブロックを削除':'実行済みブロックを削除';
    } catch(err) { entry.append(node('div',err.message,'error')); }
    finally {
        pending.remove(); run.textContent='▷ 再実行'; addBlockClose(entry,closeLabel);
        setBusy(false);
    }
}
$('prompt').addEventListener('submit',async e=>{
    e.preventDefault(); if(button.disabled) return;
    const command=editor.getValue().trim(); if(!command) return;
    const {entry,run}=createBlock(command);
    editor.setValue('',{notify:true}); await executeBlock(entry,command,run);
    editor.focus(); $('prompt').scrollIntoView({block:'nearest'});
});
fetch('api/config').then(r => {if (!r.ok) throw Error('設定取得失敗'); return r.json();}).then(value => {
    config = value;
    // Console supplies transport and execution policy. Shared Editor only edits the expression.
    async function historyRequest(payload) {
        const response=await fetch('api/history',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{});
        const result=await response.json();
        if(!response.ok||result.error)throw Error(result.error||'履歴取得失敗');
        return result;
    }
    editor=FRBLogosEditor.mount($('logos-editor'),{
        catalog:config.completion,initialValue:config.example,placeholder:'次の業務記述...',disabled:true,
        ids:{input:'command',favorite:'favorite',history:'command-history',tree:'capability-tree',popup:'logos-completion'},
        historyStore:{read:()=>historyRequest(),add:(kind,command)=>historyRequest({kind,command,action:'add'}),delete:command=>historyRequest({command,action:'delete'})},
        onChange:()=>$('prompt-preview').replaceChildren(),
        onNotice:message=>$('command-notice').textContent=message,
        onSubmit:()=>{if(!button.disabled)$('prompt').requestSubmit(button);}
    });
    if(config.document) {
        const title=node('h2',config.document.title,'logos-document-title');
        history.before(title);
        config.document.blocks.forEach(block=>createBlock(block.command));
    }
    $('mode').textContent = config.mode; if(config.work) document.querySelector('footer').textContent = 'Enter 実行 · ↑↓ コマンド履歴 · Ctrl+Space / 右クリック 候補 · 更新操作は確認後に実行'; setBusy(false); editor.focus();
}).catch(err => {$('mode').textContent = err.message;});
