"""Standalone grid and two real Wagamama hosts: same copy path and width contract."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    ctx=browser.new_context()
    page=ctx.new_page();page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body><div id="a"></div><div id="b"></div><input id="outside" value="original"></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','components/markdown_core/markdown_core.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','components/grid/grid.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/f))
    page.evaluate('''()=>{window.fields=[{field:'name',caption:'名称',type:'text'},{field:'n',caption:'数値',type:'number'}];window.rows=[{name:'一行目',n:1000},{name:'二行目',n:2}];window.hosts=[];for(const id of ['a','b']){const surface=document.getElementById(id);surface.classList.add('frb-data-explorer');const explorer=new FRBWagamamaListSet.ListSet({}, {surface});explorer.mountArray({fields,rows},null);hosts.push(explorer);} }''')
    page.evaluate('window.copied=null; FRBMarkdownCore.copyText=async (text,doc)=>{window.copied=text;return true;}')
    for host in ['#a','#b']:
        grid=page.locator(host+' .frb-grid')
        grid.locator('.frb-data-row').first.click();grid.locator('.frb-data-row').first.press('Control+c');page.wait_for_function("window.copied==='一行目\\t1000'")
        # Ctrl+click selects cells without changing row selection.
        grid.locator('.frb-data-row').nth(1).locator('[data-grid-column=n]').click(modifiers=['Control']);page.keyboard.press('Control+c');page.wait_for_function("window.copied==='2'")
        page.locator(host).get_by_role('button',name='全件選択',exact=True).click();page.keyboard.press('Control+c');page.wait_for_function("window.copied?.replace(/\\r/g,'')==='一行目\\t1000\\n二行目\\t2'")
        assert grid.locator('.frb-data-row').first.evaluate('e=>e.getBoundingClientRect().height')==24
    print('PASS keyboard to shared clipboard port: same Grid implementation in two Wagamama hosts; row, cell, all rows, numeric raw values',flush=True)
    page.evaluate('window.copied=null');page.locator('#outside').focus();page.locator('#outside').select_text();page.keyboard.press('Control+c');assert page.evaluate('window.copied===null')
    assert page.evaluate("FRBGrid.formats.tsv([['a\\tb','x\\ny','a\\\"b',null]])")=='"a\tb"\t"x\ny"\t"a""b"\t'
    print('PASS native text copy not intercepted; TSV escaping',flush=True)
    # Standalone grid calls storage on drag; no Wagamama or ViewDef implementation needed.
    page.evaluate('''()=>{const root=document.createElement('div');root.id='standalone';document.body.prepend(root);window.stored={width:100};window.calls=[];window.standalone=new FRBGrid.Grid(root);window.port={restore:columns=>columns.map(c=>({...c,width:stored.width})),saveWidth:(id,width)=>{calls.push([id,width]);stored.width=width;}};window.drawStandalone=enabled=>{const columns=standalone.restoreColumns(port,[{id:'x',caption:'X',width:50,resize:{min:50,max:300}}]);standalone.render({columns,rows:[{id:'r',values:{x:'abc'}}],selected:new Set(),selectionMode:'multiple',columnWidthPersistence:enabled,saveWidth:enabled?port.saveWidth:undefined});};drawStandalone(true);}''')
    def drag(dx):
        grip=page.locator('#standalone').get_by_label('X 列幅変更');grip.scroll_into_view_if_needed();r=grip.bounding_box();x=r['x']+2;y=r['y']+5;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y,steps=6);page.mouse.up()
    drag(40);assert page.evaluate('stored.width')==140;assert page.evaluate('calls')==[['x',140]]
    page.evaluate('drawStandalone(true)');assert page.locator('#standalone').get_by_label('X 列幅変更').evaluate('e=>e.parentElement.getBoundingClientRect().width')==140
    page.evaluate('drawStandalone(false)');drag(20);assert page.evaluate('calls.length')==1
    assert page.evaluate('''()=>{try{standalone.render({columnWidthPersistence:true});return false;}catch(e){return e.message.includes('storage');}}''')
    assert not errors,errors
    print('PASS standalone drag, storage invocation once, restore, explicit disabled, missing storage rejected',flush=True)
    browser.close()
