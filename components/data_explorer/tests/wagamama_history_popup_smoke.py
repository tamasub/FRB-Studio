"""Actual click/keyboard regression for history menus in modal, fallback and separate browser window.
Qt/Windows native event handling itself requires Windows acceptance.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1050,'height':760});page.set_default_timeout(4000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_source/data_source.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js','components/keyboarder_ex_web/airgrid.js']:
        page.add_script_tag(path=str(root/f))
    page.evaluate('''async()=>{
      window.historyName='市区町村!=Akashi';window.longName='長い日本語の検索条件を表示する履歴の名称'.repeat(5);
      const fields=[{field:'city',caption:'市区町村',type:'text'},{field:'pv',caption:'閲覧数',type:'number'}],rows=[{city:'Akashi',pv:1},{city:'Kobe',pv:2}];
      const snap={rows,fields,visibleFields:fields},source={name:'sample',type:'sqlite_table',table:'analytics',output_template:'%city%'};
      window.adapter={sources:async()=>[source],snapshot:async()=>snap,resolve:async()=>source,collections:async()=>[{id:'analytics',label:'analytics'}],request:async()=>({search:[{name:historyName,query:historyName},{name:longName,query:'市区町村=Akashi'}],aggregate:[{name:'サービス別',dimensions:['city'],metrics:[{operator:'count',as:'__frb_count'}],formats:{}}]})};
      window.explorer=new FRBWagamamaListSet.ListSet({get:()=>adapter});await explorer.openTreasure(()=>{});await explorer.openTreasureSource(source);
      window.startAir=native=>{window.air=new FRBAirGrid({registry:{},adapter,descriptor:{type:'sqlite',direct:true,path:'sample.db'},origin:{left:20,right:20,top:20,bottom:20},onInsert:()=>{},onClose:()=>air.destroy()});air.native=native;air.open();};
    }''')
    def check(grid,host_page):
        q=grid.get_by_role('textbox',name='超わがまま検索');q.wait_for()
        trigger=grid.get_by_role('button',name='検索履歴を選択');trigger.click()
        popup=grid.locator('.frb-wls-history-popup');popup.wait_for()
        item=popup.get_by_role('button',name='市区町村!=Akashi',exact=True);item.wait_for()
        # Both names visible within the window. The menu is not the narrow trigger.
        assert popup.locator('[data-kex-item]').count()==2
        assert popup.locator('.frb-history-delete').count()==2
        assert popup.bounding_box()['width']>=240
        assert popup.evaluate('e=>{const a=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect(),d=e.ownerDocument.documentElement;return a.left>=Math.max(0,b.left)&&a.right<=Math.min(d.clientWidth,b.right)&&a.top>=Math.max(0,b.top)&&a.bottom<=Math.min(d.clientHeight,b.bottom)}')
        assert popup.evaluate('e=>e.ownerDocument.elementFromPoint(e.getBoundingClientRect().left+10,e.getBoundingClientRect().top+10)?.closest(".frb-wls-history-popup")===e')
        host_page.keyboard.press('Escape');assert not popup.count();assert q.is_visible()
        trigger.focus();trigger.press('ArrowDown');host_page.keyboard.press('ArrowDown');host_page.keyboard.press('Enter');assert q.input_value()=='市区町村=Akashi';assert not popup.count()
        trigger.click();item.click();assert q.input_value()=='市区町村!=Akashi';assert grid.locator('.frb-data-row').count()==1;assert 'Kobe' in grid.locator('.frb-data-row').inner_text();assert not popup.count()
        grid.get_by_role('button',name='超わがまま集計',exact=True).click()
        agg=grid.get_by_role('button',name='集計定義を選択');agg.click();popup.get_by_role('button',name='サービス別',exact=True).click()
        assert not popup.count();assert grid.locator('.frb-agg-axis-label').inner_text()==('1. city' if grid.get_by_role('button',name='項目名表示切替').count() else '1. 市区町村');assert q.input_value()=='市区町村!=Akashi';assert 'Kobe' in grid.locator('.frb-data-row').inner_text()
        agg.click();host_page.keyboard.press('Escape');assert not popup.count();assert agg.is_visible()
        grid.get_by_role('button',name='戻る',exact=True).click();assert q.is_visible()
    check(page.locator('dialog.frb-treasure-explorer'),page);print('PASS modal Treasure: geometry, actual selection, keyboard and aggregate history')
    # Actual click on trailing delete, without applying the saved definition.
    page.evaluate('''()=>{const g=explorer;const stored={search:g.searchDefinitions.items.slice(),aggregate:g.definitionItems.slice()};window.deletions=[];g.definitionRequest=async(route,params,opts)=>{const body=JSON.parse(opts.body);deletions.push({route,params,body});stored[body.kind]=stored[body.kind].filter(v=>v.name!==body.name);return stored;};}''')
    grid=page.locator('dialog.frb-treasure-explorer');q=grid.get_by_role('textbox',name='超わがまま検索');before=q.input_value()
    grid.get_by_role('button',name='検索履歴を選択').click();popup=grid.locator('.frb-wls-history-popup');popup.get_by_role('button',name='市区町村!=Akashi を削除',exact=True).click()
    popup.locator('[data-kex-item]').first.wait_for();assert popup.locator('[data-kex-item]').count()==1;assert q.input_value()==before;assert popup.is_visible();page.keyboard.press('Escape')
    grid.get_by_role('button',name='超わがまま集計',exact=True).click();grid.get_by_role('button',name='集計定義を選択').click();popup.get_by_role('button',name='サービス別 を削除',exact=True).click();popup.locator('.frb-wls-history-empty').wait_for();assert popup.is_visible()
    assert page.evaluate('deletions.map(d=>d.body.kind)')==['search','aggregate'];assert q.input_value()==before;page.keyboard.press('Escape')
    print('PASS history delete: search and aggregate only, open popup and unchanged current search')
    page.evaluate('explorer.close(false);startAir(false)');page.get_by_role('button',name='analytics').click()
    check(page.locator('.frb-airgrid-window').last,page);assert page.locator('.frb-airgrid-window').count()==2;print('PASS fallback Quick Dive: menus remain within the frame')
    page.evaluate('air.destroy()')
    with page.expect_popup() as first:
        page.evaluate('startAir(true)')
    parent=first.value;parent.on('pageerror',lambda e:errors.append(str(e)))
    with parent.expect_popup() as second:
        parent.get_by_role('button',name='analytics').click()
    child=second.value;child.on('pageerror',lambda e:errors.append(str(e)))
    check(child.locator('.frb-airgrid-window'),child)
    assert not child.is_closed() and not parent.is_closed();assert page.evaluate('air.frames.length')==2
    print('PASS separate browser windows: history clicks and Escape preserve both Quick Dive frames')
    assert not errors,errors
    browser.close()
