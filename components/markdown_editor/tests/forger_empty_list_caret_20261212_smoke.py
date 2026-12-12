"""Empty list caret geometry, including the Enter-created input position."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
    def load(s,line,ch):page.evaluate('([s,line,ch])=>{editor.setValue(s);editor.focus();editor.cm.setCursor(line,ch)}',[s,line,ch])
    def actual():return page.evaluate('editor.getValue()')
    def cur():return page.evaluate('editor.cm.getCursor().ch')
    def key(k):page.keyboard.press(k)
    def check(ref_line,empty_line):
        data=page.evaluate('''([r,e])=>{let cm=editor.cm,p=cm.getCursor(),prefix=FRBMarkdownCore.listInfo(cm.getValue().split('\\n')).get(r).prefix,ref=cm.getLine(r).slice(prefix);if(/^\\[[ xX]\\] /.test(ref))prefix+=4;return {expected:cm.charCoords({line:r,ch:prefix},'window').left,actual:cm.cursorCoords(p,'window').left,marker:editor.root.querySelectorAll('pre.frb-structured-list')[e].querySelector('.frb-struct-marker')?.textContent,drawn:editor.root.querySelector('.CodeMirror-cursor').getBoundingClientRect().left}}''',[ref_line,empty_line])
        assert abs(data['expected']-data['actual'])<1 and abs(data['expected']-data['drawn'])<1,data
        return data
    for size in (13,16,20):
        page.evaluate('(size)=>{editor.cm.getWrapperElement().style.fontSize=size+"px";editor.cm.refresh()}',size)
        for prefix in ('- ','  - ','    - ','\t- ','1. ','- [ ] '):
            nested=prefix.startswith((' ','\t')); parent='- parent\n' if nested else '';ref=int(nested)
            load(parent+prefix+'aa\n'+prefix,ref+1,len(prefix))
            data=check(ref,ref+1);assert actual()==parent+prefix+'aa\n'+prefix
            print(f'PASS: {size}px {prefix!r} {data["expected"]:.2f} / {data["actual"]:.2f}')
    load('- aa',0,4);key('Enter');assert actual()=='- aa\n- ';check(0,1)
    key('ArrowLeft');assert cur()==1 and page.locator('pre.frb-structured-list').nth(1).locator('.frb-syntax').count()==1
    key('ArrowRight');assert cur()==2;check(0,1)
    page.keyboard.insert_text('日本語');assert actual()=='- aa\n- 日本語'
    key('Enter');check(0,2);key('Tab');assert actual()=='- aa\n- 日本語\n  - '
    key('Enter');assert actual()=='- aa\n- 日本語\n- ';check(0,2)
    key('Enter');assert actual()=='- aa\n- 日本語\n'
    load('- aa\n- ',1,2);key('Backspace');assert actual()=='- aa\n';assert cur()==0
    load('- aa\n- ',1,2);page.evaluate("editor.setMode('source')");assert actual()=='- aa\n- ' and page.locator('.frb-struct-marker').count()==0
    page.evaluate("editor.setMode('live-preview')");check(0,1)
    assert not errors,errors;print('PASS: Enter, Left/Right prefix editing, Japanese text, Tab, empty exit, Backspace, source toggle');b.close()
