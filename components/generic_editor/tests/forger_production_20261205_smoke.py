"""Actual editor/Node server, simulated native Action results (no external writes)."""
import json, tempfile, subprocess, pathlib, os, urllib.request, urllib.error, re
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
template=root.parent/'FRB_Launch/templates/forger/Qiita Article Template.json'
with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
 d=pathlib.Path(d);(d/'config').mkdir();(d/'defaults').mkdir();(d/'defaults/forger_actions.json').write_bytes((template.parents[2]/'defaults/forger_actions.json').read_bytes());(d/'config/forger_image_roots.json').write_text(json.dumps({'image_roots':{'images_Root_FRB_Images':str(d/'assets'),'other':str(d/'other')},'default_image_root':'images_Root_FRB_Images'}));doc=d/'doc.json';data=json.loads(template.read_text(encoding='utf8'));doc.write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(d/'config'),'--user-root',str(d),'--document',str(doc)],stdout=subprocess.PIPE,text=True)
 try:
  info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}'
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  headers={'X-FRB-Option-Token':info['token'],'Content-Type':'application/json'}
  def http(path,method='GET',body=None):
   req=urllib.request.Request(origin+path,headers=headers,data=body.encode('utf8') if body else None,method=method)
   try:res=urllib.request.urlopen(req,timeout=30)
   except urllib.error.HTTPError as e:res=e
   return {'status':res.code,'body':res.read().decode('utf8')}
  page.expose_function('hostRequest',http)
  source=http('/')['body'];source=re.sub(r'<script type="module" src="/editor.js"></script>','',source).replace('<link rel="stylesheet" href="/editor.css"/>','<style>'+http('/editor.css')['body']+'</style>');page.set_content(source)
  page.evaluate("()=>{window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
  manifest=http('/markdown_assets.mjs')['body'];styles=json.loads(re.search(r'markdownStyles = (\[.*?\]);',manifest,re.S).group(1));scripts=json.loads(re.search(r'markdownScripts = (\[.*?\]);',manifest,re.S).group(1));assets={u:http(u)['body'] for u in styles+scripts if not u.endswith('/mermaid.min.js')}
  page.evaluate("""assets=>{const append=document.head.append.bind(document.head);document.head.append=(node)=>{const url=node.getAttribute('src')||node.getAttribute('href');if(url?.startsWith('/')){if(!(url in assets)){node.onerror();return;}const isScript=node.tagName==='SCRIPT';const copy=document.createElement(isScript?'script':'style');copy.textContent=assets[url];append(copy);node.onload();}else append(node);};}""",assets)
  combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/editor.js']);combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const qs = new URLSearchParams(location.search);","const qs = new URLSearchParams('native=1');").replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';');page.add_script_tag(content='(()=>{'+combined+'\n})();');page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'",timeout=15000)
  action=page.locator('.forge-action');body=page.locator('#field_body .CodeMirror').first
  def raw():return body.evaluate('e=>e.CodeMirror.getValue()')
  def row(key):return page.locator('.frb-doc-property').filter(has=page.locator('.frb-doc-property-key-label',has_text=re.compile('^'+key+'$')))
  assert action.inner_text()=='Qiita投稿'
  # Property selection and copy use the shared menu, without changing the source.
  assert page.locator('#field_title').count()==0
  assert page.locator('main>.heading>.ge-markdown-bar').count()==1
  assert page.locator('#field_body>.ge-markdown-bar').count()==0
  page.evaluate("()=>{window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>window.copied.push(t)}})}")
  v=row('image_root').locator('.frb-doc-property-value');before=raw();r=v.bounding_box()
  v.click(button='right');page.locator('.frb-popup-main [data-command=copy]').click();assert page.evaluate('window.copied.at(-1)')=='%images_Root_FRB_Images%';assert raw()==before
  v.click();f=page.locator('.frb-property-choice-layer .studio-smart-search-candidate-filter');f.wait_for();opt=page.locator('.frb-property-choice-layer [role=option]').filter(has_text='%other%');opt.click(button='right');page.locator('.frb-popup-main [data-command=copy]').click();assert page.evaluate('window.copied.at(-1)')=='%other%';assert f.is_visible() and raw()==before;f.press('Escape')
  # Actual native drag on the value, not JS-created selection.
  v=row('image_root').locator('.frb-doc-property-value');r=v.bounding_box();page.mouse.move(r['x']+2,r['y']+r['height']/2);page.mouse.down();page.mouse.move(r['x']+120,r['y']+r['height']/2,steps=10);page.mouse.up();selected=page.evaluate('getSelection().toString()');assert selected and '%images_Root_FRB_Images%'.startswith(selected),repr(selected);page.keyboard.press('Control+c');assert page.evaluate('window.copied.at(-1)')==selected;assert raw()==before
  page.evaluate('getSelection().removeAllRanges()')
  print('PASS: header toolbar; raw property and Combo copy, actual drag selection, no document mutation',flush=True)
  def choose(key,search):
   row(key).locator('.frb-doc-property-value').click();f=page.locator('.frb-property-choice-layer .studio-smart-search-candidate-filter');f.wait_for();f.fill(search);f.press('Enter');page.wait_for_timeout(100)
  y=row('qiita_id').bounding_box()['y'];row('image_root').locator('.frb-doc-property-value').click();f=page.locator('.frb-property-choice-layer .studio-smart-search-candidate-filter');f.wait_for();assert row('qiita_id').bounding_box()['y']==y;f.fill('other');f.press('Enter');assert '%other%' in raw()
  choose('image_root','images_Root_FRB_Images');assert '%images_Root_FRB_Images%' in raw()
  row('actions').locator('.frb-doc-tag button').click();assert action.count()==0
  choose('actions','qiita');assert action.inner_text()=='Qiita投稿'
  row('qiita_id').locator('.frb-doc-property-value').click();inp=row('qiita_id').locator('input');inp.fill('');inp.press('0');assert inp.input_value()=='0';inp.fill('');inp.press('Enter')
  def start_action():
   action.click();page.wait_for_function("JSON.parse(window.frbTakeAction()).stage==='api.accepted'")
   return page.evaluate("JSON.parse(window.frbTakeAction()).request")
  def finish(success=True,qiita_id='b'*20):
   page.evaluate("r=>window.frbFinishAction(r)",{'success':success,'message':'投稿完了' if success else '投稿失敗','property_updates':{'qiita_id':qiita_id}})
  def dirty():return page.evaluate("JSON.parse(window.frbEditorTabState()).dirty")
  def status():return page.locator('#status').inner_text()
  def append_body(text):body.evaluate("(e,t)=>{const c=e.CodeMirror;c.replaceRange(t,{line:c.lastLine(),ch:c.getLine(c.lastLine()).length})}",text)
  # POST success saves both the submitted body and the returned ID, with no manual saving.
  append_body('公開対象の本文')
  before=doc.read_bytes();request=start_action();assert request['action']['auto_save_property_updates'] is True
  assert doc.read_bytes()==before
  finish();assert action.inner_text()=='Qiita記事更新'
  saved=doc.read_bytes();assert json.loads(saved)['body']==raw();assert 'b'*20 in raw();assert '公開対象の本文' in raw();assert not dirty();assert '自動保存完了' in status()
  # Next action carries the stored ID. Failure never writes returned properties.
  request=start_action();assert 'b'*20 in request['snapshot']['body'];finish(False,'c'*20)
  assert doc.read_bytes()==saved and 'c'*20 not in raw() and not dirty()
  # Changes made during the action must not silently be committed.
  start_action();append_body('処理中変更');finish()
  assert doc.read_bytes()==saved and '処理中変更' in raw() and dirty();assert '自動保存未完了' in status()
  page.locator('#save').click();page.wait_for_function("!JSON.parse(window.frbEditorTabState()).dirty");assert json.loads(doc.read_bytes())['body']==raw()
  print('PASS: publish result automatically persists ID and submitted body; next action uses ID; failed action and concurrent edits do not save',flush=True)
  # Paste same image twice through actual Node service; the PNG lives only once.
  for i in range(2):
   body.evaluate("""e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),c.getLine(c.lastLine()).length);c.focus();const canvas=document.createElement('canvas');canvas.width=20;canvas.height=15;canvas.getContext('2d').fillRect(0,0,20,15);return new Promise(resolve=>canvas.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));c.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));resolve();}));}""")
   page.wait_for_function("n=>document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().split('![画像]').length===n+1",arg=i+1,timeout=10000)
  files=list((d/'assets').rglob('*.png'));assert len(files)==1,files;assert raw().count(files[0].name)==2;assert 'image_storage_id:' not in raw()
  # Protect against writing over changes made outside Forger while posting.
  start_action();external=json.loads(doc.read_bytes());external['external_change']=True;doc.write_text(json.dumps(external,ensure_ascii=False),encoding='utf8');external_bytes=doc.read_bytes()
  finish();assert doc.read_bytes()==external_bytes;assert '自動保存未完了' in status();assert dirty()
  assert not errors,errors
  print('PASS: production registry, combo overlay, selection/remove, numeric zero, caption/result, hash paste dedup, external revision guard')
  browser.close()
 finally:child.terminate();child.wait()
