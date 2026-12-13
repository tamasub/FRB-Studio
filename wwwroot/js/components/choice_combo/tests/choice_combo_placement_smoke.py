"""Constitution 37: popup geometry, no reflow, scrolling, caller independence."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    for modal in [False,True]:
        page=browser.new_page(viewport={'width':1000,'height':720});page.set_default_timeout(4000)
        page.set_content('''<style>body{margin:0} #host{position:fixed;top:8px;left:10px;width:360px;overflow:hidden;transform:translateZ(0)} #anchor{box-sizing:border-box;width:100%;height:26px} #grid{height:60px;background:#ddd} dialog{width:400px;height:150px;overflow:hidden}</style><dialog id="modal"></dialog><div id="host"><input id="anchor"><div id="grid">Grid</div></div>''')
        if modal:page.evaluate("()=>{const d=document.querySelector('dialog');d.showModal();d.append(document.querySelector('#host'));}")
        page.add_style_tag(path=str(base/'choice_combo.css'));page.add_script_tag(path=str(base/'choice_combo.js'))
        page.evaluate('''()=>{window.answer=null;const input=document.querySelector('#anchor');window.c=FRBChoiceCombo.setup({input,section:input.parentElement,layout:'inline',density:'compact',maxWidth:25});window.show=()=>c.open({items:Array.from({length:40},(_,i)=>({label:'候補'+i,value:String(i)})),multiple:true,focusFilter:true,onApply:v=>answer=v});}''')
        anchor=page.locator('#anchor');grid=page.locator('#grid');popup=page.locator('.frb-choice-combo');lst=popup.locator('.studio-smart-search-option-list')
        def check():
            b=popup.bounding_box();vp=page.viewport_size
            assert b['x']>=-1 and b['y']>=-1 and b['x']+b['width']<=vp['width']+1 and b['y']+b['height']<=vp['height']+1,(modal,b,vp)
            assert popup.evaluate('e=>getComputedStyle(e).position')=='fixed'
            assert lst.evaluate('e=>e.clientHeight>0 && e.scrollHeight>e.clientHeight')
        before=grid.bounding_box();page.evaluate('show()');check();assert grid.bounding_box()==before
        assert popup.bounding_box()['width']>=300
        assert lst.evaluate('e=>e.clientHeight')>=100
        # Same open instance, narrow viewport; no caller updates or reopen.
        page.set_viewport_size({'width':320,'height':210});page.wait_for_timeout(100);check()
        assert grid.bounding_box()['height']==before['height']
        popup.get_by_role('option').last.scroll_into_view_if_needed();popup.get_by_text('候補39',exact=True).click();popup.get_by_role('button',name='複数選択を確定').click();assert page.evaluate('answer')==['39']
        # Near lower/right edge: use above where available, stay in viewport.
        page.set_viewport_size({'width':640,'height':480})
        page.evaluate("()=>{const h=document.querySelector('#host');h.style.top='440px';h.style.left='510px';h.style.width='120px'}")
        before=grid.bounding_box();page.evaluate('show()');check();assert popup.bounding_box()['y']+popup.bounding_box()['height']<=anchor.bounding_box()['y']+1;assert grid.bounding_box()==before
        popup.locator('input[type=text]').press('Escape');assert not popup.count();assert anchor.evaluate('e=>e===e.ownerDocument.activeElement')
        page.evaluate('c.destroy()');page.close();print('PASS viewport/resize/edge/legacy arguments', 'modal' if modal else 'normal',flush=True)
    browser.close()
