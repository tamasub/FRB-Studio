"""Expected: the set owns Output; CV assets supply available behavior, not host branches."""
import json, os, sys, copy
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3];sys.path.insert(0,str(root))
from components.data_explorer.output_cv import resolve_outputs, CATALOG
catalog=json.loads(CATALOG.read_text(encoding='utf-8'))
ctx={'legacyTemplate':False,'tableAllowed':True,'valueAllowed':False,'rawOutputAllowed':True,'textFields':['title','url','body']}
assert [x['id'] for x in resolve_outputs(ctx)]==['markdown_table','tsv','article_link','article_body']
assert [x['id'] for x in resolve_outputs(dict(ctx,rawOutputAllowed=False))]==['markdown_table','tsv']
assert [x['id'] for x in resolve_outputs(dict(ctx,textFields=['title']))]==['markdown_table','tsv']
# Add a named CV pair without modifying set code or the runtime.
catalog=copy.deepcopy(catalog)
catalog['defs'].append({'def_type':'ExpressionDef','id':'output.value.extra','executor':'output.offer','output':{'id':'extra','caption':'タイトル一覧','kind':'template','template':'%title%'}})
catalog['pairs'].append({'condition':{'def_type':'WhereDef','id':'output.condition.article_body'},'value':{'def_type':'ExpressionDef','id':'output.value.extra'}})
assert resolve_outputs(ctx,catalog)[-1]['id']=='extra'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':850,'height':480});page.set_default_timeout(5000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body><div id="surface" class="frb-data-explorer"></div></body></html>')
    for f in ['components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/data_aggregation/aggregation_explorer.css']:
        page.add_style_tag(path=str(root/f))
    for f in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','wwwroot/js/ui/studio_smart_search_help.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js']:
        page.add_script_tag(path=str(root/f))
    page.expose_function('resolveOutput',lambda context:resolve_outputs(context,catalog))
    page.evaluate('''()=>{window.fields=['title','url','body'].map(field=>({field,caption:field,type:'text'}));window.rows=[{title:'記事A',url:'https://example.test/a',body:'本文A'},{title:'記事B',url:'https://example.test/b',body:'本文B'}];window.result=[];window.grid=new FRBWagamamaListSet.ListSet({}, {surface:document.querySelector('#surface'),features:{aggregation:false,columns:false,definitionPersistence:false},outputLabel:'選択結果を活用',outputRequest:(_e,_p,opts)=>window.resolveOutput(JSON.parse(opts.body))});grid.mountArray({fields,rows},r=>result.push(r),{defaultColumns:['title','url','body']});}''')
    assert not page.locator('.frb-agg-entry').count() and not page.evaluate('!!grid.aggregation')
    assert not page.locator('.frb-data-cols').is_visible()
    assert not page.get_by_role('button',name='選択結果を活用').is_enabled()
    page.get_by_role('button',name='全件選択').click()
    before=page.locator('.frb-data-list').bounding_box()
    page.get_by_role('button',name='出力方法').click()
    popup=page.locator('.frb-wls-output-popup');popup.get_by_role('button',name='タイトル一覧').wait_for()
    assert before==page.locator('.frb-data-list').bounding_box()
    popup.get_by_role('button',name='タイトル一覧').click()
    assert page.evaluate('result[0].text')=='記事A\n記事B'
    page.evaluate('''()=>{const surface=document.createElement('div');document.body.append(surface);window.off=new FRBWagamamaListSet.ListSet({}, {surface,features:{aggregation:false,output:false}});off.mountArray({fields,rows},null)}''')
    assert not page.evaluate('off.outputControl.group.getClientRects().length>0')
    assert not errors,errors
    browser.close()
print('PASS: existing CV pairs, data-dependent multiple output actions, new definition only, aggregation/output OFF, custom label, no grid reflow')
