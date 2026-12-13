"""Shared search and independent choice UI, including saved query restoration."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1100,'height':800});page.set_default_timeout(4000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body><div id="generic" class="frb-search-section"><input id="anchor"></div></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_source/data_source.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/f))
    page.evaluate('''async()=>{
      const fields=[{field:'category',type:'text'},{field:'repo',type:'text'}],rows=[{category:'implementation',repo:'A'},{category:'test',repo:'A'},{category:'data',repo:'B'}];
      const source={name:'sample',type:'sqlite_table',table:'sample'},saved={search:[],aggregate:[]};
      window.adapter={sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields}),request:async(route,params,opts)=>{if(opts?.body){let b=JSON.parse(opts.body);saved.search=[b.definition];}return saved;}};
      window.grid=new FRBWagamamaListSet.ListSet({get:()=>adapter});await grid.openTreasure(()=>{});await grid.openTreasureSource(source);
    }''')
    q=page.get_by_role('textbox',name='超わがまま検索');q.fill('category=');
    popup=page.locator('.studio-smart-search-suggestions:visible');popup.wait_for()
    # First label click must toggle, not close. Both keyboard focus routes work.
    popup.get_by_text('implementation',exact=True).click()
    assert popup.is_visible() and popup.get_by_role('checkbox',name='implementation を複数選択').is_checked()
    assert popup.get_by_text('implementation',exact=True).evaluate("el=>getComputedStyle(el).textAlign")=='left'
    q.press('ArrowDown');q.press('Space')
    assert popup.get_by_role('checkbox',name='test を複数選択').is_checked()
    popup.get_by_role('button',name='複数選択を確定').click();assert q.input_value()=='category=implementation,test',q.input_value()
    q.press('Enter');page.wait_for_function('grid.valid && grid.hits.length===2')
    # Existing save/restore contract: exact query is the only stored selection state.
    page.evaluate('grid.searchDefinitions.load([{name:"実装・テスト",query:grid.input.value}])')
    q.fill('');page.evaluate('grid.completion.close()');q.press('Enter')
    page.get_by_role('button',name='検索履歴を選択').click();page.get_by_role('button',name='実装・テスト',exact=True).click();assert q.input_value()=='category=implementation,test'
    q.focus();q.press('End');q.press('/');popup.wait_for()
    assert popup.get_by_role('checkbox',name='implementation を複数選択').is_checked();assert popup.get_by_role('checkbox',name='test を複数選択').is_checked()
    popup.get_by_role('checkbox',name='test を複数選択').click();popup.get_by_role('button',name='複数選択を確定').click();assert q.input_value()=='category=implementation'
    page.evaluate('grid.close(false)');
    # No search engine or field metadata required by generic choice mode.
    page.evaluate('''()=>{window.answer=null;window.combo=StudioSmartSearchEditor.setup({input:document.querySelector('#anchor'),section:document.querySelector('#generic'),popupId:'genericChoices',getChoices:()=>['one','two','three'],multiple:true,getSelectedValues:()=>['one'],onChoose:v=>window.answer=v});combo.showChoices();}''')
    popup=page.locator('#genericChoices');assert popup.get_by_role('checkbox',name='one を複数選択').is_checked()
    candidate_filter=popup.get_by_role('textbox',name='補完候補を絞り込む')
    candidate_filter.press('ArrowDown');candidate_filter.press('Space')
    assert popup.get_by_role('checkbox',name='two を複数選択').is_checked()
    candidate_filter.press('Shift+Space');assert candidate_filter.input_value()==' '
    candidate_filter.fill('');candidate_filter.press('Enter');assert page.evaluate('answer')==['one','two']
    assert not errors,errors
    print('PASS common multi-choice, saved query re-edit, generic array callback')
    browser.close()
