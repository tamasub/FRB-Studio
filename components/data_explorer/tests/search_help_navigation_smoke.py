"""Shared Explorer search help + navigation in Chromium (adapter fixture)."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':900});page.set_default_timeout(4000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','components/data_source/data_source.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js','components/keyboarder_ex_web/airgrid.js']:
        page.add_script_tag(path=str(root/f))
    page.evaluate('''async()=>{
      const fields=[{field:'value',caption:'Value',type:'text'}], rows=[{value:'x'},{value:''},{value:null},{value:0},{value:false}];
      const source={id:'s',name:'sample.db',type:'sqlite_table'},other={id:'o',name:'other.db',type:'sqlite_table'};
      window.adapter={sources:async()=>[source,other],collections:async()=>[{id:'alpha',label:'alpha'},{id:'beta',label:'beta'},{id:'betamax',label:'betamax'}],snapshot:async()=>({rows,fields,visibleFields:fields}),resolve:async()=>source};
      window.explorer=new FRBDataExplorer.DataExplorer({get:()=>adapter});await explorer.openTreasure(()=>{});
    }''')
    source=page.get_by_role('textbox',name='データ探索先を検索');source.fill('sample');source.press('Enter')
    tables=page.get_by_role('textbox',name='テーブル一覧を検索');tables.wait_for();tables.fill('BETA');tables.press('ArrowDown');page.keyboard.press('ArrowDown');page.keyboard.press('Enter')
    search=page.get_by_role('textbox',name='超わがまま検索');search.wait_for();search.fill('value!=""');search.press('Enter');assert page.evaluate('explorer.hits.length')==3
    help_button=page.get_by_role('button',name='超わがままサーチの検索構文ヘルプ');help_button.click();help=page.get_by_role('dialog',name='超わがままサーチ — 構文ヘルプ');help.wait_for();assert 'A!=""' in help.inner_text();assert help.locator('table').count()==5
    page.keyboard.press('Escape');assert not help.is_visible();assert search.input_value()=='value!=""';assert page.evaluate('explorer.hits.length')==3
    page.get_by_role('button',name='‹ 宝箱へ').click();tables.wait_for();assert tables.input_value()=='BETA';assert page.evaluate('document.activeElement.dataset.navKey')=='betamax'
    tables.fill('none');assert page.get_by_text('候補なし',exact=True).is_visible();tables.fill('');assert page.locator('.frb-data-choices button').count()==3
    page.get_by_role('button',name='‹ 戻る').click();source.wait_for();assert source.input_value()=='sample'
    print('PASS: Treasure source/table search, keyboard selection, restore, help and presence search')
    page.evaluate('''()=>{explorer.close(false);window.air=new FRBAirGrid({registry:{},adapter,descriptor:{type:'sqlite',direct:true,path:'sample.db'},origin:{left:20,right:20,top:20,bottom:20},onInsert:()=>{},onClose:()=>air.destroy()});air.open();}''')
    frame=page.locator('.frb-airgrid-window').first;table=frame.get_by_role('textbox',name='この階層を検索');table.wait_for();table.fill('beta');table.press('Enter')
    grid=page.locator('.frb-airgrid-window').nth(1);q=grid.get_by_role('textbox',name='超わがまま検索');q.wait_for();q.fill('value!=""');q.press('Enter');assert page.evaluate('air.frames[1].grid.hits.length')==3
    grid.get_by_role('button',name='超わがままサーチの検索構文ヘルプ').click();h=grid.get_by_role('dialog',name='超わがままサーチ — 構文ヘルプ');h.wait_for();assert 'A!=""' in h.inner_text();page.keyboard.press('Escape');assert not h.is_visible();assert page.locator('.frb-airgrid-window').count()==2
    assert not errors,errors
    print('PASS: Quick Dive existing table search, shared help, presence search and Escape')
    browser.close()
