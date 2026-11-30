"""Active cell uses the same Markdown Editor, with local draft and atomic outer commit."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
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
    def lines():return page.locator('.frb-markdown-compact .CodeMirror-line').all_text_contents()
    def draft():return page.evaluate('editor._grids[0].editing.component.getValue()')
    def model():return json.loads(page.evaluate('editor.getValue()').split('```frb-table\n')[1].split('\n```')[0])
    def key(k):page.keyboard.press(k)
    def replace(s):key('Control+a');page.keyboard.insert_text(s)
    load(base.parent/'markdown_editor'/'experiment.html');page.locator('#multiline').click()
    original=page.evaluate('editor.getValue()');value=model()['rows'][1][1]
    cell(1,1).click();key('F2');assert page.locator('.frb-markdown-compact').count()==1
    assert page.evaluate('editor._grids[0].editing.component instanceof FRBMarkdownEditor')
    assert lines()[0].startswith('## ') and '**' not in lines()[1]
    key('ArrowDown');assert not lines()[0].startswith('## ') and '**' in lines()[1]
    assert '•' in lines()[2] and draft()==value
    assert page.evaluate('editor.getValue()')==original and page.evaluate('changes')==0
    page.screenshot(path=os.environ.get('FRB_LIVE_CELL_SCREENSHOT','/tmp/frb7/live_preview.png'))
    key('ArrowDown');assert '**' not in lines()[1] and lines()[2].startswith('- ')
    key('Escape');assert page.locator('.frb-markdown-compact').count()==0 and page.evaluate('editor.getValue()')==original
    print('PASS: existing MarkdownEditor instance, active line only, arrow navigation, no source mutation, escape')
    cell(1,1).dblclick();replace('## 見出し');key('End');key('Shift+Enter');page.keyboard.insert_text('- **太字**');key('Shift+Enter');page.keyboard.insert_text('`code`');assert draft()=='## 見出し\n- **太字**\n`code`';assert page.evaluate('editor.getValue()')==original
    # Native editor undo stays inside draft, not the outer document.
    key('Control+z');assert draft()!='## 見出し\n- **太字**\n`code`';assert page.evaluate('editor.getValue()')==original
    key('Control+y');assert draft()=='## 見出し\n- **太字**\n`code`'
    key('Enter');assert model()['rows'][1][1]=='## 見出し\n- **太字**\n`code`';assert page.evaluate('changes')==1
    assert cell(2,1).evaluate('(e)=>e.classList.contains("frb-grid-active")')
    raw=page.evaluate('editor.getValue()');key('Control+z');assert page.evaluate('editor.getValue()')==original;key('Control+y');assert page.evaluate('editor.getValue()')==raw
    print('PASS: Shift+Enter, local undo/redo, one outer change, Enter navigation, atomic outer undo/redo')
    cell(1,2).click();key('F2');assert page.locator('.frb-markdown-compact .frb-task').count()==1
    page.locator('.frb-markdown-compact .frb-task').click();assert draft()=='- [x] 構想\n- [x] 実装';assert page.evaluate('editor.getValue()')==raw
    key('Tab');assert model()['rows'][1][2]=='- [x] 構想\n- [x] 実装';assert cell(2,0).evaluate('(e)=>e.classList.contains("frb-grid-active")')
    print('PASS: inactive-line checkbox changes draft only; Tab commits and navigates')
    cell(1,1).dblclick();replace('外部クリック確定\n**強調**');cell(2,2).click();assert model()['rows'][1][1]=='外部クリック確定\n**強調**'
    cell(1,1).dblclick();replace('取消対象');key('Escape');assert model()['rows'][1][1]=='外部クリック確定\n**強調**'
    cell(1,1).dblclick();replace('原文ボタン確定');page.locator('#raw').click();assert model()['rows'][1][1]=='原文ボタン確定';cell(1,1).click(button='right');page.get_by_role('menuitem',name='Markdown原文').click();assert page.locator('.frb-grid-source-input').count()==1;page.keyboard.press('Escape')
    print('PASS: click other cell commits, Escape discards, source menu preserves committed draft')
    cell(1,1).dblclick();replace('composition');page.evaluate('''()=>{const t=document.activeElement;t.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));}''');assert page.locator('.frb-markdown-compact').count()==1;page.evaluate("document.activeElement.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))");key('Escape')
    page.locator('#readonly').check();cell(1,1).dblclick();assert page.locator('.frb-markdown-compact').count()==0;page.locator('#readonly').uncheck()
    cell(1,1).dblclick();replace('discard');n=page.evaluate('changes');page.evaluate('editor.setValue(multilineSample);editor.blur()');assert page.evaluate('changes')==n and page.evaluate('editor.getValue()')==original
    print('PASS: composing Enter guard (synthetic), read-only, silent programmatic reset, lifecycle')
    load(base/'experiment.html');page.locator('#multiline').click();cell(1,1).click();key('F2');assert page.locator('.frb-markdown-compact').count()==1;replace('## 独立実験\n- **成功**');key('Tab');assert page.evaluate('grid.getValue().rows[1][1]')=='## 独立実験\n- **成功**';key('Control+z');assert '三大原則' in page.evaluate('grid.getValue().rows[1][1]')
    print('PASS: standalone sample reuses injected Markdown Editor, commit, undo')
    assert not errors,errors;browser.close()
