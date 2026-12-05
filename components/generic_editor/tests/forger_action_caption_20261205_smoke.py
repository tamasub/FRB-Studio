"""Actual editor/Node server, simulated native Action results (no external writes)."""
import json, tempfile, subprocess, pathlib, os, urllib.request, urllib.error, re
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
template=root.parent/'FRB_Launch/examples/forge/qiita_publish/Qiita Publish Template.json'
with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
 d=pathlib.Path(d);doc=d/'doc.json';data=json.loads(template.read_text(encoding='utf8'));doc.write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(d),'--user-root',str(d),'--document',str(doc)],stdout=subprocess.PIPE,text=True)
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
  def setid(value):
   body.evaluate("(e,v)=>{const cm=e.CodeMirror;const i=cm.getValue().split('\\n').findIndex(s=>s.startsWith('qiita_id:'));cm.replaceRange('qiita_id: '+JSON.stringify(v),{line:i,ch:0},{line:i,ch:cm.getLine(i).length},'frb-properties');}",value)
  assert action.inner_text()=='投稿';
  row=page.locator('.frb-doc-property').filter(has=page.locator('.frb-doc-property-key-label',has_text=re.compile('^qiita_id$')));row.locator('.frb-doc-property-value').click();row.locator('input').fill('a'*20);row.locator('input').press('Enter');assert action.inner_text()=='記事更新';setid('  ');assert action.inner_text()=='投稿';setid('');assert action.inner_text()=='投稿'
  # Start normal Action, deliver a successful result through existing native bridge.
  action.click();page.wait_for_function("JSON.parse(window.frbTakeAction()).stage==='api.accepted'");before=raw();page.evaluate("window.frbFinishAction({success:true,message:'投稿完了',property_updates:{qiita_id:'b'.repeat(20)}})");assert action.inner_text()=='記事更新';assert raw()==before.replace('qiita_id: ""','qiita_id: "'+'b'*20+'"');assert json.loads(page.evaluate('window.frbEditorTabState()'))['dirty'];assert json.loads(doc.read_text())==data
  page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'");assert 'b'*20 in json.loads(doc.read_text(encoding='utf8'))['body']
  # Failed action cannot update ID, nor can a result overwrite a concurrent manual ID edit.
  action.click();page.wait_for_function("JSON.parse(window.frbTakeAction()).stage==='api.accepted'");page.evaluate("window.frbFinishAction({success:false,message:'失敗',property_updates:{qiita_id:'c'.repeat(20)}})");assert 'b'*20 in raw()
  action.click();page.wait_for_function("JSON.parse(window.frbTakeAction()).stage==='api.accepted'");setid('d'*20);page.evaluate("window.frbFinishAction({success:true,message:'完了',property_updates:{qiita_id:'c'.repeat(20)}})");assert 'd'*20 in raw() and '書き戻し未完了' in page.locator('#status').inner_text()
  setid('');assert action.inner_text()=='投稿';assert not errors,errors
  print('PASS: live caption, empty/whitespace, result bridge, unchanged body, dirty/save, failure and concurrent-edit protection')
  browser.close()
 finally:child.terminate();child.wait()
