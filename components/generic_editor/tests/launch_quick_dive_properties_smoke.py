"""Read-only Launch quick dive and per-document properties UI (Node + Chromium)."""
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
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir();(base/'templates/forger').mkdir(parents=True)
 shutil.copy2(root.parent/'FRB_Launch/templates/forger/Forger Document Template.json',base/'templates/forger/Forger Document Template.json')
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 def start(flag,file):return subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),flag,str(file)],stdout=subprocess.PIPE,text=True)
 source=base/'arbitrary.json';data={'items':[{'id':1,'title':'日本語'},{'id':2,'title':'次'}],'scalar':'値'};source.write_text(json.dumps(data,ensure_ascii=False));before=source.read_bytes();other=base/'other.json';other.write_text('{}')
 for action in ['root','scalar','table','dismiss']:
  child=start('--quick-dive',source)
  try:
   page,errors,http=mount(browser,child,'quick_dive=1');page.locator('.frb-airgrid-window .frb-json-key').first.wait_for(timeout=20000)
   assert http('/api/compose')['status']==403 and http('/api/save','POST','{}')['status']==403
   from urllib.parse import urlencode
   assert http('/api/data/json/resolve?'+urlencode({'path':str(other)}))['status']==403
   frames=page.locator('.frb-airgrid-window');parent=frames.first
   if action=='root':parent.get_by_role('button',name='JSONをコピー',exact=True).click();assert json.loads(page.evaluate('frbQuickDiveState.text'))==data
   elif action=='scalar':parent.get_by_role('button',name=re.compile('scalar')).click();frames.last.get_by_role('button',name='値をコピー',exact=True).click();assert page.evaluate('frbQuickDiveState.text')=='値'
   elif action=='table':
    parent.get_by_role('button',name=re.compile('items')).click();grid=frames.last;grid.locator('.frb-data-row').first.click();grid.get_by_role('button',name='表としてコピー').click();assert '日本語' in page.evaluate('frbQuickDiveState.text')
   else:page.mouse.click(1,1);assert page.evaluate('frbQuickDiveState.done') and page.evaluate('frbQuickDiveState.text===undefined')
   assert frames.count()==0 and source.read_bytes()==before and not errors,errors
   print('PASS quick dive',action,flush=True);page.close()
  finally:child.terminate();child.wait(timeout=5)
 import base64
 from urllib.parse import urlencode
 header='---\r\ntitle: 試験\r\ntags: [FRB, test]\r\n---\r\n'
 section='## 章A\r\n\r\n**太字**\r\n\r\n| 項目 | 値 |\r\n| --- | --- |\r\n| x | y |\r\n\r\n```js\r\n## 偽見出し\r\n```\r\n\r\n### 節A\r\n\r\n検索語XYZ\r\n\r\n![画像](pixel.png)\r\n\r\n'
 body='導入文\r\n\r\n# 文書\r\n\r\n'+section+'## 章B\r\n別の本文\r\n';raw='\ufeff'+header+body
 doc=base/'sample.MD'
 (base/'pixel.png').write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII='))
 for action in ['root','body','section','leaf','property','no-properties','resize']:
  doc.write_bytes(('Plain text\n' if action=='no-properties' else raw).encode('utf8'));before=doc.read_bytes()
  child=start('--quick-dive',doc)
  try:
   page,errors,http=mount(browser,child,'quick_dive=1')
   page.wait_for_function('window.frbQuickDiveState?.ready===true',timeout=20000)
   def request(path,method='GET'):return http(path,method)['status']
   assert request('/api/save','POST')==403 and request('/api/data/json/resolve?'+urlencode({'path':str(doc)}))==403
   assert request('/api/images/reference?path=../secret.png')==400
   def panel():return page.locator('.frb-airgrid-window').last
   def open_item(name):
    button=panel().locator('.frb-data-choices button').filter(has_text=name).first
    button.click()
   panel().locator('.frb-json-key').first.wait_for(timeout=20000)
   labels=panel().locator('.frb-json-key').all_text_contents();assert labels==(['本文'] if action=='no-properties' else ['title','tags','本文']),labels
   expected=raw
   if action=='property':
    open_item('title');panel().get_by_role('button',name='値をコピー',exact=True).click();expected='試験'
   else:
    if action!='root':
     open_item('本文');panel().locator('.CodeMirror').wait_for(timeout=20000);expected='Plain text\n' if action=='no-properties' else body
     if action=='resize':
      frame=panel();parent=page.locator('.frb-airgrid-window').first;parent_before=parent.bounding_box();h=frame.locator('.frb-airgrid-head').bounding_box();b=frame.bounding_box()
      x,y=h['x']+40,h['y']+12;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+80-b['x'],y+75-b['y'],steps=8);page.mouse.up()
      b=frame.bounding_box();preview=frame.locator('.frb-airgrid-markdown-preview');old=preview.bounding_box();grip=frame.locator('.frb-airgrid-resize-se').bounding_box();x,y=grip['x']+7,grip['y']+7
      page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+150,y+120,steps=8);page.mouse.up();page.wait_for_timeout(150)
      after=frame.bounding_box();new=preview.bounding_box();assert after['width']==b['width']+150 and after['height']==b['height']+120,(b,after)
      assert new['width']>=old['width']+149 and new['height']>=old['height']+119,(old,new)
      assert frame.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
      assert parent.bounding_box()==parent_before and page.locator('.frb-airgrid-window').count()==2
      assert frame.locator('.frb-grid').count()>0
      print('PASS Markdown preview expands in both directions, preserves parent and read-only',flush=True)
     if action in ['section','leaf']:
      open_item('文書');panel().locator('.CodeMirror').wait_for(timeout=20000);assert panel().locator('.frb-json-key').all_text_contents()==['章A','章B']
      panel().locator('.frb-kex-search').fill('検索語XYZ');assert panel().locator('.frb-json-key').all_text_contents()==['章A']
      open_item('章A');panel().locator('.CodeMirror').wait_for(timeout=20000);assert panel().locator('.frb-json-key').all_text_contents()==['節A']
      assert panel().locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
      assert panel().locator('.frb-grid').count()>0;expected=section
      if action in ['leaf']:
       open_item('節A');panel().locator('.CodeMirror').wait_for(timeout=20000);panel().locator('img[src^="data:image/png"]').wait_for(timeout=10000);expected=section[section.index('### 節A'):]
    panel().get_by_role('button',name='この階層の原文をコピー',exact=True).click()
   page.wait_for_function('frbQuickDiveState.done===true');assert page.evaluate('frbQuickDiveState.text')==expected,(action,page.evaluate('frbQuickDiveState.text'),expected)
   assert doc.read_bytes()==before and not errors,errors
   print('PASS Markdown quick dive',action,flush=True)
  finally:page.close();child.terminate();child.wait(timeout=5)
 # Reproduce Launch > Forger JSON > body, rather than right-click in editor.
 embedded=base/'FRB_Launch_Qiita.json';sample=json.loads((root.parent/'FRB_Launch/templates/forger/Qiita Article Template.json').read_text(encoding='utf8'))
 sample['body']=raw;sample['plain']=raw;sample['title']='同じ内容でも普通の文字列';embedded.write_text(json.dumps(sample,ensure_ascii=False),encoding='utf8');before=embedded.read_bytes()
 for action in ['json','plain','body','section','leaf']:
  child=start('--quick-dive',embedded)
  try:
   page,errors,http=mount(browser,child,'quick_dive=1');frames=page.locator('.frb-airgrid-window');frames.first.locator('.frb-json-key').first.wait_for(timeout=20000)
   def item(name):return frames.last.locator('.frb-data-choices button').filter(has=page.locator('.frb-json-key',has_text=re.compile('^'+re.escape(name)+'$'))).first
   assert item('body').locator('.frb-json-summary').inner_text()=='Markdown'
   if action=='json':frames.last.get_by_role('button',name='JSONをコピー',exact=True).click();expected=sample
   elif action=='plain':
    item('plain').click();assert frames.last.locator('.frb-json-preview').count()==1;frames.last.get_by_role('button',name='値をコピー',exact=True).click();expected=raw
   else:
    item('body').click();assert frames.last.locator('.frb-json-key').all_text_contents()==['title','tags','本文'];expected=raw
    if action in ['section','leaf']:
     item('本文').click();item('文書').click();item('章A').click();frames.last.locator('.CodeMirror').wait_for(timeout=20000);assert frames.last.locator('.frb-grid').count()>0;expected=section
     if action=='leaf':
      item('節A').click();frames.last.locator('img[src^="data:image/png"]').wait_for(timeout=10000);assert frames.last.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True;expected=section[section.index('### 節A'):]
    frames.last.get_by_role('button',name='この階層の原文をコピー',exact=True).click()
   page.wait_for_function('frbQuickDiveState.done===true');actual=page.evaluate('frbQuickDiveState.text');assert (json.loads(actual) if action=='json' else actual)==expected
   assert embedded.read_bytes()==before and not errors,errors
   assert http('/api/images/reference?path=../secret.png')['status']==400
   print('PASS Launch Forger JSON embedded Markdown',action,flush=True)
  finally:page.close();child.terminate();child.wait(timeout=5)
 doc=base/'README.md';doc.write_text('# README\n\n本文');child=start('--document',doc)
 try:
  page,errors,http=mount(browser,child,'');page.locator('.ge-markdown-host .CodeMirror').wait_for(timeout=20000)
  page.get_by_role('button',name='＋ プロパティを追加',exact=True).click();head=page.locator('.frb-doc-properties-head');head.wait_for();assert head.get_attribute('aria-expanded')=='true'
  raw=page.locator('#field_body .CodeMirror').evaluate('e=>e.CodeMirror.getValue()');assert raw=='---\n---\n\n# README\n\n本文',raw
  assert page.locator('.ge-add-properties').is_hidden() and page.locator('.frb-doc-property-add button').is_visible() # inner add remains
  page.get_by_role('button',name='保存',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");assert doc.read_text()==raw
  head.click();assert head.get_attribute('aria-expanded')=='false';state=page.evaluate('frbEditorCloseState()');assert state['editorHeights']['propertiesCollapsed'] is True and not state['dirty']
  page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert head.get_attribute('aria-expanded')=='false';assert doc.read_text()==raw
  page.close();print('PASS add properties, save, fold, clean state and reload',flush=True)
 finally:child.terminate();child.wait(timeout=5)
 child=start('--document',doc)
 try:
  from urllib.parse import urlencode
  page,errors,http=mount(browser,child,urlencode({'editor_heights':json.dumps({'propertiesCollapsed':True})}));head=page.locator('.frb-doc-properties-head');head.wait_for(timeout=20000);assert head.get_attribute('aria-expanded')=='false';head.click();assert page.evaluate('frbEditorCloseState().editorHeights.propertiesCollapsed') is False;assert not errors,errors
  print('PASS restore collapsed state from native layout payload',flush=True)
 finally:child.terminate();child.wait(timeout=5)
 # Forger document: explore the current in-memory Markdown, never insert it.
 doc=base/'forger.json';sample=json.loads((root.parent/'FRB_Launch/templates/forger/Qiita Article Template.json').read_text(encoding='utf8'))
 sample['body']='---\ntitle: 変数テスト\ntags: [FRB, test]\n---\n\n# 章\n\n%title%\n\n## 節A\n\n**原文A**\n\n## 節B\n\n本文B\n';doc.write_text(json.dumps(sample,ensure_ascii=False),encoding='utf8');before=doc.read_bytes();child=start('--document',doc)
 try:
  page,errors,http=mount(browser,child,'');cm=page.locator('#field_body .CodeMirror').first;cm.wait_for(timeout=20000)
  page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text}}})")
  assert cm.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
  edited=sample['body'].replace('**原文A**','**未保存の変更A**');cm.evaluate('(e,value)=>{e.CodeMirror.setValue(value);e.CodeMirror.setCursor(6,0);e.CodeMirror.focus()}',edited)
  def open_outline():
   cm.locator('.CodeMirror-line',has_text='章').first.click(button='right');page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click()
   page.locator('.frb-airgrid-window .frb-json-key').first.wait_for(timeout=10000)
  frames=page.locator('.frb-airgrid-window')
  def open_item(name):frames.last.locator('.frb-data-choices button').filter(has_text=name).first.click()
  open_outline();assert frames.last.locator('.frb-json-key').all_text_contents()==['title','tags','本文']
  open_item('本文');open_item('章');frames.last.locator('.CodeMirror').wait_for();assert frames.last.locator('.CodeMirror').evaluate('e=>getComputedStyle(e).fontSize')=='13px'
  assert frames.last.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
  assert '変数テスト' in frames.last.locator('.CodeMirror').inner_text();open_item('節A');frames.last.locator('.CodeMirror').wait_for()
  assert '未保存の変更A' in frames.last.locator('.CodeMirror').inner_text()
  frames.last.get_by_role('button',name='この階層の原文をコピー',exact=True).click();page.wait_for_function('window.copied!==undefined');assert page.evaluate('window.copied')=='## 節A\n\n**未保存の変更A**\n\n';assert frames.count()==0
  assert cm.evaluate('e=>e.CodeMirror.getValue()')==edited and doc.read_bytes()==before and page.evaluate('frbEditorCloseState().dirty')
  open_outline();open_item('title');frames.last.get_by_role('button',name='値をコピー',exact=True).click();page.wait_for_function("window.copied==='変数テスト'");assert frames.count()==0
  open_outline();open_item('tags');frames.last.locator('.frb-data-row').first.click();frames.last.get_by_role('button',name='表としてコピー').click();page.wait_for_function("window.copied.includes('FRB')");assert frames.count()==0
  open_outline();page.mouse.click(1,1);assert frames.count()==0 and cm.evaluate('e=>e.CodeMirror.getValue()')==edited
  path=str(base/'arbitrary.json');cm.evaluate('(e,path)=>{e.CodeMirror.setValue(path);e.CodeMirror.focus();e.CodeMirror.setSelection({line:0,ch:0},{line:0,ch:path.length})}',path)
  cm.locator('.CodeMirror-line').first.click(button='right');assert page.get_by_role('menuitem',name='ちょい掘り！',exact=True).count()==1;assert page.get_by_role('menuitem',name='このMarkdownをちょい掘り！',exact=True).count()==1
  page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click();frames.last.get_by_text('items',exact=True).wait_for();frames.last.get_by_role('button',name='この階層を閉じる').click();assert not errors,errors
  print('PASS Forger Markdown current text, compact readonly, variable context, chapter/property/table copy, outside dismiss and path menu',flush=True)
  db=base/'frb_articles.db'
  with sqlite3.connect(db) as conn:
   conn.execute('CREATE TABLE articles(id INTEGER, title TEXT, published_at TEXT)')
   conn.executemany('INSERT INTO articles VALUES(?,?,?)',[(1,'12月の記事','2026-12-01T00:30:00+09:00'),(2,'11月の記事','2026-11-30T23:30:00+09:00')])
   conn.execute('ALTER TABLE articles ADD COLUMN body TEXT');conn.execute('ALTER TABLE articles ADD COLUMN body_format TEXT');conn.execute('ALTER TABLE articles ADD COLUMN body_markdown TEXT');conn.execute('ALTER TABLE articles ADD COLUMN notes MARKDOWN');conn.execute('ALTER TABLE articles ADD COLUMN plain TEXT')
   markdown='# 章\n\n## 節A\n\n**原文**\n\n## 節B\n本文B\n';conn.execute('UPDATE articles SET body=?,body_format=?,body_markdown=?,notes=?,plain=? WHERE id=1',(markdown,'markdown',markdown,'見出しなしの文書',markdown))
  db_before=db.read_bytes();path=str(db)
  cm.evaluate('(e,path)=>{e.CodeMirror.setValue(path);e.CodeMirror.focus();e.CodeMirror.setSelection({line:0,ch:0},{line:0,ch:path.length})}',path)
  cm.locator('.CodeMirror-line').first.click(button='right');page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click()
  frames.last.get_by_text('articles',exact=True).click();grid=frames.last;query=grid.get_by_role('textbox',name='超わがまま検索');query.wait_for()
  query.fill('published_at=202612');query.press('Enter');assert '1 / 2件ヒット' in grid.inner_text()
  grid.locator('.frb-data-row').first.click();grid.get_by_role('button',name='表として挿入').click();page.wait_for_function("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().includes('12月の記事')")
  assert frames.count()==0 and db.read_bytes()==db_before and doc.read_bytes()==before and not errors,errors
  print('PASS Forger selected SQLite path, shared AirGrid month search and table insertion',flush=True)
  cm.evaluate('(e,path)=>{e.CodeMirror.setValue(path);e.CodeMirror.focus();e.CodeMirror.setSelection({line:0,ch:0},{line:0,ch:path.length})}',path)
  cm.locator('.CodeMirror-line').first.click(button='right');page.get_by_role('menuitem',name='ちょい掘り！',exact=True).click()
  frames.last.get_by_text('articles',exact=True).click();grid=frames.last;grid.get_by_role('textbox',name='超わがまま検索').wait_for()
  grid.locator('.frb-data-row').first.focus();page.keyboard.press('ArrowRight')
  def item(name):return frames.last.locator('.frb-data-choices button').filter(has=page.locator('.frb-json-key',has_text=re.compile('^'+re.escape(name)+'$'))).first
  for field in ['body','body_markdown','notes']:assert item(field).locator('.frb-json-summary').inner_text()=='Markdown',field
  item('plain').click();assert frames.last.locator('.frb-json-preview').inner_text()==markdown;frames.last.get_by_role('button',name='この階層を閉じる').click()
  item('body_markdown').click();item('本文').click();item('章').click();item('節A').click();frames.last.locator('.CodeMirror').wait_for();assert frames.last.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
  frames.last.get_by_role('button',name='この階層の原文を挿入').click();assert cm.evaluate('e=>e.CodeMirror.getValue()')==path+'\n## 節A\n\n**原文**\n\n'
  assert frames.count()==0 and db.read_bytes()==db_before and doc.read_bytes()==before and not errors,errors
  print('PASS Forger SQLite Markdown metadata, plain TEXT, chapter preview and exact insertion',flush=True)
 finally:page.close();child.terminate();child.wait(timeout=5)
 browser.close()
