import tempfile, pathlib, json, subprocess, sqlite3, os, sys, urllib.request, urllib.error, urllib.parse, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp);system=base/'launch/config';defs=base/'launch/defs/launch/options';user=base/'user';db=base/'file_index.db';system.mkdir(parents=True);defs.mkdir(parents=True)
 def dump(p,v):p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
 fields=[{'field':'title','caption':'タイトル','type':'text'},{'field':'body','caption':'本文','type':'textarea','propertyDefinitions':[{'key':'title','type':'text','standard':True},{'key':'datasource','type':'text','editor':'file-select'},{'key':'published','type':'boolean','defaultValue':False}]},{'field':'note','caption':'備考','type':'markdown-editor'},{'field':'help','caption':'ヘルプ','type':'textarea','readonly':True,'edit':{'readonly':True},'defaultValue':'help'}]
 dump(defs/'options_registry.json',{'options':[{'id':'markdown_demo','caption':'Markdown保存実験','dataFile':'markdown_demo.json','viewDef':'defs/launch/options/markdown_view_def.json'}]});dump(defs/'markdown_view_def.json',{'views':[{'sections':[{'type':'form','dataPath':'$','fields':fields}]}]})
 body='---\ntitle: FRB維新\ndatasource: '+json.dumps(str(db),ensure_ascii=False)+'\n---\n\n# 日本語😀\n\n<box>\n**承認**\n</box>\n\n| 項目 | 内容 |\n| --- | --- |\n| 1 | 原文 |\n\n'
 original={'title':'FRB','body':body,'note':'**備考**\r\n- [ ] 保存'};dump(system/'markdown_demo.json',original)
 with sqlite3.connect(db) as c:
  c.execute('create table files(path text,name text,name_fold text,directory text,extension text,root_key text)');c.execute('insert into files values (?,?,?,?,?,?)',('C:/テスト.md','テスト.md','テスト.md','C:/','.md','C:'))
 source_json=base/'incident.json';dump(source_json,{'work_items':[{'id':'001','title':'日本語JSON','status':'完了'},{'id':'002','title':'他の項目','status':'検討中'}]});json_before=source_json.read_bytes()
 arbitrary=base/'research.db'
 with sqlite3.connect(arbitrary) as c:
  c.execute('CREATE TABLE "experiment data"(id INTEGER, note TEXT)');c.execute('INSERT INTO "experiment data" VALUES (1,?)',('ちょい掘り実験',));c.execute('CREATE VIEW summary AS SELECT note FROM "experiment data"')
 arbitrary_before=arbitrary.read_bytes()
 before=hashlib.sha256(db.read_bytes()).hexdigest();env=dict(os.environ,FRB_DATA_PYTHON=sys.executable)
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(system),'--user-root',str(user),'--data-source-db',str(db),'--json-root',str(base)],stdout=subprocess.PIPE,env=env,text=True)
 try:
  info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';url=origin+'/?token='+info['token'];headers={'X-FRB-Option-Token':info['token']}
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:print('BROWSER',m.text[:300],flush=True) if m.type=='error' else None)
   # Restricted Chromium: inline the shipped assets and bridge fetch to real Node host.
   import re
   def http(path,method='GET',body=None):
    req=urllib.request.Request(origin+path,headers={**headers,'Content-Type':'application/json'},data=body.encode('utf8') if body else None,method=method)
    try: res=urllib.request.urlopen(req,timeout=30)
    except urllib.error.HTTPError as e: res=e
    return {'status':res.code,'body':res.read().decode('utf8')}
   page.expose_function('hostRequest',http)
   source=http('/')['body']; source=re.sub(r'<script type="module" src="/editor.js"></script>','',source).replace('<link rel="stylesheet" href="/editor.css"/>','<style>'+http('/editor.css')['body']+'</style>')
   page.set_content(source)
   page.evaluate("()=>{window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
   manifest=http('/markdown_assets.mjs')['body']; styles=json.loads(re.search(r'markdownStyles = (\[.*?\]);',manifest,re.S).group(1));scripts=json.loads(re.search(r'markdownScripts = (\[.*?\]);',manifest,re.S).group(1))
   assets={}
   for url in styles+scripts:
    response=http(url)
    if response['status']>=400 and url.endswith('/mermaid.min.js'):continue
    assert response['status']==200,(url,response['status'])
    assets[url]=response['body']
   page.evaluate("""assets=>{const append=document.head.append.bind(document.head);document.head.append=(node)=>{if(node.tagName==='SCRIPT'&&node.getAttribute('src')?.startsWith('/')){const code=assets[node.getAttribute('src')];if(code===undefined){node.onerror();return;}const script=document.createElement('script');script.textContent=code;append(script);node.onload();}else if(node.tagName==='LINK'&&node.getAttribute('href')?.startsWith('/')){const style=document.createElement('style');style.textContent=assets[node.getAttribute('href')];append(style);node.onload();}else append(node);};}""",assets)
   combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/editor.js']);combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';')
   page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('.ge-markdown-host .CodeMirror').nth(1).wait_for(timeout=30000)
   assert not (user/'markdown_demo.json').exists();print('PASS: actual Generic Editor mounts two Markdown fields, no write on open',flush=True)
   page.evaluate('''()=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;cm.setCursor(cm.lastLine(),0);cm.focus()}''');page.keyboard.press('/');page.locator('.frb-slash-item').filter(has_text='データソースを探索').click();page.locator('.frb-data-choices button').filter(has_text='Launch Index').click();page.locator('.frb-data-choices button').filter(has_text='files').click();page.locator('.frb-data-row').wait_for();page.locator('.frb-data-row').click();page.get_by_role('button',name='表として挿入').click();page.wait_for_function("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().includes('テスト.md')");print('PASS: real SQLite through shared slash/data explorer',flush=True)
   # Edit a grid cell, then Ctrl+S without Enter.
   page.locator('#field_body .frb-grid td').first.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('変更済み');page.keyboard.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");saved=json.loads((user/'markdown_demo.json').read_text());assert saved['note']==original['note'];assert 'テスト.md' in saved['body'] and '変更済み' in saved['body'];assert saved['title']=='FRB';assert 'help' not in saved;assert '<box>' in saved['body'];print('PASS: pending cell commit, JSON persistence, CRLF and UTF-8 exact',flush=True)
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='設定を読み込みました'");assert page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue()") == saved['body'];assert page.locator('.ge-markdown-host .CodeMirror').count()==2;assert page.locator('.frb-data-explorer').count()==1;assert not errors,errors;print('PASS: reload same source, no duplicate command surface',flush=True)
   page.locator('#field_title').fill('Qt host save');page.evaluate('window.frbEditorSave()');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");assert json.loads((user/'markdown_demo.json').read_text())['title']=='Qt host save';print('PASS: shared native-host save entry point',flush=True)
   # JSON source: same Generic Editor command surface, explicit local file permission, save only destination JSON.
   json_body='---\ndatasource: '+json.dumps(str(source_json),ensure_ascii=False)+'\n---\n\n# JSON取り込み\n\n'
   page.evaluate("text=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;cm.setValue(text);cm.setCursor(cm.lastLine(),0);cm.focus()}",json_body)
   page.keyboard.press('/');page.locator('.frb-slash-item').filter(has_text='データソースを探索').click();frames=page.locator('.frb-airgrid-window');frames.first.get_by_text('work_items',exact=True).click();grid=frames.nth(1);assert frames.count()==2;grid.get_by_role('textbox',name='超わがまま検索').fill('status=完了');grid.get_by_text('1 / 2件ヒット',exact=False).wait_for();grid.get_by_role('button',name='全件選択',exact=True).click();grid.get_by_role('button',name='表として挿入').click();page.wait_for_function("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().includes('日本語JSON')");page.evaluate('window.frbEditorSave()');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");saved_json=json.loads((user/'markdown_demo.json').read_text());assert '日本語JSON' in saved_json['body'] and '他の項目' not in saved_json['body'];assert source_json.read_bytes()==json_before;assert not errors,errors;print('PASS: actual Generic Editor JSON exploration, filtered table, save and original JSON unchanged',flush=True)
   # Explicit property picker in the real generic host, then persistence.
   page.evaluate("()=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;cm.setCursor(cm.lastLine(),0);cm.getInputField().blur()}")
   page.locator('#field_body .frb-doc-property').filter(has_text='datasource').hover();page.locator('#field_body').get_by_role('button',name='JSONデータソースを選択').click()
   chooser=page.locator('.frb-kex-popup');chooser.get_by_role('button',name=re.compile('追加許可フォルダー')).click();chooser.get_by_role('button',name='incident.json',exact=True).click();chooser.wait_for(state='detached')
   page.locator('#field_body').get_by_role('button',name='プロパティを追加').click();page.locator('.frb-kex-popup').get_by_role('button',name='published',exact=True).click();page.locator('#field_body .frb-doc-property').filter(has_text='published').locator('.frb-doc-property-value').click();page.get_by_role('combobox',name='プロパティ値').select_option('true');page.evaluate('window.frbEditorSave()');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");assert 'published: true' in json.loads((user/'markdown_demo.json').read_text())['body'];assert source_json.read_bytes()==json_before;print('PASS: real host property JSON chooser + pending property save',flush=True)
   # Direct contextual exploration: no frontmatter or source chooser required.
   def direct(path):
    page.evaluate("text=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;cm.setValue(text);cm.focus();cm.setSelection({line:0,ch:0},{line:0,ch:text.length})}",str(path))
    page.locator('#field_body .CodeMirror-line').first.click(button='right');page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click()
   direct(source_json);frames=page.locator('.frb-airgrid-window');frames.first.get_by_text('work_items',exact=True).wait_for();frames.first.get_by_role('button',name='この階層を閉じる').click();assert page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue()") == str(source_json)
   direct(arbitrary);page.locator('.frb-data-choices button').filter(has_text='experiment data').wait_for();assert page.locator('.frb-data-choices button').filter(has_text='summary').count()==1
   page.locator('.frb-data-choices button').filter(has_text='experiment data').click();page.locator('.frb-data-row').wait_for();assert 'ちょい掘り実験' in page.locator('.frb-data-row').inner_text();page.locator('.frb-data-row').click();page.get_by_role('button',name='表として挿入').click();actual=page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue()");assert actual.startswith(str(arbitrary)+'\n\n') and 'ちょい掘り実験' in actual;assert arbitrary.read_bytes()==arbitrary_before
   assert http('/api/data/sqlite/resolve?path='+urllib.parse.quote(str(base.parent/'not_allowed.db')))['status']==400
   assert http('/api/data/sqlite/rows?source=invalid&table=files')['status']==400
   print('PASS: selected absolute JSON and arbitrary SQLite path, direct table and view list, extraction preserves path and DB bytes, invalid capabilities rejected',flush=True)
   if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'],full_page=True)
   b.close()
  assert hashlib.sha256(db.read_bytes()).hexdigest()==before;assert json.loads((system/'markdown_demo.json').read_text())==original;print('PASS: source DB and System JSON unchanged',flush=True)
 finally:child.terminate();child.wait()
