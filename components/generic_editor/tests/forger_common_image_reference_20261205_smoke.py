"""Forger bounded source: overflow-gated expansion, layout restore, no canonical mutation."""
import tempfile, pathlib, json, subprocess, os, urllib.request, urllib.error, hashlib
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
 from PIL import Image
 import io
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir();assets=base/'images';assets.mkdir()
 (base/'config/forger_image_roots.json').write_text(json.dumps({'image_roots':{'images_Root_1':str(assets)},'default_image_root':'images_Root_1'}),encoding='utf8')
 png=assets/'local image.png';Image.new('RGB',(200,100),'green').save(png);content=png.read_bytes();original_hash=hashlib.sha256(content).hexdigest()
 raw='前の文章\n\n![](images/local%20image.png "frb-width=48")\n\n![remote](https://example.invalid/icon.png "frb-width=64")\n\n![missing](images/missing.png)\n\n後続の文章'
 target=base/'Source.json';target.write_text(json.dumps(dict(original,title='source test',body=raw),ensure_ascii=False),encoding='utf8')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True)
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 try:
  page,errors,info=mount(browser,child);page.set_default_timeout(5000)
  page.route('https://example.invalid/**',lambda route:route.fulfill(status=200,content_type='image/png',body=content))
  # re-create remote widget after the offline route is installed
  cm(page).evaluate('(e,v)=>{const c=e.CodeMirror;c.setValue("");c.setValue(v);c.scrollTo(0,0)}',raw)
  page.wait_for_function("()=>[...document.querySelectorAll('.frb-managed-image img')].slice(0,2).every(x=>x.naturalWidth===200)")
  frames=page.locator('.frb-managed-image');assert frames.count()==3
  for idx in range(3):
   frame=frames.nth(idx);frame.scroll_into_view_if_needed();frame.hover();before=frame.bounding_box();source=text(page);frame.locator('.frb-image-source-toggle').click();inp=frame.locator('.frb-bounded-source-input');assert inp.is_visible();after=frame.bounding_box();assert all(abs(before[k]-after[k])<1.2 for k in ('x','y','width','height')),(before,after)
   maxbtn=frame.locator('.frb-source-expand');over=inp.evaluate('e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1');assert maxbtn.is_visible()==over
   if over:maxbtn.click();maxbtn.click()
   inp.press('Escape');assert text(page)==source
  for idx in range(2):
   frame=frames.nth(idx);frame.scroll_into_view_if_needed();frame.hover();grip=frame.locator('.frb-image-resize-handle');r=grip.bounding_box();page.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2);page.mouse.down();page.mouse.move(r['x']+r['width']/2+75,r['y']+r['height']/2,steps=6);page.mouse.up();assert frames.nth(idx).bounding_box()['width']>100
  assert hashlib.sha256(png.read_bytes()).hexdigest()==original_hash
  print('PASS: relative / remote / unavailable images share explicit source, geometry and expansion; relative and remote drag resize; disk bytes unchanged',flush=True)
  origin=f'http://127.0.0.1:{info["port"]}';headers={'X-FRB-Option-Token':info['token']}
  def request(value):
   from urllib.parse import urlencode
   try:
    with urllib.request.urlopen(urllib.request.Request(origin+'/api/images/reference?'+urlencode({'path':value}),headers=headers)) as res:return res.status
   except urllib.error.HTTPError as e:return e.code
  assert request('images/local%20image.png')==200 and request(png.as_uri())==200
  assert request('../outside.png')==400 and request('Source.json')==400
  print('PASS: scoped local image API, file URL, traversal and non-image rejection',flush=True)
  assert not errors,errors
 finally:
  browser.close();child.terminate();child.wait(timeout=10)
