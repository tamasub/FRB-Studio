'use strict';
const $ = id => document.getElementById(id);
const input = $('command'), button = $('run'), history = $('history');
let config, completion, tools;
const commands = []; let cursor = 0, draft = '';
function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
}
function addBlockClose(entry, label){const close=FRBKeyboarderExWeb.historyDeleteButton(document,label,()=>{entry.querySelectorAll('.logos-list').forEach(el=>el._logosGrid?.close(false));entry.remove();});close.classList.add('logos-block-close');entry.querySelector('.command-line').append(close);}
function renderResult(entry, result) {
    const surface = node('div', undefined, 'frb-data-explorer logos-list');
    entry.append(surface);
    const fields = result.columns.map((caption, i) => ({field: `col_${i}`, caption, type:'text'}));
    const rows = result.rows.map(row => Object.fromEntries(fields.map((f,i) => [f.field, Array.isArray(row[i]) ? row[i].join(', ') : row[i]])));
    const grid = new FRBWagamamaListSet.ListSet({}, {surface, selectionMode:'multiple', copyMode:true});
    surface._logosGrid=grid;
    grid.mountArray({fields, rows, profile:{defaults:config.defaults, formats:config.formats, fields:[], viewDef:{fields:[]}}}, null,
        {defaultColumns:fields.map(f=>f.field), row_actions:config.row_actions});
    // The Console owns no insertion destination. Keep selection for aggregation drill-down.
    grid.cols.hidden = true;
    grid.footer.hidden = true;
    grid.searchDefinitions.plus.disabled = true;
    grid.searchDefinitions.select.disabled = true;
    grid.aggregation.definitions.plus.disabled = true;
    grid.aggregation.definitions.select.disabled = true;
    entry.append(node('div', result.completion || '✓ 実行完了（読み取りのみ）', result.outcome === 'error' ? 'error' : result.outcome === 'cancelled' ? 'meta' : 'done'));
    const details = node('details'); details.append(node('summary', '実行ログ'));
    details.append(node('pre', result.trace.map(e => [e.step, e.path && !e.executor && `操作対象を設定: ${e.path}`, e.targets != null && `操作対象: ${e.targets}件`, e.executor && `個別プログラム: ${e.executor} / 呼び出し: ${e.calls}回`].filter(Boolean).join('\n')).join('\n\n')));
    entry.append(details);
}
// A block owns a command definition; execution is a separate explicit action.
function clearResult(entry) {
    entry.querySelectorAll('.logos-list').forEach(el=>el._logosGrid?.close(false));
    while(entry.children.length>1) entry.lastElementChild.remove();
    entry.querySelector('.logos-block-close')?.remove();
}
function createBlock(command) {
    const entry=node('article',undefined,'entry'), line=node('div',undefined,'command-line');
    const run=node('button','▷ 実行','logos-block-run'); run.type='button';
    run.addEventListener('click',()=>executeBlock(entry,command,run));
    line.append(node('span','❯','arrow'),node('span',command,'command-text'),run);
    entry.append(line,node('div','未実行','meta')); history.append(entry);
    addBlockClose(entry,'未実行ブロックを削除');
    return {entry,run};
}
function setBusy(busy) {
    input.disabled=button.disabled=busy;
    history.querySelectorAll('.logos-block-run').forEach(el=>el.disabled=busy);
    tools?.enable(!busy);
}
async function executeBlock(entry,command,run) {
    if(button.disabled) return;
    tools?.close(); completion?.close(); setBusy(true);
    commands.push(command); cursor=commands.length; draft='';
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
    const command=input.value.trim(); if(!command) return;
    const {entry,run}=createBlock(command);
    input.value=''; await executeBlock(entry,command,run);
    input.focus(); $('prompt').scrollIntoView({block:'nearest'});
});
input.addEventListener('keydown', e => {
    if (!['ArrowUp','ArrowDown'].includes(e.key) || e.isComposing || !commands.length) return;
    e.preventDefault();
    if (cursor === commands.length) draft = input.value;
    cursor = Math.max(0, Math.min(commands.length, cursor + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = cursor === commands.length ? draft : commands[cursor];
    input.setSelectionRange(input.value.length, input.value.length);
});
fetch('api/config').then(r => {if (!r.ok) throw Error('設定取得失敗'); return r.json();}).then(value => {
    config = value;
    tools=FRBLogosCommandTools.mount(input,config.completion,()=>completion, saved=>{commands.splice(0,commands.length,...saved.slice().reverse());cursor=commands.length;});
    completion=FRBLogosCompletion.mount(input, $('prompt'), config.completion, tools);
    tools.load();
    if(config.document) {
        const title=node('h2',config.document.title,'logos-document-title');
        history.before(title);
        config.document.blocks.forEach(block=>createBlock(block.command));
    }
    $('mode').textContent = config.mode; if(config.work) document.querySelector('footer').textContent = 'Enter 実行 · ↑↓ コマンド履歴 · Ctrl+Space / 右クリック 候補 · 更新操作は確認後に実行'; input.value = config.example; input.disabled = button.disabled = false; tools?.enable(true); input.focus();
}).catch(err => {$('mode').textContent = err.message;});
