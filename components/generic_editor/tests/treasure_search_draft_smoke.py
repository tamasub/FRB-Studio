"""Real DataExplorer + shared Smart Search in Chromium, without network dependencies."""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(root))
from components.data_explorer.output_cv import resolve_outputs
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1000,'height':800})
    page.set_default_timeout(3500)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    for name in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css']:
        page.add_style_tag(path=str(root/name))
    for name in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/name))
    page.expose_function("resolveOutput",resolve_outputs)
    page.evaluate('''async()=>{
      const fields=[{field:'title',caption:'タイトル',type:'string'},{field:'published_at',caption:'投稿日',type:'datetime'}];
      const rows=[{title:'新記事',published_at:'2026-12-05T12:00:00+09:00'},{title:'旧記事',published_at:'2026-11-01T12:00:00+09:00'}];
      const source={name:'Qiita記事一覧',output_template:'%title%',sort:{field:'published_at',direction:'desc'}};
      window.inserted=[];window.explorer=new FRBDataExplorer.DataExplorer({get:()=>({sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields})})},{outputRequest:(_e,_p,o)=>window.resolveOutput(JSON.parse(o.body))});
      await explorer.openTreasure(r=>inserted.push(r));await explorer.openTreasureSource(source);
    }''')
    search=page.get_by_role('textbox',name='超わがまま検索')
    popup=page.locator('.studio-smart-search-suggestions')
    msg=page.locator('.frb-data-message.error')
    insert=page.get_by_role('button',name='選択結果を挿入')
    page.locator('.frb-data-row').first.click()
    search.focus();search.press('/');popup.wait_for()
    popup.locator('.studio-smart-search-option').filter(has_text='投稿日').hover();page.keyboard.press('ArrowRight')
    page.wait_for_timeout(350)
    assert search.input_value()=='投稿日=',search.input_value()
    assert popup.is_visible() and not msg.count()
    assert page.evaluate('explorer.hits.length===2 && explorer.selected.size===1 && !explorer.valid')
    assert insert.is_disabled()
    popup.locator('.studio-smart-search-option').filter(has_text='2026-12-05').hover();page.keyboard.press('ArrowRight')
    page.wait_for_function('explorer.valid && explorer.hits.length===1')
    assert page.evaluate('explorer.hits[0].r.title')=='新記事' and not msg.count() and insert.is_enabled()
    print('PASS: ArrowRight field/value selection, no premature error, previous hits and selection retained')
    search.fill('投稿日=');page.wait_for_timeout(350);assert not msg.count() and insert.is_disabled()
    page.keyboard.press('Escape');search.press('Enter');msg.wait_for()
    assert '検索値を指定してください' in msg.inner_text()
    search.fill('');search.press('Enter');assert page.evaluate('explorer.valid && explorer.hits.length===2 && explorer.selected.size===1')
    search.fill('unknown=1');search.press('Enter');msg.wait_for();assert '検索項目が見つかりません' in msg.inner_text()
    search.fill('');search.press('Enter');assert insert.is_enabled()
    insert.click();page.wait_for_function('inserted.length===1');assert page.evaluate('inserted[0].text')=='新記事'
    assert not errors,errors
    print('PASS: explicit incomplete query and unknown field error, recover and insert selected result')
    browser.close()
