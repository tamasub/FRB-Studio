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
 base=pathlib.Path(tmp);(base/'config').mkdir();(base/'user').mkdir();assets=base/'images'
 (base/'config/forger_image_roots.json').write_text(json.dumps({'image_roots':{'images_Root_1':str(assets)},'default_image_root':'images_Root_1'}),encoding='utf8')
 target=base/'Source.json';target.write_text(json.dumps(dict(original,title='source test',body='---\ntitle: "短"\nauthor: "長い表示の変数の値です。"\nimage_storage_id: "test"\n---\n\n前 %title% 後\n前 %author% 後\n\n前の文章\n\n後の文章\n'),ensure_ascii=False),encoding='utf8')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(base/'config'),'--user-root',str(base/'user'),'--document',str(target)],stdout=subprocess.PIPE,text=True)
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 try:
  page,errors,info=mount(browser,child);page.set_default_timeout(5000)
  maxbtn=page.get_by_role('button',name='原文を最大化',exact=True);minbtn=page.get_by_role('button',name='原文編集を元のサイズに戻す',exact=True)
  def same(a,b):assert all(abs(a[k]-b[k])<1.2 for k in ('x','y','width','height')),(a,b)
  def metrics(inp):return inp.evaluate('e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]')
  def history():return cm(page).evaluate('e=>e.CodeMirror.historySize()')
  def source_snapshot():return (text(page),history())
  def layout():return cm(page).evaluate('e=>{const c=e.CodeMirror;return [c.getScrollInfo().top,c.heightAtLine(c.lastLine(),"local")]}')
  def same_layout(a):assert all(abs(x-y)<1.2 for x,y in zip(a,layout())),(a,layout())
  def unchanged(old):assert source_snapshot()==old,(source_snapshot(),old)
  v=page.locator('.frb-variable-value').first;v2=page.locator('.frb-variable-value').nth(1)
  old=source_snapshot();before_layout=layout();r=v.bounding_box();v.click();inp=page.get_by_role('textbox',name='変数のMarkdown原文');print('short variable metrics',metrics(inp),flush=True);maxbtn.wait_for();same(r,v.bounding_box());maxbtn.click();minbtn.wait_for();assert v.bounding_box()['width']>r['width']+100;assert inp.input_value()=='%title%';unchanged(old);minbtn.click();maxbtn.wait_for();same(r,v.bounding_box());same_layout(before_layout);inp.press('Escape');same(r,v.bounding_box());same_layout(before_layout);unchanged(old);assert not maxbtn.count() and not minbtn.count()
  v2.click();print('long variable metrics',metrics(inp),flush=True);assert not maxbtn.is_visible();inp.fill('%'+('x'*200)+'%');maxbtn.wait_for();inp.fill('%author%');maxbtn.wait_for(state='hidden');inp.press('Escape');unchanged(old)
  v.click();maxbtn.click();inp.fill('%author%');inp.press('Enter');assert '前 %author% 後' in text(page);cm(page).evaluate('e=>e.CodeMirror.undo()');assert text(page)==old[0]
  print('PASS: variable overflow only, dynamic appearance/disappearance, exact restore, no data/history change, expanded edit and undo',flush=True)
  cm(page).evaluate(r"""e=>{const c=e.CodeMirror;const n=c.getValue().split('\n').indexOf('後の文章');c.setCursor(n-1,0);c.focus();const canvas=document.createElement('canvas');canvas.width=500;canvas.height=240;canvas.getContext('2d').fillRect(0,0,500,240);return new Promise(resolve=>canvas.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));c.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));resolve();}));}""")
  page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===500")
  image=page.locator('.frb-managed-image').first;source=image.locator('.frb-image-source-toggle');image.hover();source.click();inp=image.locator('.frb-image-source-input');print('large image metrics',metrics(inp),flush=True);assert not maxbtn.is_visible();inp.press('Escape');assert not maxbtn.count()
  cm(page).evaluate(r"""e=>{const c=e.CodeMirror,ls=c.getValue().split('\n'),i=ls.findIndex(l=>l.startsWith('![画像]'));c.replaceRange(ls[i].slice(0,-1)+' "frb-width=32")',{line:i,ch:0},{line:i,ch:ls[i].length},'+input');}""")
  page.wait_for_function("()=>document.querySelector('.frb-managed-image img')?.naturalWidth===500");image.scroll_into_view_if_needed();r=image.bounding_box();old=source_snapshot();before_layout=layout();png=next(assets.rglob('*.png'));png_hash=hashlib.sha256(png.read_bytes()).digest();image.hover();source.click();print('small image metrics',metrics(inp),flush=True);maxbtn.wait_for();same(r,image.bounding_box());maxbtn.click();minbtn.wait_for();big=image.bounding_box();assert big['width']>r['width']+100 and big['height']>r['height']+100,(r,big);unchanged(old);minbtn.click();maxbtn.wait_for();same(r,image.bounding_box());same_layout(before_layout);maxbtn.click();inp.press('Escape');same(r,image.bounding_box());same_layout(before_layout);unchanged(old);assert hashlib.sha256(png.read_bytes()).digest()==png_hash;assert not maxbtn.count() and not minbtn.count()
  print('PASS: small image expand/restore/Escape, large image no control, original PNG size and source unchanged',flush=True)
  model={'version':1,'rows':[['Name','State'],['A','OK']],'align':['left','left']};raw='```frb-table\n'+json.dumps(model,indent=2)+'\n```\n\n後続の文章'
  cm(page).evaluate("(e,v)=>{const c=e.CodeMirror;c.setValue(v);c.scrollTo(0,0)}",raw);table=page.locator('.frb-table-wrap').first;table.wait_for();table.hover();table.locator('.frb-table-source-toggle').click();panel=page.locator('.frb-grid-source-panel');inp=page.locator('.frb-grid-source-input');maxbtn.wait_for();r=panel.bounding_box();old=source_snapshot();maxbtn.click();minbtn.wait_for();big=panel.bounding_box();assert big['width']>r['width']+100 and big['height']>r['height']+100,(r,big);unchanged(old);minbtn.click();same(r,panel.bounding_box());inp.press('Escape');unchanged(old);assert not maxbtn.count() and not minbtn.count()
  print('PASS: rich table expansion, restoration, no document/history mutation',flush=True)
  assert not errors,errors
 finally:
  browser.close();child.terminate();child.wait(timeout=10)
