"""Recursive table widgets: passive display, local draft, nested editing and lifecycle."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':1000});errors=[]
    page.set_default_timeout(4000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    path=base.parent/'markdown_editor'/'experiment.html'
    html=path.read_text(encoding='utf-8')
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (path.parent/m[1]).read_text(encoding='utf-8')+'</style>',html)
    html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (path.parent/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (path.parent/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
    page.set_content(html);page.locator('#nested').click()
    def key(k):page.keyboard.press(k)
    def rootcell(r,c):return page.locator(f'.frb-grid:not(.frb-grid-preview) > .frb-grid-scroll > .frb-grid-layout > table > :is(thead,tbody) > tr > [data-row="{r}"][data-col="{c}"]').first
    def childcell(r,c):return page.locator(f'.frb-markdown-compact .frb-grid:not(.frb-grid-preview) > .frb-grid-scroll > .frb-grid-layout > table > :is(thead,tbody) > tr > [data-row="{r}"][data-col="{c}"]').last
    def outer():return page.evaluate('editor.getValue()')
    def draft():return page.evaluate('editor._grids[0].editing.component.getValue()')
    def model():return json.loads(outer().split('```frb-table\n')[1].split('\n```')[0])
    def replace(s):key('Control+a');page.keyboard.insert_text(s)
    original=outer();assert page.locator('.frb-grid-preview').count()==1
    assert '原文保持' in page.locator('.frb-grid-preview').inner_text()
    if os.environ.get('FRB_NESTED_SCREENSHOT'):page.screenshot(path=os.environ['FRB_NESTED_SCREENSHOT'])
    rootcell(1,1).click(position={'x':8,'y':8});key('F2');assert page.locator('.frb-markdown-compact .frb-grid:not(.frb-grid-preview)').count()==1
    assert outer()==original
    childcell(1,1).click();key('F2');assert page.locator('.frb-markdown-compact').count()==2
    replace('**成功**');key('Enter');assert page.locator('.frb-markdown-compact').count()==1
    assert '成功' in draft() and outer()==original
    key('Control+z');assert '成功' not in draft();key('Control+y');assert '成功' in draft()
    print('PASS: child cell editing, Enter only commits child, child undo/redo, outer raw unchanged')
    childcell(1,0).click(button='right');assert page.locator('.frb-popup-main').count()==1
    page.locator('[data-command="row"]').hover();page.locator('[data-command="row-after"]').click();assert page.locator('.frb-markdown-compact').count()==1
    assert page.evaluate('editor._grids[0].editing.component._grids[0].getValue().rows.length')==4
    # Focus child grid then Escape exits to parent Markdown, Enter commits parent.
    key('Escape');assert page.locator('.frb-markdown-compact').count()==1
    # Parent cursor can reveal raw table; Enter commits current full draft.
    key('Enter');assert page.locator('.frb-markdown-compact').count()==0
    assert '成功' in model()['rows'][1][1] and outer()!=original
    changed=outer();assert page.evaluate('changes')==1
    key('Control+z');assert outer()==original;key('Control+y');assert outer()==changed
    print('PASS: nested context menu, row insertion, scoped Escape, parent commit, atomic outer undo/redo')
    page.evaluate('editor.setValue(editor.getValue())');assert outer()==changed and page.locator('.frb-grid-preview').count()==1
    assert '成功' in page.locator('.frb-grid-preview').inner_text()
    assert 'frb-table' not in page.evaluate('editor.exportStandardMarkdown()') and '成功' in page.evaluate('editor.exportStandardMarkdown()')
    print('PASS: reload from canonical string, passive nested preview, flattened standard export')
    rootcell(2,1).click(button='right');page.get_by_role('menuitem',name='セル',exact=True).click();page.get_by_role('menuitem',name='表の追加',exact=True).click();inserted=outer();rootcell(2,1).click();key('F2');assert page.locator('.frb-markdown-compact .frb-grid:not(.frb-grid-preview)').count()==1
    childcell(0,0).click();key('F2');replace('新規');key('Enter');assert '新規' in draft()
    key('Escape');key('Escape');assert outer()==inserted and page.locator('.frb-markdown-compact').count()==0;key('Control+z');assert outer()==changed
    print('PASS: insert blank nested table, edit its header, parent Escape discards entire draft')
    rootcell(1,1).click(position={'x':8,'y':8});key('F2');childcell(1,1).click();key('F2');replace('外クリック確定');page.locator('#raw').click();page.wait_for_timeout(150)
    assert '外クリック確定' in model()['rows'][1][1] and page.locator('.frb-markdown-compact').count()==0
    print('PASS: outside click flushes descendant draft before parent save')
    # A third table level uses the same editor; child rich JSON survives parent commits.
    page.evaluate('editor.setValue(nestedSample);editor.blur()')
    rootcell(1,1).click(position={'x':8,'y':8});key('F2');childcell(1,1).click(button='right');page.get_by_role('menuitem',name='セル',exact=True).click();page.get_by_role('menuitem',name='表の追加',exact=True).click();childcell(1,1).click();key('F2');assert page.locator('.frb-markdown-compact .frb-grid:not(.frb-grid-preview)').count()==2
    childcell(1,1).click();key('F2');assert page.locator('.frb-markdown-compact').count()==3
    assert page.locator('.frb-markdown-compact').last.locator('.frb-cell-insert-table').count()==0
    replace('第3階層');key('Enter');assert page.locator('.frb-markdown-compact').count()==2
    key('Escape');key('Enter');assert page.locator('.frb-markdown-compact').count()==1
    key('Escape');key('Enter');assert page.locator('.frb-markdown-compact').count()==0
    assert '第3階層' in model()['rows'][1][1] and page.locator('.frb-grid-preview').count()==2
    assert 'frb-table' not in page.evaluate('editor.exportStandardMarkdown()')
    if os.environ.get('FRB_DEPTH3_SCREENSHOT'):page.screenshot(path=os.environ['FRB_DEPTH3_SCREENSHOT'])
    print('PASS: three table levels, depth guard, rich nested JSON, recursive export')
    page.locator('#readonly').check();rootcell(1,1).click(position={'x':8,'y':8});key('F2');assert page.locator('.frb-markdown-compact').count()==0
    print('PASS: read-only prevents entering nested edit')
    assert not errors,errors;browser.close()
