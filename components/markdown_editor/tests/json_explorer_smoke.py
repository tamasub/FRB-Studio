"""Browser regression: explicit file selection, nested JSON exploration, shared search and insert."""
from pathlib import Path
import json, os, re, tempfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(root/m[1]).read_text(encoding='utf-8')+'</style>',html)
def inline(m):
    asset=root/m[1]
    if not asset.exists() and asset.name=='mermaid.min.js':return '' # Optional unrelated asset in AI workspace ZIP
    return '<script>'+asset.read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
fixture={'title':'Studio改修管理','work_items':[{'id':'001','title':'Markdown Editor改修','status':'完了','score':12,'decision_log':[{'decision':'共通部品として実装する','approved':True}]},{'id':'002','title':'JSON探索機能','status':'検討中','score':3,'note':None}], 'empty':[], 'flag':False, 'mixed':[1,{'nested':'inside'},None]}
with tempfile.TemporaryDirectory() as td, sync_playwright() as p:
    f=Path(td)/'incident.json';f.write_text(json.dumps(fixture,ensure_ascii=False),encoding='utf-8');before=f.read_bytes()
    bad=Path(td)/'wrong.json';bad.write_text('{}',encoding='utf-8')
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda dialog:dialog.accept());page.set_content(html);page.set_default_timeout(5000)
    initial='---\ndatasource: '+json.dumps(str(f))+'\n---\n\n# JSON探索\n\n'
    def open_picker():
        page.evaluate('(text)=>{loadSample(text);editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()}',initial)
        page.keyboard.press('/');page.locator('.frb-slash-item').filter(has_text='データソースを探索').click()
        page.get_by_role('button',name='JSONファイルを選択').wait_for()
    def pick():
        page.locator('.frb-data-nav input[type=file]').set_input_files(str(f));page.locator('.frb-json-key').get_by_text('work_items',exact=True).wait_for()
    def choose(key):page.locator('.frb-json-key').get_by_text(key,exact=True).click()
    def array_search():page.get_by_role('button',name='超わがままサーチ・表取り込み').click()
    open_picker();page.locator('.frb-data-nav input[type=file]').set_input_files(str(bad));page.get_by_text('datasource と同名のJSONファイルを選択してください。').wait_for();pick()
    page.locator('.frb-json-key').get_by_text('work_items',exact=True).click();page.keyboard.press('ArrowLeft');page.locator('.frb-json-key').get_by_text('work_items',exact=True).wait_for();page.keyboard.press('ArrowRight');page.locator('.frb-json-key').get_by_text('[0]',exact=True).wait_for()
    print('PASS: explicit file selection, filename mismatch rejected, arrow-key traversal and return focus')
    array_search();q=page.get_by_role('textbox',name='超わがまま検索');q.fill('score>=10 status=完了');page.wait_for_function('explorer.hits.length===1');assert page.locator('.frb-json-result-header').inner_text().split()==['id','title','status']
    q.fill('status=');q.press('/');page.locator('.studio-smart-search-suggestions').wait_for();page.keyboard.press('Escape');q.fill('score>=10');page.wait_for_function('explorer.hits.length===1')
    page.get_by_role('button',name='全件選択',exact=True).click();page.get_by_role('button',name='表として挿入').click();actual=page.evaluate('editor.getValue()');model=json.loads(actual.split('```frb-table\n')[1].split('\n```')[0]);assert model['rows']==[['id','title','status'],['001','Markdown Editor改修','完了']],model
    page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==initial
    print('PASS: same search engine, numeric and field search, actual column header, editable table insertion and Undo')
    open_picker();pick();choose('work_items');array_search();q.fill('id==001');page.wait_for_function('explorer.hits.length===1');page.evaluate('explorer.completion.isOpen()') and q.press('Escape');q.press('ArrowDown');page.keyboard.press('ArrowRight');choose('decision_log');array_search();q.fill('approved=true');page.wait_for_function('explorer.hits.length===1');page.evaluate('explorer.completion.isOpen()') and q.press('Escape');q.press('ArrowDown');page.keyboard.press('ArrowRight');choose('decision');page.get_by_role('button',name='値として挿入').first.click();assert '共通部品として実装する' in page.evaluate('editor.getValue()')
    print('PASS: filtered row → nested array → second search → scalar insert')
    open_picker();pick();choose('mixed');array_search();q.fill('inside');page.wait_for_function('explorer.hits.length===1');page.evaluate('explorer.completion.isOpen()') and q.press('Escape');q.press('ArrowDown');page.keyboard.press('ArrowRight');page.get_by_role('button',name='JSON原文を挿入').click();assert '```json\n{\n  "nested": "inside"\n}\n```' in page.evaluate('editor.getValue()')
    open_picker();pick();choose('flag');page.get_by_role('button',name='値として挿入').first.click();assert page.evaluate('editor.getValue()').rstrip().endswith('false')
    assert f.read_bytes()==before;assert not errors,errors
    print('PASS: mixed array, JSON code block, Boolean value, original bytes unchanged, no browser errors')
    browser.close()
