"""Selection changes must not rebuild shared grid rows or lose selection/output."""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(root))
from components.data_explorer.output_cv import resolve_outputs
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1200,'height':800})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body><section class="frb-airgrid-window frb-data-explorer" style="width:650px;height:520px"><div class="frb-airgrid-content"><div id="surface" class="frb-airgrid-search-body"></div></div></section></body></html>')
    for name in ['components/generic_editor/editor.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css']:
        page.add_style_tag(path=str(root/name))
    for name in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/name))
    page.expose_function("resolveOutput",resolve_outputs)
    page.evaluate('''()=>{const body='## 本文 **長文データ** '.repeat(400);window.rows=Array.from({length:141},(_,i)=>({id:i,title:'記事 '+i,published_at:i<5?'2026-12-01T00:30:00+09:00':'2026-11-30T23:30:00+09:00',body,body_markdown:body,raw_data:JSON.stringify({body,rendered_body:body})}));window.fields=Object.keys(rows[0]).map(field=>({field,caption:field,type:field==='id'?'number':field==='published_at'?'datetime':'text'}));window.results=[];window.refreshes=0;window.grid=new FRBDataExplorer.DataExplorer({}, {surface:document.getElementById('surface'),outputRequest:(_e,_p,o)=>window.resolveOutput(JSON.parse(o.body)),onRefresh:()=>refreshes++});grid.mountArray({rows,fields},r=>results.push(r),{type:'sqlite',defaultColumns:['body']});}''')
    def check(action,selected,checked):
        r=page.evaluate('''action=>{const g=window.activeGrid||grid,l=g.list,rows=[...l.querySelectorAll('.frb-data-row')],head=l.firstChild,pager=g.pager.firstChild;let sx=l.scrollLeft,sy=l.scrollTop;const start=performance.now();if(action==='row')rows[0].click();else if(action==='all')g.panel.querySelector('.frb-data-controls button').click();else g.panel.querySelector('.frb-data-controls > button:nth-of-type(2)').click();const elapsed=performance.now()-start;const now=[...l.querySelectorAll('.frb-data-row')];return {elapsed,stable:rows.every((r,i)=>r===now[i])&&head===l.firstChild&&pager===g.pager.firstChild,scroll:sx===l.scrollLeft&&sy===l.scrollTop,selected:g.selected.size,checked:rows.filter(r=>r.getAttribute('aria-pressed')==='true'&&r.querySelector('.frb-data-check').textContent==='✓').length}}''',action)
        assert r['stable'] and r['scroll'] and r['selected']==selected and r['checked']==checked,r
        print('PASS',action,r,flush=True)
    for args in [('row',1,1),('row',0,0),('all',141,100),('clear',0,0)]:check(*args)
    page.locator('.frb-data-row').first.focus();page.keyboard.press('Space');assert page.evaluate('grid.selected.size')==1
    page.evaluate('grid.finish("value")');assert page.evaluate('results[0].rows[0].body===rows[0].body')
    page.evaluate('''async()=>{const source={name:'記事',output_template:'%body%'};window.activeGrid=new FRBDataExplorer.DataExplorer({get:()=>({sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields.slice(0,3)})})},{outputRequest:(_e,_p,o)=>window.resolveOutput(JSON.parse(o.body))});await activeGrid.openTreasure(r=>results.push(r));await activeGrid.openTreasureSource(source);}''')
    for args in [('row',1,1),('all',141,100),('clear',0,0)]:check(*args)
    d=page.locator('.frb-treasure-explorer');d.locator('.frb-data-row').first.click();d.get_by_role('button',name='次へ ›').click();d.locator('.frb-data-row').first.click();assert page.evaluate('activeGrid.selected.size')==2
    q=d.get_by_role('textbox',name='超わがまま検索');q.fill('published_at=202612');q.press('Enter');assert page.evaluate('activeGrid.hits.length===5&&activeGrid.selected.size===2')
    d.get_by_role('button',name='選択結果を挿入').click();page.wait_for_function('results.length===2');assert page.evaluate('results[1].text===rows[0].body+"\\n"+rows[100].body')
    assert not errors,errors
    print('PASS keyboard, cross-page selection, date search, original value/template output',flush=True)
    browser.close()
