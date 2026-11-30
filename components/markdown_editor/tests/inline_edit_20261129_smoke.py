"""Real Chromium: resting table, proximity inserts, bounded source and layout in-place editing."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html)
    def load(text):
        page.evaluate('v=>{editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity)}',text)
    def val():return page.evaluate('editor.getValue()')
    def cell(r,c):return page.locator(f'.frb-grid-table [data-row="{r}"][data-col="{c}"]')
    def geom():return page.evaluate('''()=>{const cm=editor.cm;const t=document.querySelector('.frb-grid-table').getBoundingClientRect();return [t.x,t.y,t.width,t.height,cm.heightAtLine(cm.lastLine(),'local'),cm.getScrollInfo().top]}''')
    def guide(axis,edge):
        r=cell(*edge).bounding_box()
        if axis=='row':page.mouse.move(r['x']+2,r['y']+r['height']-1)
        else:page.mouse.move(r['x']+r['width']-1,r['y']+2)
        g=page.locator('.frb-grid-insert-guide:not([hidden])');g.wait_for();assert g.get_attribute('data-axis')==axis;return g
    text='# test\n\n|  |  |\n| --- | --- |\n|  |  |\n\n後続の文章'
    load(text);assert page.locator('.frb-grid-toolbar,.frb-grid-edge').count()==0
    assert page.locator('.frb-grid-insert-guide').is_hidden()
    assert cell(0,0).bounding_box()['width']>=120 and cell(1,0).bounding_box()['height']>=24
    cell(0,0).click();page.keyboard.press('Shift+Space');assert page.locator('th.frb-grid-selected').count()==2
    assert cell(0,0).evaluate('e=>getComputedStyle(e).boxShadow')!='none'
    before=geom();g=guide('row',(0,0));assert geom()==before and val()==text
    g.locator('button').click();assert page.locator('.frb-grid-table tr').count()==3 and val()!=text
    page.keyboard.press('Control+z');assert val()==text
    before=geom();g=guide('col',(0,0));assert geom()==before;g.locator('button').click();assert page.locator('.frb-grid-table th').count()==3
    page.keyboard.press('Control+z');assert val()==text
    g=guide('row',(1,0));page.mouse.move(5,5);assert g.is_hidden();assert val()==text
    page.locator('#readonly').check();assert page.locator('.frb-grid-insert-guide').count()==0;page.locator('#readonly').uncheck()
    print('PASS: clean resting table, larger blank cells, visible header selection, row/column guide, stable geometry, undo, read-only')
    model={'version':1,'rows':[['名称','状態'],['Forger','OK'],['Studio','OK']],'align':['left','left']}
    rich='# test\n\n```frb-table\n'+json.dumps(model,ensure_ascii=False,indent=2)+'\n```\n\n後続の文章'
    load(rich);wrap=page.locator('.frb-table-wrap');before=wrap.bounding_box()
    def source():
        cell(1,0).click(button='right');page.get_by_role('menuitem',name='Markdown原文').click();return page.locator('.frb-grid-source-input')
    inp=source();inp.wait_for();after=wrap.bounding_box();assert abs(after['height']-before['height'])<=2,(before,after);assert abs(after['width']-before['width'])<=2
    assert inp.evaluate('e=>e.scrollHeight>e.clientHeight');inp.fill('invalid');inp.press('Control+Enter');assert inp.get_attribute('aria-invalid')=='true' and val()==rich
    inp.press('Escape');assert val()==rich and page.locator('.frb-grid-source-input').count()==0
    inp=source();model['rows'][1][0]='変更済み';inp.fill(json.dumps(model,ensure_ascii=False,indent=2));inp.press('Control+Enter');assert cell(1,0).inner_text()=='変更済み'
    page.evaluate('editor.cm.undo()');assert val()==rich
    print('PASS: bounded JSON source, independent scroll, invalid draft rejected, cancellation, commit, undo')
    layout='# test\n\n<column>\n<box>\n## 見出し\n\n文章\n</box>\n<row>\n<box>\n左側\n</box>\n<box>\n右側\n</box>\n</row>\n</column>\n\n後続の文章'
    load(layout);left=page.locator('.frb-layout-row .frb-layout-text').first;left.dblclick();ed=left.locator('.frb-markdown-compact');ed.wait_for();assert page.locator('.frb-layout-row').count()==1
    page.keyboard.press('Control+a');page.keyboard.insert_text('**変更した左側**');assert val()==layout
    page.keyboard.press('Control+Enter');assert val()==layout.replace('左側','**変更した左側**');assert page.locator('.frb-layout-row .frb-layout-text').last.inner_text()=='右側'
    page.evaluate('editor.cm.undo()');assert val()==layout
    left.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('取消');page.keyboard.press('Escape');assert val()==layout
    left.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('保存時確定');page.evaluate('editor.commitPendingEdits()');assert val()==layout.replace('左側','保存時確定')
    load(layout);left.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('外部クリック確定');page.locator('#raw').click();page.wait_for_function('editor.getValue().includes("外部クリック確定")')
    load(layout);page.locator('#readonly').check();left.dblclick();assert page.locator('.frb-layout-text .frb-markdown-compact').count()==0
    assert not errors,errors;print('PASS: nested layout in-place Markdown editing, isolated range, undo, cancel, save, blur, read-only');browser.close()
