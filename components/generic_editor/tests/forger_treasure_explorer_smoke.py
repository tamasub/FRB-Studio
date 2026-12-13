"""Actual Forger + Node host; only upstream Qiita HTTP is mocked."""
import tempfile, pathlib, json, subprocess, os, sys, urllib.request, urllib.error, re
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
original=json.loads((root.parent/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json').read_text(encoding='utf8'))

def mount(browser, child, workspace=True):
 info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';headers={'X-FRB-Option-Token':info['token']}
 page=browser.new_page(viewport={'width':850,'height':700});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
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
 combined=combined.replace('const qs = new URLSearchParams(location.search);', "const qs = new URLSearchParams('workspace_tabs="+('1' if workspace else '0')+"');")
 page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('.ge-markdown-host .CodeMirror').first.wait_for(timeout=30000)

 page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
 assert page.locator('#option-buttons').is_visible() != workspace
 return page,errors,info

def cm(page): return page.locator('#field_body .CodeMirror')
def state(page): return json.loads(page.evaluate('window.frbEditorTabState()'))
def text(page): return cm(page).evaluate('e=>e.CodeMirror.getValue()')
def edit(page,value):
 cm(page).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}')
 page.keyboard.insert_text(value);page.wait_for_function('JSON.parse(window.frbEditorTabState()).dirty')
def snapshot(page): return cm(page).evaluate('e=>({cursor:e.CodeMirror.getCursor(),scroll:e.CodeMirror.getScrollInfo().top,history:e.CodeMirror.historySize()})')

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'UserConfig').mkdir();(base/'UserData').mkdir();(base/'defaults').mkdir()
 box=root.parent/'FRB_Launch/defaults/frb_treasure_box.json'
 (base/'defaults/frb_treasure_box.json').write_bytes(box.read_bytes())
 personal=json.loads(box.read_text(encoding='utf8'));personal['data_sources'][0]['url']='https://qiita.com/api/v2/users/example/items'
 personal['data_sources'].append(dict(personal['data_sources'][0],caption='大量記事テスト',url='https://qiita.com/api/v2/users/large/items'))
 (base/'UserData/frb_treasure_box.json').write_text(json.dumps(personal,ensure_ascii=False),encoding='utf8')
 (base/'UserConfig/blog_publish.json').write_text(json.dumps({'qiita_credentials':str(base/'no-credentials.json')}),encoding='utf8')
 target=base/'Article.json';before='---\ntitle: "Test"\n---\n\n## 関連記事\n\n';target.write_text(json.dumps(dict(original,body=before),ensure_ascii=False),encoding='utf8')
 rows=[{'id':'old','title':'旧記事','created_at':'2026-11-01T12:00:00+09:00','updated_at':'2026-12-03T10:00:00+09:00','page_views_count':100,'body':'検索の対象','url':'https://qiita.com/example/items/old'}, {'id':'new','title':'新記事','created_at':'2026-12-05T12:00:00+09:00','updated_at':'2026-12-05T12:00:00+09:00','page_views_count':2,'body':'別の本文','url':'https://qiita.com/example/items/new'}, {'id':'none','title':'閲覧数なし','created_at':'2026-12-01T12:00:00+09:00','updated_at':'2026-12-02T12:00:00+09:00','page_views_count':None,'body':'秘密の検索語','url':'https://qiita.com/example/items/none'}]
 pre=base/'mock.mjs';pre.write_text( 'globalThis.fetch=async (u,o)=>{if(u.hostname!=="qiita.com"||u.searchParams.get("per_page")!=="100")throw Error("Unexpected request");const rows='+json.dumps(rows,ensure_ascii=False)+';if(u.pathname==="/api/v2/users/example/items")return new Response(JSON.stringify(rows));if(u.pathname==="/api/v2/users/large/items"){const page=Number(u.searchParams.get("page"));const items=Array.from({length:141},(_,i)=>({...rows[0],id:String(i),title:"記事"+i}));return new Response(JSON.stringify(items.slice((page-1)*100,page*100)));}throw Error("Unexpected path");};',encoding='utf8')
 child=subprocess.Popen(['node','--import',pre.as_uri(),str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'UserConfig'),'--document',str(target)],stdout=subprocess.PIPE,text=True)
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 try:
  page,errors,info=mount(browser,child,workspace=False)
  page.set_default_timeout(8000)
  cm(page).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}')
  page.keyboard.press('/')
  assert page.get_by_role('menuitem',name='データソースを探索',exact=True).count()==0
  page.get_by_role('menuitem',name='宝箱から探索',exact=True).click()
  dialog=page.locator('dialog.frb-treasure-explorer[open]');dialog.get_by_role('button',name='Qiita記事一覧').click()
  result=dialog.locator('.frb-json-result-row');result.first.wait_for()
  def titles():return result.locator('span:nth-child(2)').all_text_contents()
  assert titles()==['新記事','旧記事','閲覧数なし'],titles()
  result.nth(1).click(button='right');page.get_by_role('menuitem',name='記事参照',exact=True).click()
  preview=page.locator('.frb-airgrid-window').first;preview.locator('.CodeMirror').wait_for(timeout=15000)
  assert '旧記事' in preview.locator('.frb-airgrid-head').inner_text() and '検索の対象' in preview.inner_text()
  assert preview.locator('.CodeMirror').evaluate('e=>e.CodeMirror.getOption("readOnly")') is True
  preview.get_by_role('button',name='この階層を閉じる').click();assert not page.locator('.frb-airgrid-window').count()
  assert dialog.is_visible() and text(page)==before and '0件選択' in dialog.inner_text()
  print('PASS: Forger Treasure row preview leaves edit text and selections intact',flush=True)
  assert result.nth(2).locator('.frb-data-number').inner_text()==''
  assert '2026/12/05 12:00' in result.first.inner_text()
  assert result.nth(1).locator('span:nth-child(3)').inner_text()=='2026/12/03 10:00'
  assert dialog.get_by_role('button',name='投稿日 ソート').inner_text()=='投稿日 ▼'
  # Match Files List typography and compact controls without changing column definitions.
  density=dialog.evaluate("""e=>{const measure=s=>{const n=e.querySelector(s),c=getComputedStyle(n);return {font:parseFloat(c.fontSize),height:n.getBoundingClientRect().height}};return {title:measure('.frb-data-title strong'),row:measure('.frb-json-result-row'),header:measure('.frb-json-result-header'),search:measure('.frb-data-search textarea'),button:measure('.frb-wls-output-split .frb-data-primary:not(.frb-wls-output-arrow)'),meta:measure('.frb-data-controls>span'),nav:measure('.frb-data-nav'),back:measure('.frb-data-nav>button')}}""")
  assert density['title']['font']==14 and density['row']['font']==12 and density['search']['font']==12 and density['button']['font']==12 and density['meta']['font']==11,density
  assert 22<=density['row']['height']<=26 and density['header']['height']<=28 and density['search']['height']<=28 and 24<=density['button']['height']<=28,density
  assert density['nav']['height']>=density['back']['height']+8,density
  print('PASS: compact Treasure Box geometry',density,flush=True)
  # Resize down: the outer dialog must not scroll, while the footer remains visible.
  for height in [700,480,360]:
   page.set_viewport_size({'width':850,'height':height})
   geometry=dialog.evaluate('e=>{const f=e.querySelector(".frb-wls-output-split"),r=f.getBoundingClientRect(),g=e.querySelector(".frb-data-list");return {outer:e.scrollHeight-e.clientHeight,footer:r.bottom,viewport:innerHeight,grid:g.clientHeight}}')
   assert geometry['outer']<=1 and geometry['footer']<=height and geometry['grid']>0,geometry
  page.set_viewport_size({'width':850,'height':700})
  dialog.get_by_role('button',name='投稿日 ソート').click();assert titles()==['閲覧数なし','旧記事','新記事']
  dialog.get_by_role('button',name='投稿日 ソート').click();assert titles()==['新記事','旧記事','閲覧数なし']
  result.first.click();dialog.get_by_role('button',name='閲覧数 ソート').click();assert titles()==['新記事','旧記事','閲覧数なし'];dialog.get_by_role('button',name='閲覧数 ソート').click();assert titles()==['旧記事','新記事','閲覧数なし'];assert result.nth(1).get_attribute('aria-pressed')=='true'
  search=dialog.get_by_role('textbox',name='超わがまま検索');search.fill('(');search.press('Enter');msg=dialog.locator('.frb-data-message.error');msg.wait_for();assert msg.inner_text().strip() and msg.get_attribute('role')=='alert';assert msg.evaluate('e=>e.getBoundingClientRect().bottom<=innerHeight && e.scrollWidth<=e.clientWidth+1');print('PASS: invalid search error visible in explorer',flush=True)
  search.fill('検索の対象');search.press('Enter');assert titles()==['旧記事'];result.first.click();search.fill('');search.press('Enter');assert '2件選択' in dialog.inner_text()
  dialog.get_by_role('button',name='選択結果を挿入').click();page.wait_for_function("!document.querySelector('dialog.frb-treasure-explorer[open]')");expected=before+'- [旧記事](https://qiita.com/example/items/old)\n- [新記事](https://qiita.com/example/items/new)';assert text(page)==expected,repr(text(page))
  cm(page).evaluate('e=>e.CodeMirror.undo()');assert text(page)==before
  cm(page).evaluate('e=>e.CodeMirror.redo()');assert text(page)==expected
  page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'");assert json.loads(target.read_text(encoding='utf8'))['body']==expected
  # Right-click shares the same command menu. Cancel must not edit the document.
  cm(page).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}')
  cm(page).click(button='right',position={'x':30,'y':100});assert page.get_by_role('menuitem',name='データソースを探索',exact=True).count()==0;page.get_by_role('menuitem',name='宝箱から探索',exact=True).click();dialog.get_by_role('button',name='Qiita記事一覧').click();dialog.locator('.frb-json-result-row').first.wait_for();assert titles()==['新記事','旧記事','閲覧数なし'];dialog.get_by_role('button',name='閉じる').click();assert text(page)==expected
  # More than one result page, horizontal and vertical grid scrolling at a small height.
  cm(page).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}')
  cm(page).locator('textarea').first.evaluate("e=>e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:220,clientY:300}))")
  page.get_by_role('menuitem',name='宝箱から探索',exact=True).click();dialog.get_by_role('button',name='大量記事テスト').click();result.first.wait_for()
  assert '141 / 141件ヒット' in dialog.inner_text()
  page.set_viewport_size({'width':850,'height':360})
  geometry=dialog.evaluate('e=>{const g=e.querySelector(".frb-data-list"),b=e.querySelector(".frb-wls-output-split").getBoundingClientRect();return {outer:e.scrollHeight-e.clientHeight,vertical:g.scrollHeight-g.clientHeight,horizontal:g.scrollWidth-g.clientWidth,bottom:b.bottom}}')
  assert geometry['outer']<=1 and geometry['vertical']>0 and geometry['horizontal']>0 and geometry['bottom']<=360,geometry
  page.set_viewport_size({'width':850,'height':480})
  dialog.locator('.frb-data-list').evaluate('e=>{e.scrollTop=0;e.scrollLeft=0}')
  result.first.locator('span:nth-child(2)').click();dialog.get_by_role('button',name='次へ ›').click();assert result.count()==41
  assert dialog.get_by_role('button',name='選択結果を挿入').is_visible() and dialog.get_by_role('button',name='選択結果を挿入').is_enabled()
  dialog.get_by_role('button',name='閉じる').click()
  assert text(page)==expected
  assert not errors,errors
  print('PASS: slash menu, configured source, actual Node request, computed dates/null, header sort, search/selection, template insertion, undo/redo/save, 141 rows and fixed footer')
 finally:
  browser.close();child.terminate();child.wait()
