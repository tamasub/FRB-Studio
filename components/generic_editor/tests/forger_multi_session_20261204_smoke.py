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
 page.evaluate("()=>{window.startupReports=[];window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);if(url==='/api/diagnostics/startup'&&r.status===200)window.startupReports.push(JSON.parse(opts.body));return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
 manifest=http('/markdown_assets.mjs')['body']; styles=json.loads(re.search(r'markdownStyles = (\[.*?\]);',manifest,re.S).group(1));scripts=json.loads(re.search(r'markdownScripts = (\[.*?\]);',manifest,re.S).group(1))
 assets={}
 for url in styles+scripts:
  response=http(url)
  if response['status']>=400 and url.endswith('/mermaid.min.js'):continue
  assert response['status']==200,(url,response['status'])
  assets[url]=response['body']
 page.evaluate("""assets=>{const append=document.head.append.bind(document.head);document.head.append=(node)=>{if(node.tagName==='SCRIPT'&&node.getAttribute('src')?.startsWith('/')){const code=assets[node.getAttribute('src')];if(code===undefined){node.onerror();return;}const script=document.createElement('script');script.textContent=code;append(script);node.onload();}else if(node.tagName==='LINK'&&node.getAttribute('href')?.startsWith('/')){const style=document.createElement('style');style.textContent=assets[node.getAttribute('href')];append(style);node.onload();}else append(node);};}""",assets)
 combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/editor.js']);combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';')
 combined=combined.replace('const qs = new URLSearchParams(location.search);', "const qs = new URLSearchParams('workspace_tabs="+('1&startup_trace=1' if workspace else '0')+"');")
 page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('.ge-markdown-host .CodeMirror').first.wait_for(timeout=30000)

 page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
 assert page.locator('#option-buttons').is_visible() != workspace
 if workspace:
  page.wait_for_function("window.startupReports.some(r=>r.kind==='summary')")
  metrics=page.evaluate("window.startupReports.find(r=>r.kind==='summary').metrics")
  assert metrics['success']==1 and metrics['markdown_fields']>=1 and metrics['markdown_chars']>0
  assert metrics['markdown_paint_count']>=1 and metrics['ready_ms']<=metrics['finished_ms']
  for key in ['module_ms','catalog_ms','compose_ms','image_config_ms','css_ms','js_ms','fields_build_ms','markdown_parse_ms','markdown_paint_ms']:
   assert metrics[key]>=0,(key,metrics)
 else:
  assert page.evaluate('window.startupReports.length')==0
 return page,errors,info

def cm(page): return page.locator('#field_body .CodeMirror')
def state(page): return json.loads(page.evaluate('window.frbEditorTabState()'))
def text(page): return cm(page).evaluate('e=>e.CodeMirror.getValue()')
def edit(page,value):
 cm(page).evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}')
 page.keyboard.insert_text(value);page.wait_for_function('JSON.parse(window.frbEditorTabState()).dirty')
def snapshot(page): return cm(page).evaluate('e=>({cursor:e.CodeMirror.getCursor(),scroll:e.CodeMirror.getScrollInfo().top,history:e.CodeMirror.historySize()})')

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir()
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);children=[]
 def open_doc(name,workspace=True):
  target=base/name;target.write_text(json.dumps(dict(original,title=name),ensure_ascii=False),encoding='utf8')
  child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True);children.append(child)
  page,errors,info=mount(browser,child,workspace);return target,page,errors,info
 try:
  af,ap,ae,ai=open_doc('記事A.json');bf,bp,be,bi=open_doc('記事B.json')
  assert ai['port']!=bi['port'] and ai['token']!=bi['token'];ab,bb=af.read_bytes(),bf.read_bytes()
  assert not state(ap)['dirty'] and not state(bp)['dirty']
  edit(ap,'Aだけの未保存編集');ap.wait_for_timeout(200);astate=snapshot(ap)
  bp.bring_to_front();assert not state(bp)['dirty'];edit(bp,'Bだけの編集')
  assert state(ap)['dirty'] and state(bp)['dirty'] and 'Bだけ' not in text(ap) and 'Aだけ' not in text(bp)
  assert af.read_bytes()==ab and bf.read_bytes()==bb
  ap.bring_to_front();assert snapshot(ap)==astate,(snapshot(ap),astate)
  print('PASS: independent ports/tokens, dirty state, same page cursor/scroll/undo after switching',flush=True)
  bp.bring_to_front();bp.keyboard.press('Control+s');bp.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
  assert 'Bだけの編集' in json.loads(bf.read_text(encoding='utf8'))['body']
  assert af.read_bytes()==ab and state(ap)['dirty'] and not state(bp)['dirty']
  ap.bring_to_front();cm(ap).evaluate('e=>e.CodeMirror.undo()');assert 'Aだけの未保存編集' not in text(ap)
  cm(ap).evaluate('e=>e.CodeMirror.redo()');assert 'Aだけの未保存編集' in text(ap)
  ap.locator('#save').click();ap.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
  assert 'Aだけの未保存編集' in json.loads(af.read_text(encoding='utf8'))['body'] and 'Aだけ' not in json.loads(bf.read_text(encoding='utf8'))['body']
  assert not state(ap)['dirty'] and not ap.evaluate('window.frbEditorCloseState().dirty') and not ae and not be,(ae,be)
  assert ap.evaluate("window.startupReports.filter(r=>r.kind==='summary').length")==1
  assert bp.evaluate("window.startupReports.filter(r=>r.kind==='summary').length")==1
  print('PASS: Ctrl+S on B does not save A; A Undo/Redo and separate save work; clean close state',flush=True)
  cf,cp,ce,ci=open_doc('Web単一記事.json',workspace=False);assert cp.locator('#option-buttons button').count()==1 and not ce and not state(cp)['dirty']
  print('PASS: standalone single-document navigation unchanged',flush=True)
 finally:
  browser.close()
  for child in children:child.terminate();child.wait(timeout=10)
