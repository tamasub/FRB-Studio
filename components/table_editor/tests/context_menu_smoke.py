"""Draft popup, style toolbar, palette and new commands: offline Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1000,'height':720});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def load(path):
        html=path.read_text(encoding='utf-8')
        html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (path.parent/m[1]).read_text(encoding='utf-8')+'</style>',html)
        html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (path.parent/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (path.parent/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
        page.set_content(html)
    def cell(r,c):return page.locator(f'.frb-grid-table [data-row="{r}"][data-col="{c}"]')
    def menu(label):return page.get_by_role('menuitem',name=label,exact=True)
    def state():return page.evaluate('grid.getValue()')
    def open_at(r,c):cell(r,c).click(button='right')
    def check_bounds():
        assert page.locator('.frb-popup-surface').evaluate_all('(es)=>es.every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})')
    load(base/'experiment.html');before=state();open_at(1,1)
    assert page.locator('.frb-popup-main').count()==1 and page.locator('.frb-popup-toolbar').count()==1
    assert page.locator('.frb-popup-main').bounding_box()['width']>=230
    check_bounds();menu('行').hover();assert menu('行を複製').is_visible();check_bounds()
    if os.environ.get('FRB_MENU_SCREENSHOT'):page.screenshot(path=os.environ['FRB_MENU_SCREENSHOT'])
    page.keyboard.press('Escape');assert page.locator('.frb-popup-layer').count()==0 and state()==before
    open_at(1,1);menu('行').click();menu('行を複製').click();assert state()['rows'][1]==state()['rows'][2];page.keyboard.press('Control+z');assert state()==before
    open_at(1,1);menu('列').click();menu('列を複製').click();assert all(r[1]==r[2] for r in state()['rows']);page.keyboard.press('Control+z');assert state()==before
    print('PASS: grouped menus, two surfaces, row and column duplication, undo')
    page.evaluate('''show({rows:[['Name','Value'],['z','10'],['first','2'],['second','2'],['empty','']],align:['left','right'],styles:{rows:[{},{background:'#d64545'},{background:'#22864d'},{background:'#326ac1'},{}]}})''');before=state();page.evaluate('snapshots.splice(0,snapshots.length,grid.getValue());index=0')
    open_at(0,1);menu('並べ替え').click();menu('昇順').click();assert [r[0] for r in state()['rows']]==['Name','first','second','z','empty'];assert state()['styles']['rows'][1]['background']=='#22864d';page.keyboard.press('Control+z');assert state()==before
    open_at(0,1);menu('並べ替え').click();menu('降順').click();assert [r[0] for r in state()['rows']]==['Name','z','first','second','empty'];print('PASS: stable numeric-aware sort, header retained, empty last, style follows rows')
    open_at(1,0);menu('選択').click();menu('行を選択').click();assert page.locator('.frb-grid-selected').count()==2
    open_at(1,0);page.get_by_role('button',name='背景色',exact=True).click();check_bounds();page.get_by_role('button',name='背景色 #ffe39a',exact=True).click();assert state()['styles']['rows'][1]['background']=='#ffe39a'
    open_at(1,0);assert not menu('書式の継承').count();page.get_by_role('button',name='書式をクリア',exact=True).click();assert 'background' not in state()['styles']['rows'][1];print('PASS: selection-driven row style, palette and inheritance')
    page.set_viewport_size({'width':480,'height':460});page.evaluate("document.querySelector('#host').style.marginLeft='160px'");open_at(1,1);menu('列').hover();check_bounds();page.keyboard.press('Escape');assert page.locator('.frb-popup-layer').count()==0
    open_at(1,1);page.keyboard.press('ArrowDown');assert page.evaluate("document.activeElement.dataset.command")=='cut';page.keyboard.press('Escape');assert page.locator('.frb-popup-layer').count()==0
    open_at(1,1);page.mouse.click(2,2);assert page.locator('.frb-popup-layer').count()==0
    page.set_viewport_size({'width':1000,'height':720});load(base.parent/'markdown_editor'/'experiment.html');page.locator('#table').click();old=page.evaluate('editor.getValue()');page.locator('#theme').click();open_at(1,1);check_bounds();assert page.locator('.frb-popup-main').evaluate('(e)=>getComputedStyle(e).backgroundColor')!='rgb(255, 255, 255)';page.keyboard.press('Escape');page.locator('#readonly').check();open_at(1,1);assert page.locator('.frb-popup-toolbar').count()==0 and menu('行').is_disabled() and menu('コピー').is_enabled();assert page.evaluate('editor.getValue()')==old;assert not errors,errors
    print('PASS: viewport bounds, keyboard dismissal, outside click, dark mode, read-only, unchanged source');browser.close()
