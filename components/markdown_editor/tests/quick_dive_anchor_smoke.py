"""Quick Dive originates at the selected path, not the context menu/pointer."""
from pathlib import Path
import os, re
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'experiment.html').read_text(encoding='utf-8')
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>'+ (root/m[1]).read_text(encoding='utf-8')+'</style>', html)
html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '' if not (root/m[1]).exists() and Path(m[1]).name == 'mermaid.min.js' else '<script>'+ (root/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script>')+'</script>', html)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'), args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':900})
    page.set_content(html)
    page.set_default_timeout(5000)
    path=r'F:\FRB_Apps\FRB_Studio\data\json\incident.json'
    text=path+'\n\n'+'\n\n'.join('別の文章 '+str(i) for i in range(10))
    page.evaluate('''text=>{loadSample(text); dataRegistry.get('json').readDescriptor=async()=>({work_items:[{id:1,title:'sample'}],title:'test'});editor.focus();editor.cm.setSelection({line:0,ch:0},{line:0,ch:editor.cm.getLine(0).length});}''',text)
    def anchor():
        return page.evaluate('''()=>{const cm=editor.cm,a=cm.cursorCoords(cm.getCursor('from'),'window'),b=cm.cursorCoords(cm.getCursor('to'),'window');return {x:(a.left+b.left)/2,bottom:b.bottom}}''')
    def open_menu():
        # Right-click far below the selected path, preserving that selection.
        page.locator('.CodeMirror-line',has_text='別の文章 5').click(button='right')
        page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click()
    expected=anchor();open_menu()
    frame=page.locator('.frb-airgrid-window').first
    frame.get_by_text('work_items',exact=True).wait_for()
    box=frame.bounding_box(); print('selection',expected,'popup',box)
    assert abs(box['x']+box['width']/2-expected['x'])<=1
    assert abs(box['y']-(expected['bottom']+8))<=1
    assert page.evaluate('editor.getValue()')==text
    frame.get_by_role('button',name='この階層を閉じる').click()
    # Native renderer exposes the same local anchor, regardless of screenX/Y.
    page.evaluate('''()=>{const Base=FRBAirGrid;window.FRBAirGrid=class extends Base{constructor(args){super(args);this.native=true;}};editor.focus();editor.cm.setSelection({line:0,ch:0},{line:0,ch:editor.cm.getLine(0).length});}''')
    expected=anchor()
    with page.context.expect_page() as event:open_menu()
    popup=event.value;popup.get_by_text('work_items',exact=True).wait_for()
    actual=page.evaluate('window.frbAirGridRootAnchor');print('native anchor',actual)
    assert abs(actual['x']-expected['x'])<=1 and abs(actual['bottom']-expected['bottom'])<=1
    assert popup.evaluate('JSON.parse(window.frbAirGridRootAnchorJSON)')==actual
    popup.get_by_role('button',name='この階層を閉じる').click()
    assert page.evaluate('editor.getValue()')==text
    print('PASS: direct path anchor in browser and native popup handoff; original text unchanged')
    browser.close()
