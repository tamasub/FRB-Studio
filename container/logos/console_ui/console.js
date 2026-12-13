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
    entry.append(node('div', `取得結果：${result.rows.length}件`, 'meta'));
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
    addBlockClose(entry,result.outcome==='error'?'エラーブロックを削除':result.outcome==='cancelled'?'キャンセル済みブロックを削除':'実行済みブロックを削除');
}
$('prompt').addEventListener('submit', async e => {
    e.preventDefault(); if (button.disabled) return;
    const command = input.value.trim(); if (!command) return;
    tools?.close();completion?.close();
    commands.push(command); cursor = commands.length; draft = '';
    const entry = node('article', undefined, 'entry'), line = node('div', undefined, 'command-line');
    line.append(node('span', '❯', 'arrow'), node('span', command, 'command-text'));
    entry.append(line); history.append(entry);
    const pending = node('div', '実行中...', 'meta'); entry.append(pending);
    input.value = ''; input.disabled = button.disabled = true; tools?.enable(false);
    try {
        const response = await fetch('api/run', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({command})});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '実行失敗');
        renderResult(entry, result);
    } catch (err) { entry.append(node('div', err.message, 'error')); addBlockClose(entry,'エラーブロックを削除'); }
    finally { pending.remove(); input.disabled = button.disabled = false; tools?.enable(true); input.focus(); $('prompt').scrollIntoView({block:'nearest'}); }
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
    $('mode').textContent = config.mode; if(config.work) document.querySelector('footer').textContent = 'Enter 実行 · ↑↓ コマンド履歴 · Ctrl+Space / 右クリック 候補 · 更新操作は確認後に実行'; input.value = config.example; input.disabled = button.disabled = false; tools?.enable(true); input.focus();
}).catch(err => {$('mode').textContent = err.message;});
