"""Loopback host + real browser + representative Launch index SQLite fixture."""
from pathlib import Path
import hashlib, json, os, re, sqlite3, sys, tempfile, threading, urllib.request, urllib.error, urllib.parse
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(base/'data_source'))
from local_host import Host, read_table

def hashfile(p):return hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory() as td:
    db=Path(td)/'file_index.db'
    with sqlite3.connect(db) as c:
        c.execute('CREATE TABLE files(path TEXT PRIMARY KEY COLLATE NOCASE,name TEXT NOT NULL,name_fold TEXT NOT NULL,directory TEXT NOT NULL,extension TEXT NOT NULL,root_key TEXT NOT NULL)')
        rows=[(f'C:\\FRB\\{name}',name,name.lower(),'C:\\FRB',ext,'c:\\frb') for name,ext in [('FRBLaunch_引継ぎ.md','.md'),('FRBLaunch_Handoff.md','.md'),('FRBStudio.md','.md'),('FRBLaunch.json','.json'),('OhMyClaude.md','.md')]]
        rows += [(f'C:\\Other\\sample{i}.txt',f'sample{i}.txt',f'sample{i}.txt','C:\\Other','.txt','c:\\other') for i in range(10471)]
        c.executemany('INSERT INTO files VALUES(?,?,?,?,?,?)',rows)
    before=hashfile(db)
    with Host(db) as host:
        th=threading.Thread(target=host.serve_forever,daemon=True);th.start()
        origin=f'http://127.0.0.1:{host.server_port}'
        try:
            try:urllib.request.urlopen(origin+'/api/sources');raise AssertionError('session gate failed')
            except urllib.error.HTTPError as e:assert e.code==403
            try:urllib.request.urlopen(urllib.request.Request(origin+'/api/rows?source=launch_index&table=metadata',headers={'X-FRB-Session':host.token}));raise AssertionError('table gate failed')
            except urllib.error.HTTPError as e:assert e.code==400
            try:urllib.request.urlopen(origin+'/components/data_source/local_host.py');raise AssertionError('source exposure')
            except urllib.error.HTTPError as e:assert e.code==404
            print('PASS: read-only host session, table allowlist, static restrictions')
            with sync_playwright() as p:
                b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
                page=b.new_page(viewport={'width':1400,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                if os.environ.get('FRB_TEST_HTTP'):
                    page.goto(host.url);page.locator('#data-experiment').click()
                else:
                    # Restricted CI Chromium blocks localhost navigation. Inline the same assets
                    # and bridge API requests to the real loopback host via Python HTTP.
                    root=base/'markdown_editor';html=(root/'experiment.html').read_text(encoding='utf-8')
                    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (root/m[1]).read_text(encoding='utf-8')+'</style>',html)
                    html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (root/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (root/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
                    def request(endpoint,params):
                        req=urllib.request.Request(origin+'/api/'+endpoint+'?'+urllib.parse.urlencode(params),headers={'X-FRB-Session':host.token})
                        return json.loads(urllib.request.urlopen(req).read())
                    page.expose_function('testHostRequest',request);page.set_content(html)
                    page.evaluate("(path)=>{dataRegistry.get('sqlite').request=(endpoint,params={})=>window.testHostRequest(endpoint,params);loadSample(dataSample(path));editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()}",str(db))
                page.wait_for_function("editor.getValue().includes('datasource:')")
                initial=page.evaluate('editor.getValue()');assert str(db) in initial
                page.locator('.frb-doc-properties').wait_for();assert page.evaluate('FRBDocumentProperties.source(editor.getValue()).type')=='sqlite'
                print('PASS: frontmatter display + source descriptor + no source mutation')
                page.keyboard.press('/');page.locator('.frb-popup-main').wait_for();page.locator('.frb-popup-item').filter(has_text='データソースを探索').click()
                page.locator('.frb-data-choices button').filter(has_text='Launch Index').wait_for();page.keyboard.press('ArrowRight');page.locator('.frb-data-choices button').filter(has_text='files').wait_for();page.keyboard.press('ArrowRight')
                query=page.get_by_role('textbox',name='超わがまま検索');query.wait_for();page.wait_for_function("explorer.airgrid.frames.at(-1).grid.rows.length===10476")
                assert page.locator('.frb-data-list .frb-data-row').count()==100
                query.fill('FRBLaunch ');query.press('/');page.locator('.studio-smart-search-suggestions:visible').wait_for();page.locator('.studio-smart-search-suggestions:visible .studio-smart-search-option').filter(has_text='拡張子').click();page.locator('.studio-smart-search-suggestions:visible .studio-smart-search-option').filter(has_text='.md').click();page.locator('.frb-choice-combo:visible').get_by_role('button',name='複数選択を確定').click()
                page.wait_for_function('explorer.airgrid.frames.at(-1).grid.hits.length===2');assert '10,476' in page.locator('.frb-airgrid-window .frb-data-controls').inner_text()
                assert '拡張子=.md' in query.input_value();print('PASS: keyboard hierarchy + 10,476-row snapshot + actual Studio search and value completion')
                page.get_by_role('button',name='全件選択',exact=True).click();page.locator('.frb-data-col-items label').filter(has_text='フォルダー').click();assert page.evaluate('explorer.airgrid.frames.at(-1).grid.selected.size===2 && explorer.airgrid.frames.at(-1).grid.columns.size===2')
                if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'])
                page.get_by_role('button',name='表として挿入').click();page.wait_for_function("editor.getValue().includes('```frb-table')")
                actual=page.evaluate('editor.getValue()');model=json.loads(actual.split('```frb-table\n')[1].split('\n```')[0]);assert model['rows']==[['ファイル名','拡張子'],['FRBLaunch_引継ぎ.md','.md'],['FRBLaunch_Handoff.md','.md']],model
                assert actual.startswith(initial);page.locator('#raw').click();page.locator('.frb-grid').wait_for();assert page.locator('.frb-grid').inner_text().find('FRBLaunch_引継ぎ.md')>=0
                page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==initial
                page.evaluate('editor.cm.redo()');assert page.evaluate('editor.getValue()')==actual
                print('PASS: selected columns + editable table insertion + source fidelity + undo/redo')
                page.evaluate('editor.setValue(baseline);editor.cm.setCursor(editor.cm.lastLine(),0);editor.focus()');page.keyboard.press('/');page.keyboard.press('Escape');assert page.evaluate('editor.getValue()')==initial
                page.locator('#readonly').check();page.evaluate('editor.focus()');page.keyboard.press('/');assert not page.locator('.frb-popup-main').is_visible();assert page.evaluate('editor.getValue()')==initial
                assert not errors,errors
                print('PASS: cancel and read-only preserve source')
                b.close()
        finally:host.shutdown();th.join()
    assert hashfile(db)==before
    print('PASS: original SQLite bytes unchanged')
