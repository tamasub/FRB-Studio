"""Two actual Generic Editor pages and independent Node servers; no Qt simulation."""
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
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir();assets=base/'images'
 (base/'config/forger_image_roots.json').write_text(json.dumps({'image_roots':{'images_Root_1':str(assets)},'default_image_root':'images_Root_1','variables':{'shared':'共有値'}}),encoding='utf8')
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);children=[]
 def open_doc(name,body):
  target=base/name;target.write_text(json.dumps(dict(original,title=name,body=body),ensure_ascii=False),encoding='utf8')
  child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True);children.append(child)
  page,errors,info=mount(browser,child);return target,page,errors,info
 def paste(page):
  cm(page).evaluate("""e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),c.getLine(c.lastLine()).length);c.focus();const canvas=document.createElement('canvas');canvas.width=20;canvas.height=15;canvas.getContext('2d').fillRect(0,0,20,15);return new Promise(resolve=>canvas.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));c.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));resolve();}));}""")
 def wait_image(page,n):
  page.wait_for_function("n=>document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().split('![画像]').length===n+1",arg=n,timeout=10000)
  page.wait_for_function("()=>[...document.querySelectorAll('.frb-managed-image img')].some(i=>i.complete&&i.naturalWidth===20)",timeout=10000)
 try:
  a,ap,ae,ai=open_doc('A.json','---\ntitle: "Markdown / Table Editor サンプル"\nimage_storage_id: "%title%"\n---\n\n前 %title% 後\n次の文章\n')
  paste(ap);wait_image(ap,1);assert len(list((assets/'Markdown _ Table Editor サンプル').glob('*.png')))==1
  assert 'image_storage_id: "%title%"' in text(ap)
  assert ap.locator('.frb-variable-value').first.inner_text()=='Markdown / Table Editor サンプル'
  b,bp,be,bi=open_doc('Fallback.json','---\ntitle: "Fallback.json"\nimage_storage_id: "%title%"\n---\n\n前 %title% 後\n')
  paste(bp);wait_image(bp,1);assert len(list((assets/'Fallback.json').glob('*.png')))==1
  assert bp.locator('#field_title').count()==0
  value=bp.locator('.frb-doc-property').filter(has=bp.locator('.frb-doc-property-key-label',has_text=re.compile('^title$'))).locator('.frb-doc-property-value');value.click();value.locator('input').fill('新 / タイトル');value.locator('input').press('Enter');assert bp.locator('.frb-variable-value').first.inner_text()=='新 / タイトル'
  print('PASS: actual slash-containing title, property title and live update; original preserved',flush=True)
  def geom(page):
   return cm(page).evaluate(r"""e=>{const c=e.CodeMirror,ls=c.getValue().split('\n'),i=ls.findIndex(l=>l.startsWith('前 ')),s=ls[i],v=document.querySelector('.frb-variable-value'),r=v.getBoundingClientRect(),p=c.charCoords({line:i,ch:s.length-1},'window'),q=c.charCoords({line:i+1,ch:0},'window');return [r.x,r.y,r.width,r.height,p.left,p.top,q.left,q.top,c.getScrollInfo().top]}""")
  def eq(a,b):assert all(abs(x-y)<1.1 for x,y in zip(a,b)),(a,b)
  for page in [ap,bp]:
   # Test both short and long raw tokens through the same in-flow preview.
   page.locator('.frb-variable-value').first.scroll_into_view_if_needed();old=text(page);before=geom(page)
   page.locator('.frb-variable-value').first.click();inp=page.get_by_role('textbox',name='変数のMarkdown原文');assert inp.input_value()=='%title%';eq(before,geom(page));assert text(page)==old
   page.keyboard.press('Escape');assert not inp.count();eq(before,geom(page));assert text(page)==old
  c,cp,ce,ci=open_doc('C.json','---\ntitle: "短"\nauthor: "長い値"\n---\n\n前 %title% 後\n次の文章\n')
  before=geom(cp);cp.locator('.frb-variable-value').first.click();inp=cp.get_by_role('textbox',name='変数のMarkdown原文');eq(before,geom(cp));inp.fill('%author%');eq(before,geom(cp));inp.press('Enter');assert '前 %author% 後' in text(cp);assert cp.locator('.frb-variable-value').first.inner_text()=='長い値';cm(cp).evaluate('e=>e.CodeMirror.undo()');assert '前 %title% 後' in text(cp)
  print('PASS: exact variable footprint, following text and scroll, short/long preview, commit and undo',flush=True)
  def focus_end():cm(cp).evaluate('e=>{const c=e.CodeMirror;c.focus();c.setCursor(c.lastLine(),0)}')
  def menu_items():return cp.locator('.frb-popup-main > button').evaluate_all('es=>es.map(e=>e.getAttribute("aria-label"))')
  focus_end();cp.keyboard.press('/');cp.locator('.frb-popup-main').wait_for();slash=menu_items();assert 'テンプレート' in slash and '宝箱から探索' in slash and 'データソースを探索' not in slash and '貼り付け' in slash
  cp.keyboard.press('Escape');assert not cp.locator('.frb-popup-main').count()
  focus_end();cm(cp).locator('textarea').first.evaluate("e=>e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:220,clientY:440}))");right=menu_items();assert slash[:-1]==right,(slash,right);cp.keyboard.press('Escape')
  focus_end();cp.keyboard.press('/');cp.get_by_role('menuitem',name='テンプレート',exact=True).click();cp.get_by_role('menuitem',name='文書プロパティ',exact=True).click();cp.get_by_role('menuitem',name='%author%',exact=True).click();assert text(cp).endswith('%author%')
  focus_end();cp.keyboard.press('/');cp.get_by_role('menuitem',name='文字 / を入力',exact=True).click();assert text(cp).endswith('/%author%')
  # Keyboard operation starts on a fresh empty line (slash is not a trigger inside a token).
  cm(cp).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),c.getLine(c.lastLine()).length);c.replaceSelection("\\n","end");c.focus()}');cp.keyboard.press('/');cp.get_by_role('menuitem',name='テンプレート',exact=True).evaluate('e=>e.focus({preventScroll:true})',timeout=3000);cp.keyboard.press('Enter');assert cp.evaluate('document.activeElement.getAttribute("aria-label")')=='文書プロパティ',cp.evaluate('({active:document.activeElement.outerHTML.slice(0,400),menus:[...document.querySelectorAll(".frb-popup-menu")].map(e=>e.innerText)})');cp.keyboard.press('Enter');assert cp.evaluate('document.activeElement.getAttribute("aria-label")')=='%title%';cp.keyboard.press('Enter');assert text(cp).endswith('\n%title%')
  print('PASS: same menu descriptors, both entry points, template and literal slash insertion, keyboard branch traversal',flush=True)
  assert not ae and not be and not ce,(ae,be,ce)
 finally:
  browser.close()
  for child in children:child.terminate();child.wait(timeout=10)
