"""Launch folder Treasure Box: real browser + loopback host, mock upstream Qiita only."""
import tempfile, pathlib, json, subprocess, os, urllib.request, urllib.error, re, shutil, sqlite3
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
def mount(browser,child,query):
 info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';headers={'X-FRB-Option-Token':info['token']}
 page=browser.new_page(viewport={'width':1200,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def http(path,method='GET',body=None):
  req=urllib.request.Request(origin+path,headers={**headers,'Content-Type':'application/json'},data=body.encode('utf8') if body else None,method=method)
  try: res=urllib.request.urlopen(req,timeout=15)
  except urllib.error.HTTPError as e: res=e
  return {'status':res.code,'body':res.read().decode('utf8')}
 page.expose_function('hostRequest',http)
 source=re.sub(r'<script type="module" src="/editor.js"></script>','',http('/')['body']).replace('<link rel="stylesheet" href="/editor.css"/>','<style>'+http('/editor.css')['body']+'</style>');page.set_content(source)
 page.evaluate("()=>{window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
 manifest=http('/markdown_assets.mjs')['body']; styles=json.loads(re.search(r'markdownStyles = (\[.*?\]);',manifest,re.S).group(1));scripts=json.loads(re.search(r'markdownScripts = (\[.*?\]);',manifest,re.S).group(1))
 assets={}
 for url in styles+scripts:
  response=http(url)
  if response['status']>=400 and url.endswith('/mermaid.min.js'):continue
  assert response['status']==200,(url,response['status']);assets[url]=response['body']
 page.evaluate("""assets=>{const append=document.head.append.bind(document.head);document.head.append=(node)=>{if(node.tagName==='SCRIPT'&&node.getAttribute('src')?.startsWith('/')){const code=assets[node.getAttribute('src')];if(code===undefined){node.onerror();return;}const script=document.createElement('script');script.textContent=code;append(script);node.onload();}else if(node.tagName==='LINK'&&node.getAttribute('href')?.startsWith('/')){const style=document.createElement('style');style.textContent=assets[node.getAttribute('href')];append(style);node.onload();}else append(node);};}""",assets)
 combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/quick_dive.mjs','/editor.js']);combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';')
 combined=combined.replace('const qs = new URLSearchParams(location.search);','const qs = new URLSearchParams('+json.dumps(query)+');')
 page.add_script_tag(content='(()=>{'+combined+'\n})();');return page,errors,http

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
 base=pathlib.Path(tmp)
 for name in ['config','UserConfig','UserData','defaults','選択フォルダー']:(base/name).mkdir()
 folder=base/'選択フォルダー';sample=folder/'keep.md';sample.write_text('変更しない',encoding='utf8')
 box=json.loads((root.parent/'FRB_Launch/defaults/frb_treasure_box.json').read_text(encoding='utf8'))
 source=box['data_sources'][0];source['url']='https://qiita.com/api/v2/users/example/items'
 custom=dict(source,caption='全文テンプレート',output_template='# %created_at% — %title%\n\n%body%\n\n---\n')
 box['data_sources'].append(custom)
 # Same read-only SQLite backend for direct quick dive and registered Treasure.
 db=base/'frb_articles.db';other=base/'other.db'
 with sqlite3.connect(db) as conn:
  conn.execute('CREATE TABLE articles(id INTEGER PRIMARY KEY, category TEXT, title TEXT, published_at TEXT, body_markdown TEXT, code TEXT, declared_date DATE)')
  conn.executemany('INSERT INTO articles VALUES(?,?,?,?,?,?,?)',[(i,'launch' if i%2 else 'frb','記事'+str(i),'2026-12-01T00:30:00+09:00' if i<4 else '2026-11-30T23:30:00+09:00','本文 '+str(i)+'\n**原文**','202612','2026-12-01') for i in range(1,142)])
  conn.execute("ALTER TABLE articles ADD COLUMN platform TEXT DEFAULT 'qiita'")
  html_fixture='<h2>HTML記事</h2><p>本文<strong>太字</strong></p><hr><script>parent.__htmlExecuted=true</script><img src="javascript:alert(1)" onerror="parent.__htmlExecuted=true"><a href="javascript:alert(1)">リンク</a><iframe src="https://example.invalid"></iframe><style>body{display:none}</style><form action="https://example.invalid"><input></form>'
  conn.execute('UPDATE articles SET platform=?,body_markdown=? WHERE id=5',('hatena',html_fixture))
  conn.execute('UPDATE articles SET platform=?,body_markdown=? WHERE id=6',('note',html_fixture))
  conn.execute('UPDATE articles SET body_markdown=? WHERE id=2',('# 章A\n\n**原文**\n\n## 節A\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n## 節B\n別本文\n',))
  conn.execute('CREATE VIEW articles_view AS SELECT * FROM articles')
  conn.execute('CREATE TABLE empty_table(id INTEGER, published_at DATETIME)')
 with sqlite3.connect(other) as conn:conn.execute('CREATE TABLE secret(x TEXT)')
 before=db.read_bytes()
 sqlite_source=dict(caption='FRB全記事データベース',url=str(db),data_type='sqlite_table',table='articles',output_template='# %published_at% — %title%\n\n%body_markdown%',columns=[dict(field='title',caption='タイトル',width=200,type='text'),dict(field='published_at',caption='投稿日',width=150,type='datetime'),dict(field='category',caption='カテゴリー',width=120,type='text')],sort=dict(field='id',direction='asc'))
 sqlite_source['row_actions']=[dict(caption='記事参照',action_id='markdown.preview',params=dict(field='body_markdown',title_field='title')),dict(caption='空の参照',action_id='markdown.preview',params=dict(field='missing')),dict(caption='未登録',action_id='unknown')]
 box['data_sources'].append(sqlite_source)
 rule=dict(property='platform',condition='in',value=['hatena','note'],action_id='html.preview')
 box['data_sources'].append(dict(sqlite_source,caption='形式切替',row_actions=[dict(sqlite_source['row_actions'][0],action_rules=[rule])]))
 box['data_sources'].append(dict(sqlite_source,caption='Actionなし',row_actions=[]))
 no_definition=dict(sqlite_source,caption='Action未定義');no_definition.pop('row_actions');box['data_sources'].append(no_definition)
 (base/'UserData/frb_treasure_box.json').write_text(json.dumps(box,ensure_ascii=False),encoding='utf8')
 (base/'UserConfig/blog_publish.json').write_text(json.dumps({'qiita_credentials':str(base/'missing-token.json')}),encoding='utf8')
 rows=[{'id':str(i),'title':'記事'+str(i),'created_at':'2026-12-01T12:00:00+09:00','updated_at':'2026-12-01T12:00:00+09:00','page_views_count':i,'body':'本文 '+str(i)+'\n**原文**','url':'https://qiita.com/example/items/'+str(i)} for i in range(103)]
 pre=base/'mock.mjs';pre.write_text('globalThis.fetch=async u=>{if(u.hostname!=="qiita.com"||u.pathname!=="/api/v2/users/example/items")throw Error("unexpected upstream");const rows='+json.dumps(rows,ensure_ascii=False)+';const i=(Number(u.searchParams.get("page"))-1)*100;return new Response(JSON.stringify(rows.slice(i,i+100)));};',encoding='utf8')
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 from urllib.parse import urlencode
 for action in ['cv-output','html-actions','row-actions','no-actions','no-definition','links','full-template','cancel','sqlite']:
  child=subprocess.Popen(['node','--import',pre.as_uri(),str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'UserConfig'),'--treasure-folder',str(folder)],stdout=subprocess.PIPE,text=True)
  try:
   page,errors,http=mount(browser,child,'treasure_explore=1');page.wait_for_function('window.frbQuickDiveState?.ready===true',timeout=20000)
   dialog=page.locator('dialog.frb-treasure-explorer[open]');dialog.get_by_role('button',name='形式切替' if action=='html-actions' else 'Action未定義' if action=='no-definition' else 'Actionなし' if action=='no-actions' else 'FRB全記事データベース' if action in ('sqlite','row-actions') else '全文テンプレート' if action=='full-template' else 'Qiita記事一覧').click()
   result=dialog.locator('.frb-json-result-row');result.first.wait_for(timeout=20000)
   assert ('141 / 141件ヒット' if action in ('html-actions','sqlite','row-actions','no-actions','no-definition') else '103 / 103件ヒット') in dialog.inner_text()
   assert not dialog.get_by_role('button',name='選択結果を挿入').count()
   copy=dialog.get_by_role('button',name='選択結果をコピー');assert not copy.is_enabled()
   assert json.loads(http('/api/treasure-context')['body'])['folder']==str(folder)
   for url,method in [('/api/save','POST'),('/api/options','GET'),('/api/compose','GET'),('/api/data/json/resolve?'+urlencode({'path':str(sample)}),'GET'),('/api/data/treasure/rows?'+urlencode({'id':'0','url':'https://qiita.com/api/v2/users/other/items'}),'GET')]:
    assert http(url,method)['status'] in (400,403),(url,http(url,method))
   if action=='cv-output':
    result.first.click();grid=dialog.locator('.frb-data-list');grid_before=grid.bounding_box()
    arrow=dialog.get_by_role('button',name='出力方法');arrow.click()
    popup=dialog.locator('.frb-wls-output-popup');popup.get_by_role('button',name='記事本文（AI共有用）').wait_for()
    assert popup.get_by_role('button',name='Markdownリンク').is_visible()
    assert popup.get_by_role('button',name='Markdown表').is_visible()
    assert popup.get_by_role('button',name='TSV（Excel用）').is_visible()
    assert grid.bounding_box()==grid_before
    assert arrow.evaluate("e=>e.previousElementSibling.getBoundingClientRect().right===e.getBoundingClientRect().left")
    popup.get_by_role('button',name='記事本文（AI共有用）').click();page.wait_for_function('frbQuickDiveState.done')
    assert page.evaluate('frbQuickDiveState.text')=='# 記事0\n\n本文 0\n**原文**\n\n---\n'
   elif action=='html-actions':
    search=dialog.get_by_role('textbox',name='超わがまま検索');result.first.click()
    for platform in ['hatena','note','qiita','hatena']:
     search.fill('platform='+platform);search.press('Enter');page.wait_for_timeout(300)
     assert {'hatena':'記事5','note':'記事6','qiita':'記事1'}[platform] in result.first.inner_text(),(platform,search.input_value(),dialog.inner_text()[:500]);query=search.input_value();page.evaluate("window.rowBefore=document.querySelector('.frb-data-row')")
     result.first.click(button='right');menu=page.locator('.frb-popup-main');menu.wait_for();assert menu.get_by_role('menuitem').all_text_contents()==['記事参照'];assert menu.get_by_role('menuitem').get_attribute('data-command')==('markdown.preview' if platform=='qiita' else 'html.preview');menu.get_by_role('menuitem',name='記事参照').click();preview=page.locator('.frb-airgrid-window').first
     if platform=='qiita':
      preview.locator('.CodeMirror').wait_for(timeout=15000);assert preview.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
     else:
      preview.wait_for();iframe=preview.locator('iframe.frb-airgrid-html-preview');assert iframe.count()==1,(platform,preview.inner_text(),page.evaluate("({purify:!!window.DOMPurify,supported:window.DOMPurify?.isSupported,resolver:!!FRBDataExplorer.resolveRowAction,handlers:[...FRBDataExplorer.rowActionHandlers.keys()]})"));iframe.wait_for(timeout=3000);assert iframe.get_attribute('sandbox')=='';body=iframe.content_frame
      body.get_by_role('heading',name='HTML記事').wait_for(timeout=10000);assert body.get_by_text('太字',exact=True).count()==1
      assert body.locator('script,iframe,form,object,embed,[onerror],[href],[src^="javascript:"]').count()==0
      assert page.evaluate('window.__htmlExecuted===undefined');assert preview.get_by_role('button',name='HTML原文をコピー').count()==1
     assert page.evaluate("window.rowBefore===document.querySelector('.frb-data-row')");assert '1件選択' in dialog.locator('.frb-data-controls').inner_text();assert search.input_value()==query,(platform,query,search.input_value())
     preview.get_by_role('button',name='この階層を閉じる').click();assert not page.locator('.frb-airgrid-window').count()
    dialog.get_by_role('button',name='閉じる').click();assert db.read_bytes()==before
   elif action in ('row-actions','no-actions','no-definition'):
    search=dialog.get_by_role('textbox',name='超わがまま検索');search.fill('published_at=202612');search.press('Enter');result.first.click()
    page.evaluate("()=>{window.rowBefore=document.querySelector('.frb-data-row');window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('fallback')}}});document.execCommand=cmd=>{if(cmd!=='copy'||!document.activeElement.closest('dialog[open]'))return false;copied.push(document.activeElement.value);return true;};}")
    if action in ('no-actions','no-definition'):
     # Use a cancelable event without opening Chromium's own native menu.
     assert result.nth(1).evaluate("e=>e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))")
     assert not page.locator('.frb-popup-main').count();dialog.get_by_role('button',name='閉じる').click()
    else:
     result.nth(1).click(button='right');menu=page.locator('.frb-popup-main');menu.wait_for();assert menu.get_by_role('menuitem',name='空の参照').is_disabled();assert menu.get_by_role('menuitem',name='未登録').is_disabled()
     assert menu.get_by_role('menuitem').all_text_contents()==['記事参照','空の参照','未登録']
     menu.get_by_role('menuitem',name='記事参照').click();preview=page.locator('.frb-airgrid-window').first;preview.locator('.CodeMirror').wait_for(timeout=15000)
     assert '記事2' in preview.locator('.frb-airgrid-head').inner_text();assert preview.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
     assert preview.get_by_text('章A',exact=True).count()>=1
     assert page.evaluate("window.rowBefore===document.querySelector('.frb-data-row')")
     assert '1件選択' in dialog.locator('.frb-data-controls').inner_text();assert search.input_value()=='published_at=202612'
     preview.locator('.frb-json-choices button').first.click();page.locator('.frb-airgrid-window').last.locator('.CodeMirror').wait_for();page.locator('.frb-airgrid-window').last.locator('.frb-json-choices button').first.click()
     page.locator('.frb-airgrid-window').last.locator('.CodeMirror').wait_for();page.locator('.frb-airgrid-window').last.get_by_role('button',name='この階層の原文をコピー').click();page.wait_for_function('copied.length===1',timeout=3000);assert page.evaluate('copied[0]')=='## 節A\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n'
     assert not page.locator('.frb-airgrid-window').count();assert not page.evaluate('frbQuickDiveState.done');assert '1件選択' in dialog.inner_text();copy.click();page.wait_for_function('frbQuickDiveState.done');assert page.evaluate('frbQuickDiveState.text').endswith('本文 1\n**原文**')
   elif action=='sqlite':
    search=dialog.get_by_role('textbox',name='超わがまま検索');search.fill('published_at=202612');search.press('Enter');assert '3 / 141件ヒット' in dialog.inner_text()
    search.fill('published_at=202612 category=launch');search.press('Enter');page.wait_for_timeout(200);assert '2 / 141件ヒット' in dialog.inner_text(),(search.input_value(),dialog.inner_text())
    result.first.click();copy.click();page.wait_for_function('frbQuickDiveState.done');assert page.evaluate('frbQuickDiveState.text')=='# 2026-12-01T00:30:00+09:00 — 記事1\n\n本文 1\n**原文**'
    assert db.read_bytes()==before
   elif action=='cancel':
    dialog.get_by_role('button',name='閉じる').click();assert page.evaluate('frbQuickDiveState.done && frbQuickDiveState.text===undefined')
   elif action=='links':
    result.first.click();dialog.get_by_role('button',name='次へ ›').click();result.first.click()
    assert '2件選択' in dialog.inner_text()
    search=dialog.get_by_role('textbox',name='超わがまま検索');search.fill('(');search.press('Enter');assert not copy.is_enabled();search.fill('');search.press('Enter')
    page.set_viewport_size({'width':850,'height':360});assert copy.is_visible() and copy.evaluate('e=>e.getBoundingClientRect().bottom<=innerHeight')
    copy.click();page.wait_for_function('frbQuickDiveState.done');assert page.evaluate('frbQuickDiveState.text')=='- [記事0](https://qiita.com/example/items/0)\n- [記事100](https://qiita.com/example/items/100)'
   else:
    result.first.click();copy.click();page.wait_for_function('frbQuickDiveState.done');assert page.evaluate('frbQuickDiveState.text')=='# 2026-12-01T12:00:00+09:00 — 記事0\n\n本文 0\n**原文**\n\n---\n'
   assert page.evaluate('frbQuickDiveState.done') and not dialog.count() and not errors,errors
   assert sample.read_text(encoding='utf8')=='変更しない' and list(folder.iterdir())==[sample]
   print('PASS Launch Treasure',action,flush=True);page.close()
  finally:child.terminate();child.wait(timeout=5)
 # Launch quick-dive into the same DB, using the same host reader and AirGrid.
 for action in ['table','view','empty','dismiss','markdown']:
  child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'UserConfig'),'--quick-dive',str(db)],stdout=subprocess.PIPE,text=True)
  try:
   page,errors,http=mount(browser,child,'quick_dive=1');frames=page.locator('.frb-airgrid-window');parent=frames.first
   parent.get_by_text('articles',exact=True).wait_for(timeout=20000);assert json.loads(http('/api/quick-dive')['body'])['type']=='sqlite'
   assert http('/api/data/sqlite/resolve?'+urlencode({'path':str(other)}))['status']==403
   assert http('/api/save','POST')['status']==403
   parent.get_by_text({'table':'articles','view':'articles_view','empty':'empty_table','dismiss':'articles','markdown':'articles'}[action],exact=True).click();grid=frames.last
   q=grid.get_by_role('textbox',name='超わがまま検索');q.wait_for(timeout=15000)
   assert grid.locator('.frb-airgrid-head').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(229, 242, 233)'
   assert grid.locator('.frb-wls-output-split').evaluate('e=>e.getBoundingClientRect().bottom<=e.closest(".frb-airgrid-window").getBoundingClientRect().bottom')
   if action=='table':
    # Same dataset, same logical type contract, same core results across adapters.
    assert page.evaluate("""async()=>{const rows=[{published_at:'2026-12-01T00:30:00+09:00',code:'202612'},{published_at:'2026-11-30T23:30:00+09:00',code:'202611'}];const j=new FRBDataSource.JSONAdapter().snapshot(rows);const s=await new FRBDataSource.SQLiteAdapter({request:async()=>({rows,fields:[{field:'published_at',caption:'published_at',type:'text'},{field:'code',caption:'code',type:'text'}]})}).snapshot({id:'x',direct:true},{id:'articles'});return JSON.stringify(j.fields)===JSON.stringify(s.fields)&&[j,s].every(s=>s.fields[0].type==='datetime'&&s.fields[1].type==='text'&&s.rows.filter(r=>StudioSmartSearch.evaluate(r,StudioSmartSearch.parse('published_at=202612',s.fields))).length===1)}""")
   if action=='empty':
    assert '0 / 0件ヒット' in grid.inner_text();q.fill('published_at=202612');q.press('Enter');page.wait_for_timeout(200);assert '0 / 0件ヒット' in grid.inner_text();assert not grid.locator('.frb-data-message.error').count()
    grid.get_by_role('button',name='この階層を閉じる').click();assert frames.count()==1;page.mouse.click(1,1)
   else:
    assert grid.locator('.frb-data-row').first.evaluate('e=>e.getBoundingClientRect().height')==24
    q.fill('published_at=202612');q.press('Enter');page.wait_for_timeout(200);assert '3 / 141件ヒット' in grid.inner_text()
    q.fill('published_at=202612 category=launch');q.press('Enter');page.wait_for_timeout(200);assert '2 / 141件ヒット' in grid.inner_text()
    q.fill('published_at>=20261201 published_at<20261202');q.press('Enter');page.wait_for_timeout(200);assert '3 / 141件ヒット' in grid.inner_text()
    q.fill('code=202612');q.press('Enter');page.wait_for_timeout(200);assert '141 / 141件ヒット' in grid.inner_text()
    q.fill('published_at=202612');q.press('Enter');page.wait_for_timeout(200);grid.locator('.frb-data-row').first.click()
    if action=='dismiss':
     page.mouse.move(1,1);page.wait_for_timeout(500);assert frames.count()==2;page.mouse.click(1,1);assert page.evaluate('frbQuickDiveState.text===undefined')
    elif action=='markdown':
     grid.locator('.frb-data-row').nth(1).focus();page.keyboard.press('ArrowRight')
     def item(name):return frames.last.locator('.frb-data-choices button').filter(has=page.locator('.frb-json-key',has_text=re.compile('^'+re.escape(name)+'$'))).first
     assert item('body_markdown').locator('.frb-json-summary').inner_text()=='Markdown'
     item('body_markdown').click();item('本文').click();item('章A').click();item('節A').click()
     frames.last.locator('.CodeMirror').wait_for(timeout=15000);assert frames.last.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
     assert frames.last.locator('.frb-grid').count()>0
     frames.last.get_by_role('button',name='この階層の原文をコピー',exact=True).click();assert page.evaluate('frbQuickDiveState.text')=='## 節A\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n'
    else:
     grid.get_by_role('button',name='表としてコピー').click();page.wait_for_function('frbQuickDiveState.done');assert '記事1' in page.evaluate('frbQuickDiveState.text')
   assert page.evaluate('frbQuickDiveState.done') and frames.count()==0 and not errors,errors
   assert db.read_bytes()==before;print('PASS Launch SQLite AirGrid',action,flush=True);page.close()
  finally:child.terminate();child.wait(timeout=5)
 browser.close()
