"""A visible empty list must accept body text without destroying its Markdown marker."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
    cdp=page.context.new_cdp_session(page)
    def load(s):
        page.evaluate('(s)=>{editor.setValue(s);editor.focus();editor.cm.setCursor(editor.cm.lastLine(),editor.cm.getLine(editor.cm.lastLine()).length);editor.cm.clearHistory()}',s)
    def actual():return page.evaluate('editor.getValue()')
    def check(expected,depth):
        assert actual()==expected,(actual(),expected)
        page.evaluate('editor.cm.setCursor(0,0);editor.blur()')
        assert actual()==expected
        assert page.evaluate('()=>FRBMarkdownCore.listInfo(editor.getValue().split("\\n")).get(editor.cm.lastLine())?.depth')==depth
        assert page.locator('pre.frb-structured-list').last.locator('.frb-struct-marker').count()==1
    for raw,depth in [('- ee\n  -',1),('- ee\n    -',1),('- ee\n\t-',1),('- ee\n-',0),('- ee\n  *',1),('- ee\n  +',1),('1. ee\n   1.',1),('- ee\n  - [ ]',1)]:
        load(raw);assert actual()==raw;page.keyboard.type('e');check(raw+' e',depth)
    print('PASS: 8 bare unordered/ordered/task prefixes and depth after blur')
    for prefix in ('  - ','    - ','\t- '):
        raw='- ee\n'+prefix;load(raw);page.keyboard.type('e');check(raw+'e',1)
    print('PASS: existing separator is not duplicated')
    load('- ee');page.keyboard.press('Enter');page.keyboard.press('Tab');page.keyboard.type('e');check('- ee\n  - e',1)
    print('PASS: actual Enter / Tab / typing')
    load('- ee\n  -');page.evaluate("""()=>{const data=new DataTransfer();data.setData('text/plain','貼り付け');editor.cm.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));}""");check('- ee\n  - 貼り付け',1)
    print('PASS: pasted body into bare list')
    for dx in (0,2,20):
        raw='- ee\n  -';load(raw);page.wait_for_timeout(80)
        point=page.evaluate("()=>editor.cm.cursorCoords({line:1,ch:3},'window')")
        page.mouse.click(point['left']+dx,(point['top']+point['bottom'])/2);page.wait_for_timeout(80)
        assert page.evaluate('editor.cm.hasFocus()');page.keyboard.type('e');check(raw+' e',1)
    load('- ee\n  -');page.locator('pre.frb-structured-list').last.locator('.frb-struct-marker').click();page.keyboard.type('e');check('- ee\n  - e',1)
    print('PASS: marker and body boundary click / input')
    load('- ee\n  -');page.keyboard.insert_text('日本語');check('- ee\n  - 日本語',1)
    load('- ee\n  -');cdp.send('Input.imeSetComposition',{'text':'にほん','selectionStart':3,'selectionEnd':3});page.wait_for_timeout(100);cdp.send('Input.imeSetComposition',{'text':'にほんご','selectionStart':4,'selectionEnd':4});page.wait_for_timeout(100);cdp.send('Input.insertText',{'text':'日本語'});page.wait_for_timeout(150);check('- ee\n  - 日本語',1)
    print('PASS: Japanese direct input and simulated IME composition update/commit')
    load('- ee\n  -');page.keyboard.type('e');page.keyboard.press('Control+z');assert actual()=='- ee\n  -';page.keyboard.press('Control+y');assert actual()=='- ee\n  - e'
    print('PASS: undo/redo includes separator in same input transaction')
    load('- ee\n  -');page.keyboard.press('Space');assert actual()=='- ee\n  - ';page.keyboard.type('e');assert actual()=='- ee\n  - e'
    load('- ee\n  -');page.keyboard.press('Backspace');assert actual()=='- ee\n- '
    print('PASS: explicit space and Backspace')
    load('- ee\n  -');page.evaluate("editor.setMode('source')");page.keyboard.type('e');assert actual()=='- ee\n  -e';page.evaluate("editor.setMode('live-preview')")
    for raw in ('```text\n-', '    -', 'ordinary paragraph\n-'):
        load(raw);page.keyboard.type('e');assert actual()==raw+'e',(raw,actual())
    print('PASS: source mode, code blocks and non-list text unchanged')
    assert not errors,errors;b.close()
