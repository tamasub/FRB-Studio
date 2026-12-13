"""Real shared DataExplorer + Core; synthetic data, Chromium, no network."""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(root))
from components.data_explorer.output_cv import resolve_outputs
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1100,'height':740})
    page.set_default_timeout(3500)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html data-treasure-explore="true"><body></body></html>')
    for name in ['components/context_menu/context_menu.css','components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/name))
    for name in ['components/context_menu/context_menu.js','components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/name))
    page.expose_function('resolveOutput',resolve_outputs)
    page.evaluate('''async()=>{
      const fields=[{field:'country',caption:'国',width:120,type:'text'},{field:'service',caption:'サービス',width:85,type:'text'},{field:'city',caption:'都市',width:100,type:'text'},{field:'pv',caption:'閲覧数',width:92,type:'number'},{field:'eng',caption:'ENG秒',width:110,type:'number'},{field:'hidden',caption:'非表示',type:'text'}];
      const rows=Array.from({length:130},(_,i)=>({country:i<120?'Japan':'US',service:i%2?'A':'B',city:i%3?'X':'Y',pv:1,eng:2,hidden:'hidden'}));
      const source={name:'Fixture',output_template:'%country% %service%',sort:{field:'country',direction:'desc'}};
      window.original=JSON.stringify({rows,fields});window.fixture={rows,fields};window.inserted=[];
      window.explorer=new FRBDataExplorer.DataExplorer({get:()=>({sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields.slice(0,5)})})},{copyMode:true,outputRequest:(_e,_p,o)=>window.resolveOutput(JSON.parse(o.body))});
      await explorer.openTreasure(r=>inserted.push(r));window.source=source;
    }''')
    entry=page.get_by_role('button',name='超わがまま集計',exact=True)
    assert not entry.is_visible()
    page.get_by_role('button',name='Fixture').click();entry.wait_for()
    search=page.get_by_role('textbox',name='超わがまま検索')
    search.fill('国=Japan');search.press('Enter');page.wait_for_timeout(250)
    page.get_by_role('button',name='次へ ›').click()
    page.locator('.frb-data-row').first.click()
    entry.click()
    assert page.evaluate('explorer.rows[0].__frb_count')==120
    assert page.evaluate('explorer.rows[0].pv')==120
    assert page.get_by_role('button',name='非表示 ＋').is_visible()  # all scalar fields are candidates
    page.get_by_role('button',name='国 ＋',exact=True).click()
    page.get_by_role('button',name='サービス ＋',exact=True).click()
    assert page.evaluate('explorer.fields.map(f=>f.field)')==['country','service','__frb_count','pv','eng']
    assert page.evaluate('explorer.fields.map(f=>f.width)')==[120,85,80,92,110]
    assert page.locator('.frb-agg-group').first.locator('input').count()==0
    assert not page.get_by_role('button',name='国 ＋',exact=True).count()
    total=page.get_by_role('checkbox',name='合計行',exact=True)
    total.check()
    assert page.locator('.frb-agg-total').inner_text().split()==['合計','120','120','240']
    assert page.evaluate('explorer.rows.length===2 && explorer.hits.length===2 && explorer.selected.size===0')
    assert page.evaluate('explorer.aggregation.captureDefinition().show_total===true')
    total.uncheck()
    assert page.locator('.frb-agg-total').count()==0
    # Actual browser DnD: move second axis before the first.
    a=page.locator('.frb-agg-axis[data-field="service"]');b=page.locator('.frb-agg-axis[data-field="country"]')
    a.drag_to(b,target_position={'x':15,'y':3})
    assert page.evaluate('explorer.fields.map(f=>f.field).slice(0,2)')==['service','country']
    page.get_by_role('button',name='国 を削除').click()
    assert page.get_by_role('button',name='国 ＋',exact=True).is_visible()
    assert page.evaluate('explorer.fields[0].field')=='service'
    print('PASS: scope all filtered pages, candidate click/remove, real drag-and-drop, column metadata')
    # Search is now a RAW-scope filter, even when its fields are absent from the result.
    assert search.input_value().strip()=='国=Japan'
    assert page.locator('.frb-agg-summary').inner_text()=='集計母体：120 / 130 件'
    assert page.evaluate('explorer.searchSection.getBoundingClientRect().bottom <= explorer.aggregation.area.getBoundingClientRect().top')
    assert page.get_by_text('集計母体の抽出条件',exact=True).is_visible()
    assert page.evaluate('explorer.aggregation.navigation.getBoundingClientRect().bottom <= explorer.searchSection.getBoundingClientRect().top')
    def query(text, count):
        search.fill(text)
        page.wait_for_function('(q)=>explorer.valid && explorer.lastQuery===q',arg=text)
        assert page.evaluate('explorer.rows.reduce((n,r)=>n+r.__frb_count,0)')==count
        assert page.evaluate('explorer.aggregation.session.filteredCount')==count
    query('国=Japan 都市=X',80)
    assert page.evaluate('explorer.rows.every(r=>r.__frb_count===40 && r.pv===40 && r.eng===80)')
    assert page.locator('.frb-agg-summary').inner_text()=='集計母体：80 / 130 件'
    assert page.locator('.frb-data-controls span').inner_text()=='集計結果：2件　｜　0件選択'
    page.locator('.frb-data-row').first.click()
    page.locator('.frb-data-row').first.locator('.frb-json-drill').click()
    assert page.evaluate('explorer.rows===fixture.rows && explorer.hits.length===40 && explorer.hits.every(({r})=>r.country==="Japan" && r.city==="X")')
    assert search.input_value().startswith('国=Japan 都市=X サービス==')
    search.fill('国=Japan 都市=X');page.wait_for_function('explorer.valid && explorer.hits.length===80')
    search.fill('');page.wait_for_function('explorer.valid && explorer.hits.length===130')
    page.get_by_role('button',name='戻る',exact=True).click()
    assert search.input_value()=='国=Japan 都市=X' and page.evaluate('explorer.selected.size===1')
    query('閲覧数>1',0)  # raw PV=1, aggregate PV would be >1
    assert page.evaluate('explorer.rows.length')==0
    query('国=US',10)  # can broaden/change the incoming search condition
    query('',130)
    # Field completion uses raw schema; value completion uses the full raw scope.
    search.focus();search.press('/')
    popup=page.locator('.studio-smart-search-suggestions');popup.wait_for()
    assert popup.locator('.studio-smart-search-option').filter(has_text='都市').count()==1
    assert not popup.locator('.studio-smart-search-option').filter(has_text='件数').count()
    popup.locator('.studio-smart-search-option').filter(has_text='都市').click()
    page.wait_for_function('!explorer.valid')
    assert search.input_value()=='都市=' and popup.is_visible()
    assert not page.get_by_role('button',name='選択行の素データを掘る').count()
    assert page.get_by_role('button',name='表としてコピー').is_disabled()
    assert not page.locator('.frb-data-message.error').count()
    popup.locator('.studio-smart-search-option').filter(has_text='X').click()
    page.wait_for_function('explorer.valid && explorer.aggregation.session.filteredCount===86')
    # Selection is invalidated by a source-query change; a pending old row arrow is safe.
    page.locator('.frb-data-row').first.click()
    query('国=Japan',120)
    assert page.evaluate('explorer.selected.size')==0
    page.evaluate('''()=>{explorer.input.value='国=US';explorer.input.dispatchEvent(new Event('input',{bubbles:true}));explorer.list.querySelector('.frb-json-drill').click()}''')
    assert page.evaluate('!!explorer.aggregation.session && explorer.aggregation.session.filteredCount===10')
    query('国=Japan',120)
    print('PASS: raw fields and values, editable inherited query, numeric filter before SUM, empty results, invalid draft and stale row protection')
    # Sort descending, select second group via its rendered row, then drill via original index.
    page.get_by_role('button',name='サービス ソート').click();page.get_by_role('button',name='サービス ソート').click()
    target=page.locator('.frb-data-row').first
    expected=target.locator('span').nth(1).inner_text()
    target.click();page.locator('.frb-data-row').first.locator('.frb-json-drill').click()
    assert page.evaluate('explorer.rows===fixture.rows && explorer.hits.length===60')
    assert page.evaluate('explorer.hits.every(({r})=>r.service==='+repr(expected)+' && r.country==="Japan")')
    assert search.input_value()=='国=Japan サービス=='+expected
    entry.click();page.get_by_role('button',name='都市 ＋',exact=True).click()
    assert page.evaluate('explorer.rows.reduce((n,r)=>n+r.__frb_count,0)')==60
    query('国=US',10)  # can change direction freely
    query('都市=X',86)
    query('',130)
    page.locator('.frb-data-row').first.locator('.frb-json-drill').click()
    assert page.evaluate('explorer.rows===fixture.rows && explorer.hits.every(({r})=>r.city===explorer.hits[0].r.city)')
    assert search.input_value().startswith('都市==')
    search.fill('');page.wait_for_function('explorer.valid && explorer.hits.length===130')
    page.get_by_role('button',name='戻る',exact=True).click()
    page.get_by_role('button',name='戻る',exact=True).click()
    page.get_by_role('button',name='戻る',exact=True).click()
    assert page.evaluate('explorer.selected.size===1 && explorer.sort.desc')
    page.get_by_role('button',name='戻る',exact=True).click()
    assert search.input_value().strip()=='国=Japan' and page.evaluate('explorer.page===1 && explorer.selected.size===1')
    assert page.evaluate('JSON.stringify(fixture)===original')
    print('PASS: sorted row lineage, recursive raw drill, state restoration, original data unchanged')
    # Multi-row drill: the selected tuples must be OR-ed as complete groups,
    # preserving the parent OR expression. Clearing the new condition is unrestricted.
    entry.click();query('国==Japan OR 国==US',130);search.press('Escape')
    page.get_by_role('button',name='国 ＋',exact=True).click()
    page.get_by_role('button',name='サービス ＋',exact=True).click()
    page.locator('.frb-data-row').nth(0).click();page.locator('.frb-data-row').nth(3).click()
    expected_ids=page.evaluate('explorer.aggregation.session.result.drill([...explorer.selected]).map(r=>fixture.rows.indexOf(r))')
    page.locator('.frb-data-row').first.click(button='right');page.get_by_role('menuitem',name='選択行の素データを掘る').click()
    assert search.input_value().startswith('(国==Japan OR 国==US) (')
    assert page.evaluate('explorer.hits.map(({i})=>i).sort((a,b)=>a-b)')==expected_ids
    assert page.evaluate('explorer.rows===fixture.rows')
    search.fill('国===');page.wait_for_function('!explorer.valid')
    popup.wait_for();popup.locator('.studio-smart-search-option').filter(has_text='"US"').click()
    page.wait_for_function('explorer.valid && explorer.hits.length===10')
    assert search.input_value().strip()=='国==="US"'
    search.fill('');page.wait_for_function('explorer.valid && explorer.hits.length===130')
    page.get_by_role('button',name='戻る',exact=True).click()
    page.get_by_role('button',name='戻る',exact=True).click()
    assert search.input_value().strip()=='国=Japan' and page.evaluate('explorer.page===1 && explorer.selected.size===1')
    print('PASS: multi-row OR tuple selection, strict typed completion, full root restored and parent state retained')
    # Export aggregate as a table, no source template.
    entry.click();page.get_by_role('button',name='サービス ＋',exact=True).click()
    page.get_by_role('button',name='集計定義',exact=True).click()
    assert not page.locator('.frb-agg-layout').count()
    assert page.get_by_role('button',name='集計定義',exact=True).get_attribute('aria-expanded')=='false'
    assert page.get_by_role('button',name='集計定義を選択').is_visible()
    page.get_by_role('button',name='集計定義',exact=True).click()
    page.get_by_label('ENG秒（SUM）').uncheck()
    assert page.evaluate('explorer.fields.map(f=>f.field)')==['service','__frb_count','pv']
    page.locator('.frb-data-row').first.click()
    page.get_by_role('button',name='表としてコピー').click();page.wait_for_function('inserted.length>0')
    assert page.evaluate('inserted[0].kind')=='table'
    assert page.evaluate('inserted[0].fields.map(f=>f.field)')==['service','__frb_count','pv']
    assert not errors,errors
    print('PASS: metric toggle, collapse/expand, existing table output, no browser errors')
    browser.close()
