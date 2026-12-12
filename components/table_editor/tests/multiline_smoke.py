"""Multiline and injected Markdown preview: offline Chromium (inline resources)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, re
base=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':950});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def load(path):
        html=path.read_text(encoding='utf-8')
        html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (path.parent/m[1]).read_text(encoding='utf-8')+'</style>',html)
        html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (path.parent/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (path.parent/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
        page.set_content(html)
    def cell(r,c):return page.locator(f'.frb-grid-table [data-row="{r}"][data-col="{c}"]')
    def field():return page.locator('.frb-grid-input')
    load(base/'experiment.html')
    before=page.evaluate('grid.getValue()')
    height=cell(1,1).bounding_box()['height']
    cell(1,1).dblclick();field().fill('**第一行**');field().press('End');field().press('Shift+Enter');page.keyboard.insert_text('- 第二行');field().press('Enter')
    value='**第一行**\n- 第二行'
    assert page.evaluate('grid.getValue().rows[1][1]')==value
    assert cell(1,1).locator('strong').inner_text()=='第一行'
    assert cell(1,1).locator('.frb-md-list-marker').inner_text()=='●' and cell(1,1).locator('.frb-md-list-body').inner_text()=='第二行'
    assert cell(1,1).bounding_box()['height']>height
    assert cell(1,0).evaluate('(e)=>getComputedStyle(e).verticalAlign')=='top'
    page.keyboard.press('Control+z');assert page.evaluate('grid.getValue()')==before
    page.keyboard.press('Control+y');assert page.evaluate('grid.getValue().rows[1][1]')==value
    cell(1,1).dblclick();field().fill('取消\n内容');field().press('Escape');assert page.evaluate('grid.getValue().rows[1][1]')==value
    print('PASS: in-cell Shift+Enter, formatted Markdown, auto row height, top alignment, exact undo/redo, Escape')
    cell(1,1).click();copied=page.evaluate('grid.copyText()');assert copied=='"'+value+'"'
    cell(2,1).click();page.evaluate('(s)=>grid.paste(s)',copied);assert page.evaluate('grid.getValue().rows[2][1]')==value
    text='a\t"引用"\r\n次の行';page.evaluate('(s)=>{grid.select([1,1]);grid.paste(\'"\'+s.replace(/"/g,\'""\')+\'"\')}',text)
    assert page.evaluate('grid.getValue().rows[1][1]')==text
    assert page.evaluate('grid.getValue().rows.length')==3
    page.evaluate('grid.select([1,1]);grid.copyText()');assert page.evaluate('grid.copyText()')=='"'+text.replace('"','""')+'"'
    print('PASS: quoted TSV copy/paste, literal tab, CRLF, double quotes, no extra rows')
    page.locator('#multiline').click();assert page.locator('.frb-md-heading').count()==1
    assert page.locator('.frb-md-quote').count()==1 and page.locator('.frb-md-strike').count()==1
    assert page.locator('.frb-md-task').count()==2
    page.locator('.frb-md-task').nth(1).click();assert page.evaluate('grid.getValue().rows[1][2]')=='- [x] 構想\n- [x] 実装'
    page.keyboard.press('Control+z');assert page.evaluate('grid.getValue().rows[1][2]')=='- [x] 構想\n- [ ] 実装'
    print('PASS: headings, quotes, strikethrough, task checkbox commit and undo')
    # The plain grid still has no Markdown dependency even when shared core is not present.
    assert page.evaluate(r'''()=>{const host=document.createElement('div');const g=new FRBTableEditor({model:{rows:[['**raw**'],['one\\ntwo']],align:['left']}});g.mount(host);return g.cells[0][0].textContent==='**raw**'&&g.cells[1][0].textContent==='one\\ntwo'}''')
    print('PASS: injected renderer optional; plain grid preserves raw text')
    load(base.parent/'markdown_editor'/'experiment.html');page.locator('#table').click()
    original=page.evaluate('editor.getValue()');cell(1,2).dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('## 計測結果\n- **80 Hz**\n- [ ] 再計測\n\n`A|B`');page.keyboard.press('Tab')
    raw=page.evaluate('editor.getValue()');assert '```frb-table\n' in raw
    data=json.loads(raw.split('```frb-table\n')[1].split('\n```')[0]);assert data['rows'][1][2]=='## 計測結果\n- **80 Hz**\n- [ ] 再計測\n\n`A|B`'
    assert raw.split('```frb-table\n')[0]==original.split('| 項目')[0]
    assert raw.endswith('表の外の文章も編集できます。\n')
    assert cell(1,2).locator('strong').inner_text()=='80 Hz'
    page.keyboard.press('Control+z');page.wait_for_function('editor.getValue()===tableSample');page.keyboard.press('Control+y');page.wait_for_function('(raw)=>editor.getValue()===raw',arg=raw)
    page.evaluate('(raw)=>{editor.setValue(raw);editor.blur()}',raw);assert page.evaluate('editor.getValue()')==raw
    assert cell(1,2).locator('.frb-md-heading').inner_text()=='計測結果'
    export=page.evaluate('editor.exportStandardMarkdown()');assert '<br>' in export and '```frb-table' not in export and page.evaluate('editor.getValue()')==raw
    page.locator('#readonly').check();assert cell(1,2).locator('.frb-md-task').is_disabled();cell(1,2).dblclick();assert page.locator('.frb-grid-input,.frb-grid-edit-host').count()==0
    page.locator('#readonly').uncheck();cell(1,2).locator('.frb-md-task').click();assert '- [x] 再計測' in json.loads(page.evaluate('editor.getValue()').split('```frb-table\n')[1].split('\n```')[0])['rows'][1][2]
    print('PASS: pipe table promotes to rich JSON without data loss; reload, undo/redo, source isolation, export and read-only')
    page.evaluate('''editor.setValue('```frb-table\\n'+JSON.stringify({version:1,rows:[['H'],['<img src=x onerror="window.bad=1">\\n[evil](javascript:alert(1))']],align:['left']})+'\\n```');editor.blur()''')
    assert page.locator('.frb-grid-table img').count()==0 and page.locator('.frb-grid-table a').count()==0 and page.evaluate('window.bad===undefined')
    print('PASS: no HTML execution or link navigation')
    page.evaluate('editor.setValue(multilineSample);editor.blur();sync()');page.wait_for_selector('.frb-md-heading');page.screenshot(path=os.environ.get('FRB_MULTILINE_SCREENSHOT','/tmp/frb6/preview.png'))
    # A host reset during active editing must discard the draft and remain silent.
    cell(1,1).dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('discard this draft\nnot saved');n=page.evaluate('changes');page.evaluate('editor.setValue(multilineSample);editor.blur();sync()');assert page.evaluate('editor.getValue()===multilineSample') and page.evaluate('changes')==n
    print('PASS: programmatic replacement discards uncommitted cell, no change event')
    assert not errors,errors;browser.close()
