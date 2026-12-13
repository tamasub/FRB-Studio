"""Shared list UI: exact toolbar, multiline resize, selection modes and evidence."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1150,'height':820});page.set_default_timeout(4000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/f))
    page.evaluate('''async()=>{window.fields=[{field:'title',caption:'タイトル',type:'text'},{field:'country',caption:'国',type:'text'},{field:'pv',caption:'PV',type:'number'}];window.rows=[{title:'One',country:'Japan',pv:100},{title:'Two',country:'US',pv:200}];window.source={name:'sample',output_template:'%title%'};window.setup=async mode=>{if(window.grid){grid.close(false);grid.dialog.remove();grid.searchObserver?.disconnect();grid.completion.destroy();}window.grid=new FRBWagamamaListSet.ListSet({get:()=>({sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields.slice(0,1)})})},{selectionMode:mode});await grid.openTreasure(()=>{});await grid.openTreasureSource(source);};await setup('multiple');}''')
    assert page.evaluate('FRBWagamamaListSet.ListSet===FRBDataExplorer.DataExplorer')
    assert page.locator('.frb-wls-search-tools > :is(button,select)').all_text_contents()==['Σ','＋','▼','?']
    q=page.get_by_role('textbox',name='超わがまま検索');assert q.evaluate('e=>e.tagName')=='TEXTAREA';assert q.bounding_box()['height']==26
    q.fill('国=Japan');page.evaluate('grid.completion.close()');q.press('End');q.press('Shift+Enter');q.press_sequentially('One');page.evaluate('grid.completion.close()');q.press('Enter');page.wait_for_function('grid.valid && grid.hits.length===1')
    assert '\n' in q.input_value();assert page.evaluate('grid.visibleFields.map(f=>f.field)')==['title','country']
    q.fill('Japan');q.press('Enter');assert page.evaluate('grid.visibleFields.map(f=>f.field)')==['title','country']
    q.fill('');q.press('Enter');assert page.evaluate('grid.visibleFields.map(f=>f.field)')==['title']
    # Actual native textarea height drag, then verify tool placement relative to scrollbar.
    q.fill('One\nOR Two\nOR One\nOR Two\nOR One\nOR Two\nOR One');page.evaluate('grid.completion.close()');box=q.bounding_box();page.mouse.move(box['x']+box['width']-4,box['y']+box['height']-4);page.mouse.down();page.mouse.move(box['x']+box['width']-4,box['y']+box['height']+40,steps=6);page.mouse.up();assert q.bounding_box()['height']>26
    assert q.evaluate('e=>e.scrollHeight>e.clientHeight')
    assert page.evaluate('Math.abs(parseFloat(grid.searchBox.style.getPropertyValue("--wls-scrollbar"))-(grid.input.offsetWidth-grid.input.clientWidth))<1')
    q.fill('');q.press('Enter');page.locator('.frb-data-row').first.click();page.locator('.frb-data-row').nth(1).click();assert page.evaluate('grid.selected.size')==2;assert page.locator('.frb-data-check').first.evaluate('e=>getComputedStyle(e).borderRadius')=='50%'
    page.get_by_role('button',name='超わがまま集計').click();assert page.locator('.frb-wls-search-tools > :is(button,select)').all_text_contents()==['Σ','＋','▼','?'];assert page.get_by_role('button',name='超わがまま集計').is_disabled();assert page.evaluate('grid.aggregation.session.metricKeys')==[None,'pv'];page.get_by_role('button',name='国 ＋').click();page.locator('.frb-data-row').first.click();page.locator('.frb-data-row').first.locator('.frb-json-drill').click();assert page.evaluate('grid.visibleFields.map(f=>f.field)')==['title','country','pv']
    page.evaluate("setup('single')");assert not page.locator('.frb-data-check').count();assert not page.get_by_role('button',name='全件選択').is_visible();page.locator('.frb-data-row').first.click();page.locator('.frb-data-row').nth(1).click();assert page.evaluate('[...grid.selected]')==[1]
    page.evaluate("setup('none')");assert not page.locator('.frb-data-check').count();page.locator('.frb-data-row').first.click();assert page.evaluate('grid.selected.size')==0
    assert not errors,errors
    print('PASS toolbar order, multiline resize, search evidence, aggregate drill evidence, automatic metrics, selection modes')
    browser.close()
