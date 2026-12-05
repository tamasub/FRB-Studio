"""Markdown import and safe README HTML: actual Node + Chromium regression."""
import tempfile, pathlib, json, subprocess, os, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]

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
 import shutil,sys,io
 from PIL import Image
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir();(base/'assets').mkdir();(base/'templates/forger').mkdir(parents=True)
 shutil.copy2(root.parent/'FRB_Launch/templates/forger/Forger Document Template.json',base/'templates/forger/Forger Document Template.json')
 png=base/'assets/frb_launch.png';Image.new('RGB',(112,112),'green').save(png);content=png.read_bytes()
 raw=(pathlib.Path(sys.argv[1]).read_text(encoding='utf8') if len(sys.argv)>1 else '<div align="center">\n<img src="assets/frb_launch.png" width="112" />\n<h1>FRB Launch</h1>\n<p><strong>AI協働</strong><br /><sub>小さな文字</sub></p>\n<a href="https://example.com">リンク</a>\n</div>\n\n## 目次\n')
 raw=raw.replace('</div>','<script>window.frbUnsafe=1</script><img src="javascript:alert(1)" onerror="window.frbUnsafe=1" />\n</div>',1)
 target=base/'README.md';target.write_text(raw,encoding='utf8');before=target.read_bytes();output=target.with_suffix('.json')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True)
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 try:
  page,errors,info=mount(browser,child);page.set_default_timeout(7000)
  page.route('https://**/*',lambda route:route.fulfill(status=200,content_type='image/png',body=content))
  assert not output.exists();assert text(page)==raw
  # Split-save chrome: real geometry at normal and narrow viewport sizes.
  for width in (850,500,320):
   page.set_viewport_size({'width':width,'height':600})
   save=page.locator('#save');toggle=page.locator('#save-format');menu=page.locator('#save-menu')
   a=save.bounding_box();b=toggle.bounding_box();icon=toggle.locator('svg').bounding_box()
   assert abs(a['x']+a['width']-b['x'])<0.5 and abs(a['y']-b['y'])<0.5 and abs(a['height']-b['height'])<0.5,(a,b)
   assert b['width']==21 and abs(icon['x']+icon['width']/2-(b['x']+b['width']/2))<=0.6 and abs(icon['y']+icon['height']/2-(b['y']+b['height']/2))<=0.6,(b,icon)
   toggle.click();m=menu.bounding_box();assert m['x']>=0 and m['y']>=0 and m['x']+m['width']<=width+0.5 and m['y']+m['height']<b['y'],(m,b)
   assert menu.locator('button svg:visible').count()==2
   assert menu.locator('button').nth(1).evaluate('e=>parseFloat(getComputedStyle(e).borderTopWidth)')==1
   page.keyboard.press('Escape');assert menu.is_hidden() and toggle.get_attribute('aria-expanded')=='false'
  page.set_viewport_size({'width':850,'height':1000})
  print('PASS: split save geometry, centered chevron, menu icons and separator at 850/500/320px',flush=True)
  frame=page.locator('.frb-readme-preview').first;frame.wait_for();assert frame.locator('h1').inner_text()=='FRB Launch';assert frame.locator('.frb-readme-html > div').evaluate('e=>e.style.textAlign')=='center'
  page.wait_for_function("document.querySelector('.frb-readme-html img').naturalWidth===112")
  assert frame.locator('script,[onerror],[src^=javascript]').count()==0;assert not page.evaluate('window.frbUnsafe')
  frame.scroll_into_view_if_needed();frame.hover();before_rect=frame.bounding_box();frame.locator('.frb-block-edit').click();inp=frame.locator('.frb-bounded-source-input');assert inp.is_visible();after_rect=frame.bounding_box();assert all(abs(before_rect[k]-after_rect[k])<1.2 for k in ('width','height')),(before_rect,after_rect)
  assert inp.input_value()==raw.split('</div>',1)[0]+'</div>';inp.press('Escape');assert text(page)==raw
  assert page.evaluate('window.frbEditorFind()') is True
  find=page.get_by_role('textbox',name='文書内検索');find.fill('FRB Launch');assert page.locator('.frb-find-status').inner_text().split(' / ')[1]!='0'
  find.press('Escape');assert find.is_hidden() and not state(page)['dirty'] and text(page)==raw
  print('PASS: native find bridge; original document remains clean',flush=True)
  # Normal save keeps Markdown and never creates a JSON file.
  page.evaluate('window.frbEditorSave()');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");assert target.read_bytes()==before and not output.exists()
  print('PASS: normal Markdown save preserves source bytes',flush=True)
  def choose(fmt):
   page.locator('#save-format').click();page.locator('#save-menu button[data-format="'+fmt+'"]').click()
  def wait_saved(): page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
  def wait_dialog():
   d=page.locator('.forge-save-confirm');d.wait_for();return d
  # Existing destination: cancel means neither source nor destination changes.
  output.write_text('existing',encoding='utf8');page.set_viewport_size({'width':500,'height':600})
  choose('json');d=wait_dialog();assert '同名ファイル' in d.inner_text();d.get_by_role('button',name='キャンセル').click();assert output.read_text()=='existing';assert target.read_bytes()==before
  page.wait_for_function("document.querySelector('#status').textContent==='保存をキャンセルしました'");output.unlink()
  print('PASS: format conversion collision confirmation and cancel',flush=True)
  # Rich table degradation: show actual loss and preserve unsaved text on cancel.
  rich='\n\n```frb-table\n'+json.dumps({'version':1,'rows':[['A'],['B']],'align':['left'],'sizes':{'rows':[20,None],'cols':[120]}})+'\n```\n'
  cm(page).evaluate('(e,v)=>{const c=e.CodeMirror;c.replaceRange(v,{line:c.lastLine(),ch:c.getLine(c.lastLine()).length})}',rich)
  page.evaluate('window.frbEditorSave()');d=wait_dialog();assert '列幅・行高' in d.inner_text();d.get_by_role('button',name='キャンセル').click();assert target.read_bytes()==before and state(page)['dirty'];assert 'frb-table' in text(page)
  page.evaluate('window.frbEditorSave()');d=wait_dialog();d.get_by_role('button',name='Forger形式で保存する',exact=True).click();wait_saved();assert json.loads(output.read_text())['body'].endswith(rich);assert target.read_bytes()==before;assert page.locator('#form-title').inner_text()=='README.json'
  print('PASS: loss warning, cancel and redirect to lossless Forger save',flush=True)
  choose('md');d=wait_dialog();assert '同名ファイル' in d.inner_text() and '列幅・行高' in d.inner_text();d.get_by_role('button',name='Markdown形式で保存する',exact=True).click();wait_saved();assert page.locator('#form-title').inner_text()=='README.md';assert '| A |' in target.read_text() and 'frb-table' not in target.read_text();assert 'frb-table' not in text(page);assert json.loads(output.read_text())['body'].endswith(rich)
  assert not errors,errors
  print('PASS: explicit Markdown conversion, refreshed UI and preserved original JSON',flush=True)
 finally:
  browser.close();child.terminate();child.wait(timeout=10)
