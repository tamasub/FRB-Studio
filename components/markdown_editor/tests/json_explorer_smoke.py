"""AirGrid: real local read-only host + Chromium; no native file picker."""
from pathlib import Path
import json, os, re, tempfile, sqlite3, threading, sys, urllib.request, urllib.parse, urllib.error
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root.parent/'data_source'))
from local_host import Host
html=(root/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(root/m[1]).read_text(encoding='utf-8')+'</style>',html)
def inline(m):
    asset=root/m[1]
    if not asset.exists() and asset.name=='mermaid.min.js':return ''
    return '<script>'+asset.read_text(encoding='utf-8').replace('</script','<\\/script>')+'</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
fixture={'title':'Studio改修管理','work_items':[{'id':'001','title':'Markdown Editor改修','status':'完了','score':12,'decision_log':[{'decision':'共通部品として実装する','approved':True},{'decision':'保留','approved':False}]},{'id':'002','title':'JSON探索機能','status':'検討中','score':3,'note':None}], 'empty':[], 'flag':False, 'mixed':[1,{'nested':'inside'},None]}
with tempfile.TemporaryDirectory() as td, sync_playwright() as p:
    f=Path(td)/'incident.json';f.write_text(json.dumps(fixture,ensure_ascii=False),encoding='utf-8');before=f.read_bytes()
    (Path(td)/'wrong.json').write_text('{}');(Path(td)/'other').mkdir();(Path(td)/'other'/'incident.json').write_text('{"wrong":true}');db=Path(td)/'test.db';sqlite3.connect(db).close()
    with Host(db) as host:
      th=threading.Thread(target=host.serve_forever,daemon=True);th.start()
      def request(endpoint,params):
        req=urllib.request.Request(f'http://127.0.0.1:{host.server_port}/api/'+endpoint+'?'+urllib.parse.urlencode(params),headers={'X-FRB-Session':host.token})
        return json.loads(urllib.request.urlopen(req).read())
      try:
        try:request('json/read',{'id':str(f)});raise AssertionError('raw path accepted')
        except urllib.error.HTTPError as e:assert e.code==400
        assert request('json/resolve',{'path':'incident.json'})['root']==fixture
        assert request('json/resolve',{'path':'other/incident.json'})['root']=={'wrong':True}
        for invalid in ('missing.json','../missing.json',str(Path(td).parent/'outside.json')):
            try:request('json/resolve',{'path':invalid});raise AssertionError('invalid path accepted')
            except urllib.error.HTTPError as e:assert e.code==400
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1800,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.expose_function('hostRequest',request);page.set_content(html);page.set_default_timeout(6000)
        page.evaluate("()=>{dataRegistry.get('sqlite').request=(endpoint,params={})=>window.hostRequest(endpoint,params)}")
        initial='---\ndatasource: '+json.dumps('incident.json')+'\n---\n\n# JSON探索\n\n'
        frames=page.locator('.frb-airgrid-window')
        def choose(frame,key):frame.locator('.frb-json-key').get_by_text(key,exact=True).click()
        def start():
            page.evaluate('(text)=>{loadSample(text);editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()}',initial)
            page.keyboard.press('/');button=page.locator('.frb-popup-item').filter(has_text='データソースを探索');anchor=button.bounding_box();button.click()
            frames.first.locator('.frb-json-key').get_by_text('work_items',exact=True).wait_for();assert frames.count()==1 and not page.locator('input[type=file]').count();box=frames.first.bounding_box();assert abs(box['x']-min(anchor['x']+anchor['width']+8,1800-box['width']-8))<=2,(box,anchor)
        def grid():choose(frames.nth(0),'work_items');g=frames.nth(1);g.get_by_role('textbox',name='超わがまま検索').wait_for();return g
        # Source selection is an explicit property edit, never part of exploration.
        page.evaluate('(text)=>{loadSample(text);editor.blur()}',initial)
        page.locator('.frb-doc-property').filter(has_text='datasource').hover();page.get_by_role('button',name='JSONデータソースを選択').click()
        chooser=page.locator('.frb-kex-popup');chooser.locator('.frb-kex-list button').first.click();chooser.get_by_role('button',name='wrong.json',exact=True).click()
        page.wait_for_function("editor.getValue().includes('wrong.json')");assert not chooser.count() and not frames.count();assert page.evaluate('FRBDocumentProperties.source(editor.getValue()).path').endswith('wrong.json')
        page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==initial
        print('PASS: property datasource chooser, capability path, explicit selection and Undo',flush=True)
        start();g=grid();assert frames.first.bounding_box()['width']>=320 and frames.first.bounding_box()['height']>=280;assert g.bounding_box()['width']<=650 and 440<=g.bounding_box()['height']<=560;assert not g.locator('.frb-data-pager').is_visible();assert not page.get_by_text('超わがままサーチ・表取り込み',exact=True).count();assert g.locator('.frb-json-result-header').inner_text().split()==['id','title','status','score','decision_log','note'];assert frames.count()==2
        q=g.get_by_role('textbox',name='超わがまま検索');q.fill('score>=10 status=完了');g.get_by_text('1 / 2件ヒット',exact=False).wait_for();q.fill('status=');q.press('/');page.locator('.studio-smart-search-suggestions:visible').wait_for();q.press('Escape');q.fill('score>=10');g.get_by_text('1 / 2件ヒット',exact=False).wait_for()
        g.get_by_role('button',name='全件選択',exact=True).click();g.get_by_role('button',name='表として挿入').click();model=json.loads(page.evaluate('editor.getValue()').split('```frb-table\n')[1].split('\n```')[0]);assert model['rows']==[['id','title','status'],['001','Markdown Editor改修','完了']],model
        page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==initial;assert frames.count()==0
        print('PASS: direct datasource, no native dialog, automatic Array grid, all columns, search/completion, table insertion and Undo',flush=True)
        start();g=grid();q=g.get_by_role('textbox',name='超わがまま検索');q.fill('id==001');g.get_by_text('1 / 2件ヒット',exact=False).wait_for();g.get_by_role('button',name='全件選択',exact=True).click();parent_pos=g.bounding_box();cell=g.locator('[data-field=decision_log]');cell.click();child=frames.nth(2);cq=child.get_by_role('textbox',name='超わがまま検索');cq.wait_for();assert g.bounding_box()==parent_pos and q.input_value()=='id==001';assert '1件選択' in g.locator('.frb-data-controls').inner_text();cq.fill('approved=true');child.get_by_text('1 / 2件ヒット',exact=False).wait_for();cq.press('Escape');
        if frames.count()==3:cq.press('Escape') # first Escape closes active search completion
        assert frames.count()==2 and q.input_value()=='id==001' and g.bounding_box()==parent_pos;assert cell.evaluate('(e)=>e===e.ownerDocument.activeElement');cell.click();child=frames.nth(2);cq=child.get_by_role('textbox',name='超わがまま検索');cq.fill('approved=true');child.get_by_text('1 / 2件ヒット',exact=False).wait_for();cq.press('Escape');child.get_by_role('button',name='全件選択').click();child.locator('.frb-data-col-items label').filter(has_text='approved').click();child.get_by_role('button',name='値として挿入',exact=True).last.click();assert '共通部品として実装する' in page.evaluate('editor.getValue()')
        print('PASS: nested cell cascade, independent searches, parent position/query/selection retained, Escape return focus, scalar insert',flush=True)
        start();choose(frames.nth(0),'flag');frames.nth(1).get_by_role('button',name='値として挿入').click();assert page.evaluate('editor.getValue()').rstrip().endswith('false')
        assert f.read_bytes()==before and not errors,errors
        print('PASS: scalar, original JSON unchanged, no browser errors',flush=True)
        # Hover never dismisses; an outside click dismisses the entire cascade.
        start();g=grid();q=g.get_by_role('textbox',name='超わがまま検索');q.fill('id==001');g.get_by_text('1 / 2件ヒット',exact=False).wait_for();q.press('Escape') if page.locator('.frb-choice-combo:visible').count() else None;cell=g.locator('[data-field=decision_log]');cell.click();child=frames.nth(2);child.wait_for();box=child.bounding_box();page.mouse.move(box['x']+15,box['y']+15);page.mouse.move(1,1);page.wait_for_timeout(100);page.mouse.move(box['x']+15,box['y']+15);page.wait_for_timeout(550);assert frames.count()==3
        child.get_by_role('textbox',name='超わがまま検索').press('a');page.mouse.move(1,1);page.wait_for_timeout(550);assert frames.count()==3, 'keyboard mode must survive a stationary/outside pointer'
        page.mouse.move(box['x']+15,box['y']+15);page.mouse.move(box['x']+20,box['y']+20);page.mouse.move(1,1);page.wait_for_timeout(650);assert frames.count()==3;page.mouse.click(1,1);frames.first.wait_for(state='detached');assert frames.count()==0 and page.evaluate('editor.getValue()')==initial and not page.locator('.frb-airgrid-overlay').count()
        start();page.mouse.click(1,1);frames.first.wait_for(state='detached');assert page.evaluate('editor.getValue()')==initial
        print('PASS: hover/re-entry and keyboard idle preserve cascade; outside click dismisses, no insertion',flush=True)
        # Test the actual separate-window renderer (Chromium popup, not Qt).
        page.evaluate("()=>{const Base=FRBAirGrid;window.FRBAirGrid=class extends Base{constructor(args){super(args);this.native=true;}}}")
        page.evaluate('(text)=>{loadSample(text);editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()}',initial)
        page.keyboard.press('/')
        with page.context.expect_page() as event:page.locator('.frb-popup-item').filter(has_text='データソースを探索').click()
        root_win=event.value;root_win.on('pageerror',lambda e:errors.append(str(e)))
        json_win=root_win;assert len(page.context.pages)==2
        with page.context.expect_page() as event:json_win.get_by_text('work_items',exact=True).click()
        grid_win=event.value;query=grid_win.get_by_role('textbox',name='超わがまま検索');query.fill('id==001');grid_win.get_by_text('1 / 2件ヒット',exact=False).wait_for();query.press('Escape') if grid_win.locator('.frb-choice-combo:visible').count() else None;grid_win.get_by_role('button',name='全件選択').click()
        with page.context.expect_page() as event:grid_win.locator('[data-field=decision_log]').click()
        child_win=event.value;query2=child_win.get_by_role('textbox',name='超わがまま検索');query2.fill('approved=true');child_win.get_by_text('1 / 2件ヒット',exact=False).wait_for()
        assert query.input_value()=='id==001' and not grid_win.is_closed();assert '1件選択' in grid_win.locator('.frb-data-controls').inner_text()
        child_win.get_by_role('button',name='この階層を閉じる').click();assert not grid_win.is_closed();grid_win.get_by_role('button',name='表として挿入').click();page.wait_for_function('editor.getValue().includes("```frb-table")');assert len(page.context.pages)==1, len(page.context.pages)
        assert f.read_bytes()==before and not errors,errors
        print('PASS: independent Chromium popup windows, cross-window search and insert, parent preservation and all-window cleanup',flush=True)
        page.evaluate('(text)=>{loadSample(text);editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()}',initial);page.keyboard.press('/')
        with page.context.expect_page() as event:page.locator('.frb-popup-item').filter(has_text='データソースを探索').click()
        root_win=event.value
        root_win.get_by_text('work_items',exact=True).wait_for();page.evaluate("window.dispatchEvent(new Event('frb-airgrid-dismiss'))");page.wait_for_function("!document.querySelector('.frb-airgrid-overlay')");assert root_win.is_closed() and page.evaluate('editor.getValue()')==initial
        print('PASS: native-host dismissal event closes every popup and overlay, no insertion',flush=True);browser.close()
      finally:host.shutdown();th.join()
