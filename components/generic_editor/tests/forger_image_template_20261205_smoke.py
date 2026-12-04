"""Two actual Generic Editor pages and independent Node servers; no Qt simulation."""
import tempfile, pathlib, json, subprocess, os, sys, urllib.request, urllib.error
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
  a,ap,ae,ai=open_doc('A.json','---\ntitle: "記事A"\n---\n\n本文 %title% %shared%\n`%title%`\n')
  assert ap.locator('.frb-variable-value').all_text_contents()==['記事A','共有値']
  paste(ap);wait_image(ap,1);assert 'image_storage_id:' in text(ap);assert len(list(assets.rglob('*.png')))==1
  print('PASS: clipboard PNG, initial properties, real PNG file and rendered image',flush=True)
  # First paste includes the auto-created properties in the same undo operation.
  cm(ap).evaluate('e=>e.CodeMirror.undo()');assert 'image_storage_id:' not in text(ap) and '![画像]' not in text(ap)
  assert len(list(assets.rglob('*.png')))==1 # no automatic deletion
  cm(ap).evaluate('e=>e.CodeMirror.redo()');wait_image(ap,1)
  paste(ap);wait_image(ap,2);assert len(list(assets.rglob('*.png')))==2
  ap.locator('#save').click();ap.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
  assert '%image_root%/%image_storage_id%/' in json.loads(a.read_text(encoding='utf8'))['body']
  ap.locator('#reset').click()
  ap.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");wait_image(ap,2)
  b,bp,be,bi=open_doc('B.json','---\ntitle: "記事B"\nimage_storage_id: "%title%"\n---\n\n%title%\n')
  paste(bp);wait_image(bp,1);assert len(list((assets/'記事B').glob('*.png')))==1
  assert bp.locator('.frb-variable-value').all_text_contents()==['記事B'];assert ap.locator('.frb-variable-value').all_text_contents()==['記事A','共有値']
  bp.locator('button[aria-label="原文"]').click();assert not bp.locator('.frb-managed-image').count();assert '%title%' in text(bp)
  bp.locator('button[aria-label="Live Preview"]').click();wait_image(bp,1)
  # Context-menu insertion at the end of the document.
  cm(bp).evaluate('e=>{const c=e.CodeMirror;c.focus();c.setCursor(c.lastLine(),0)}')
  cm(bp).locator('textarea').first.evaluate("e=>e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:220,clientY:440}))")
  bp.get_by_role('menuitem',name='テンプレート',exact=True).click()
  bp.get_by_role('menuitem',name='文書プロパティ',exact=True).click()
  bp.get_by_role('menuitem',name='%title%',exact=True).click()
  assert text(bp).count('%title%')==3,text(bp)
  print('PASS: repeated paste, Undo/Redo, persistence/reload, document variable isolation, title folder, source mode, template menu',flush=True)
  cp,pp,ce,ci=open_doc('C.json','---\ntitle: "記事C"\nimage_storage_id: "../escape"\n---\n\n本文\n')
  old=text(pp);paste(pp);pp.wait_for_function("document.querySelector('#status').classList.contains('error')");assert text(pp)==old and not (base/'escape').exists()
  assert not ae and not be and not ce,(ae,be,ce)
  print('PASS: invalid path rejected, source unchanged',flush=True)
 finally:
  browser.close()
  for child in children:child.terminate();child.wait(timeout=10)
