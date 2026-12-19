"""Actual Generic Editor, Node host and Chromium: image interaction regression."""
import tempfile, pathlib, json, subprocess, os, sys, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
original=json.loads((root.parent/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json').read_text(encoding='utf8'))

def mount(browser, child, workspace=True):
 info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';headers={'X-FRB-Option-Token':info['token']}
 page=browser.new_page(viewport={'width':850,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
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
 (base/'config/forger_image_roots.json').write_text(json.dumps({'image_roots':{'images_Root_1':str(assets)},'default_image_root':'images_Root_1'}),encoding='utf8')
 target=base/'Image.json';target.write_text(json.dumps(dict(original,title='image test',body='---\ntitle: "画像テスト"\nimage_storage_id: "%title%"\n---\n\n前の文章\n\n後の文章 A\n後の文章 B\n後の文章 C\n'),ensure_ascii=False),encoding='utf8')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True)
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 try:
  page,errors,info=mount(browser,child)
  cm(page).evaluate(r"""e=>{const c=e.CodeMirror;const n=c.getValue().split('\n').indexOf('後の文章 A');c.setCursor(n-1,0);c.focus();const canvas=document.createElement('canvas');canvas.width=300;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='#438c77';ctx.fillRect(0,0,300,180);return new Promise(resolve=>canvas.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));c.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));resolve();}));}""")
  image=page.locator('.frb-managed-image').first;img=image.locator('img');page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===300")
  cm(page).evaluate("e=>e.CodeMirror.scrollTo(null,0)")
  def geometry():
   return cm(page).evaluate(r"""e=>{const c=e.CodeMirror,ls=c.getValue().split('\n'),r=document.querySelector('.frb-managed-image').getBoundingClientRect();return {image:[r.x,r.y,r.width,r.height],before:c.charCoords({line:ls.indexOf('前の文章'),ch:0},'window').top,after:c.charCoords({line:ls.indexOf('後の文章 A'),ch:0},'window').top,scroll:c.getScrollInfo().top}}""")
  def equal(a,b):
   assert all(abs(x-y)<1.1 for x,y in zip(a['image'],b['image'])),(a,b)
   assert all(abs(a[k]-b[k])<1.1 for k in ['before','after','scroll']),(a,b)
  image.evaluate("e=>{window.imageIdentity=e;window.bitmapIdentity=e.querySelector('img')}")
  png=next(assets.rglob('*.png'));png_hash=hashlib.sha256(png.read_bytes()).hexdigest()
  source=image.locator('.frb-image-source-toggle'); grip=image.locator('.frb-image-resize-handle')
  page.mouse.move(0,0);page.wait_for_timeout(150);assert source.evaluate('e=>getComputedStyle(e).opacity')=='0'
  image.hover();page.wait_for_timeout(150);assert source.evaluate('e=>getComputedStyle(e).opacity')=='1'
  old=text(page);before=geometry();source.click();inp=image.locator('.frb-image-source-input');assert inp.is_visible();assert '%image_root%' in inp.input_value();page.wait_for_timeout(200);equal(before,geometry());assert text(page)==old
  source.click();assert not inp.count();page.wait_for_timeout(150);equal(before,geometry());assert text(page)==old
  print('PASS: hover-only source button, explicit open/close, exact image and surrounding geometry',flush=True)
  # Clicking image body and subsequent text lines must not recreate the bitmap/mark.
  image.click(position={'x':80,'y':60});assert not inp.count()
  for _ in range(3):
   for label in ['後の文章 A','後の文章 B','後の文章 C']:
    loc=cm(page).evaluate(r"""(e,label)=>{const c=e.CodeMirror,line=c.getValue().split('\n').indexOf(label),r=c.charCoords({line,ch:2},'window');return {x:r.left,y:(r.top+r.bottom)/2}}""",label)
    page.mouse.click(loc['x'],loc['y']);page.wait_for_timeout(70)
    assert image.evaluate("e=>window.imageIdentity===e&&window.bitmapIdentity===e.querySelector('img')&&e.querySelector('img').complete")
    assert not inp.count();equal(before,geometry())
  cm(page).evaluate(r"e=>{const c=e.CodeMirror,line=c.getValue().split('\n').indexOf('後の文章 B');c.replaceRange('編集', {line,ch:0}, {line,ch:0}, '+input');}")
  assert image.evaluate('e=>window.imageIdentity===e&&window.bitmapIdentity===e.querySelector("img")')
  cm(page).evaluate('e=>e.CodeMirror.undo()');assert text(page)==old
  print('PASS: repeated clicks below image keep original loaded DOM/bitmap and never expose raw source',flush=True)
  # Source edit is undoable and does not modify the PNG.
  image.hover();source.click();inp.fill(inp.input_value().replace('![画像]','![変更]'));page.keyboard.press('Control+Enter');page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.alt==='変更'");assert '![変更]' in text(page)
  cm(page).evaluate('e=>e.CodeMirror.undo()');page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.alt==='画像'");assert text(page)==old
  # Source overlay rejects malformed text and allows cancel.
  image.hover();source.click();inp.fill('bad');page.keyboard.press('Control+Enter');assert inp.get_attribute('aria-invalid')=='true';page.keyboard.press('Escape');assert not inp.count();assert text(page)==old
  print('PASS: source edit/undo, validation and cancel',flush=True)
  def drag(delta):
   image.hover();b=grip.bounding_box();assert b;page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2);page.mouse.down();page.mouse.move(b['x']+b['width']/2+delta,b['y']+b['height']/2+delta*.6,steps=8);page.mouse.up();page.wait_for_timeout(180)
  drag(100);assert text(page)==old,text(page);page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===300");g=geometry();assert abs(g['image'][2]-400)<2 and abs(g['image'][3]-240)<2,g
  drag(-150);assert text(page)==old,text(page);page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===300");g=geometry();assert abs(g['image'][2]-250)<2 and abs(g['image'][3]-150)<2,g
  cm(page).evaluate('e=>e.CodeMirror.undo()');page.wait_for_function("()=>document.querySelector('.frb-managed-image')?.style.width==='400px'");assert text(page)==old;cm(page).evaluate('e=>e.CodeMirror.redo()');page.wait_for_function("()=>document.querySelector('.frb-managed-image')?.style.width==='250px'");assert text(page)==old
  page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");saved=json.loads(target.read_text(encoding='utf8'));assert saved['body']==old and saved['document_layout']['entries'][0]['format']['width']=='250px';page.locator('#reset').click();page.wait_for_function("()=>document.querySelector('#status').textContent==='文書を読み込みました'&&document.querySelector('.frb-managed-image img')?.naturalWidth===300");assert abs(geometry()['image'][2]-250)<2
  assert len(list(assets.rglob('*.png')))==1 and hashlib.sha256(png.read_bytes()).hexdigest()==png_hash
  print('PASS: enlarge/shrink, aspect ratio, one undo/redo per drag, persisted width and unchanged original PNG count',flush=True)
  page.set_viewport_size({'width':500,'height':700});page.wait_for_timeout(200)
  cm(page).evaluate("e=>{const c=e.CodeMirror,r=document.querySelector('.frb-managed-image').getBoundingClientRect(),box=c.getWrapperElement().getBoundingClientRect();c.scrollTo(null,c.getScrollInfo().top+Math.max(0,r.top-box.top-30));}")
  image.hover();page.wait_for_timeout(150);small=geometry();source.click();page.wait_for_timeout(150);equal(small,geometry());source.click();equal(small,geometry())
  print('PASS: source geometry maintained in a narrower viewport',flush=True)
  cm(page).evaluate(r"e=>{const c=e.CodeMirror,ls=c.getValue().split('\n'),line=ls.findIndex(l=>l.startsWith('!['));c.focus();c.setCursor(line,ls[line].length)}")
  assert image.count()==1 and not inp.count()
  page.keyboard.press('Backspace');assert '![画像]' not in text(page),text(page);assert png.exists()
  page.keyboard.press('Control+z');page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===300");assert text(page)==old and image.evaluate('e=>e.style.width')=='250px'
  print('PASS: atomic image can be deleted using Backspace and restored with Undo; PNG remains',flush=True)
  assert not errors,errors
 finally:
  browser.close();child.terminate();child.wait(timeout=10)
