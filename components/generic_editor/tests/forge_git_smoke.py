import json, tempfile, subprocess, pathlib, os, urllib.request, urllib.error, re
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3];sample=root.parent/'FRB_Launch/examples/forge/Git Commit.json'
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d); doc=d/'sample.json';data=json.loads(sample.read_text(encoding="utf8"));data.update(repository_id='',zip_path='',commit_message='');data['view_def']['actions'].append({'id':'draft','caption':'準備中'});doc.write_text(json.dumps(data));downloads=d/'Downloads';downloads.mkdir();(downloads/'日本語.zip').touch();(downloads/'other.txt').touch();[(downloads/f'candidate-{i:02}.zip').touch() for i in range(24)];original=doc.read_bytes()
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(d),'--user-root',str(d),'--document',str(doc),'--downloads',str(downloads),'--git-repositories',json.dumps([{'value':'','label':'選択してください'},{'value':'launch','label':'Launch Test'}])],stdout=subprocess.PIPE,text=True)
 try:
  info=json.loads(child.stdout.readline());url=f'http://127.0.0.1:{info["port"]}/?token={info["token"]}&native=1'
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1100,'height':950});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));
   origin=url.split('/?')[0];headers={'X-FRB-Option-Token':info['token'],'Content-Type':'application/json'}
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
   assert page.locator('header h1').inner_text()=='FRB Forger'
   body=page.locator('#field_body > .ge-markdown-content > .frb-markdown-editor > .CodeMirror');assert body.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
   page.get_by_role('button',name='原文',exact=True).click();assert body.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
   page.get_by_role('button',name='Live Preview',exact=True).click();assert body.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
   page.evaluate("document.documentElement.dataset.editorMode='options'");assert body.evaluate('e=>getComputedStyle(e).fontSize')=='16px'
   page.evaluate("document.documentElement.dataset.editorMode='document'");assert body.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
   print('PASS browser: Forger-only compact Markdown font in both modes, unchanged shared default')
   assert page.locator('#field_title').evaluate('e=>e.readOnly');assert page.locator('#field_body .CodeMirror').evaluate("e=>e.CodeMirror.getOption('readOnly')")
   page.get_by_role('button',name='ロック解除').click();page.locator('#field_title').fill('変更したタイトル');page.get_by_role('button',name='🔓 ロック',exact=True).click();assert page.locator('#field_title').evaluate('e=>e.readOnly')
   # The picker is an overlay, not an expanding field. Compare actual DOM
   # geometry and the main scrollbar before/after open, filter, navigate, close.
   trigger=page.get_by_role('button',name='Keyboarder Ex — ファイル選択')
   page.set_viewport_size({'width':1100,'height':680});trigger.scroll_into_view_if_needed()
   geometry="""()=>({scroll:window.scrollY,height:document.documentElement.scrollHeight,fields:[...document.querySelectorAll('#fields>.field,footer')].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})})"""
   before=page.evaluate(geometry);trigger.click();popup=page.locator('.frb-kex-popup');popup.wait_for();page.get_by_role('button',name='日本語.zip').wait_for()
   assert page.evaluate(geometry)==before, 'open moved main form'
   assert popup.evaluate("e=>getComputedStyle(e).position")=='fixed'
   bounds=popup.bounding_box();assert bounds['width']<=520 and bounds['x']>=0 and bounds['y']>=0 and bounds['y']+bounds['height']<=680
   assert page.get_by_role('button',name='other.txt').count()==0
   assert popup.locator('[data-kex-item]').first.evaluate("e=>getComputedStyle(e).borderTopWidth")=='0px'
   search=page.get_by_placeholder('ファイル名検索');search.press('ArrowDown')
   for _ in range(18):page.keyboard.press('ArrowDown')
   assert popup.locator('.frb-kex-list').evaluate('e=>e.scrollTop')>0
   assert page.evaluate(geometry)==before, 'keyboard list navigation moved main form'
   page.keyboard.press('Escape');assert popup.count()==0 and page.evaluate(geometry)==before
   assert trigger.evaluate('e=>document.activeElement===e')
   trigger.click();search.wait_for();search.fill('日本語');assert page.evaluate(geometry)==before
   search.press('ArrowDown');page.keyboard.press('Enter');assert popup.count()==0
   assert page.locator('#field_zip_path').input_value()==str(downloads/'日本語.zip')
   assert page.evaluate(geometry)==before, 'selection moved main form'
   # Narrow docking width and dark theme keep the popup inside the viewport.
   page.set_viewport_size({'width':360,'height':480});trigger.scroll_into_view_if_needed();before=page.evaluate(geometry)
   page.evaluate("document.documentElement.dataset.theme='dark'");trigger.click();search.wait_for();bounds=popup.bounding_box()
   assert bounds['x']>=0 and bounds['x']+bounds['width']<=360 and bounds['y']>=0 and bounds['y']+bounds['height']<=480
   assert page.evaluate(geometry)==before;page.keyboard.press('Escape');assert page.evaluate(geometry)==before
   page.evaluate("document.documentElement.dataset.theme='light'");page.set_viewport_size({'width':1100,'height':950})
   print('PASS browser: popup stationary layout/scroll, bounded viewport, borderless rows, keyboard/Escape, narrow dark dock')
   page.locator('#field_repository_id').select_option('launch');assert page.get_by_role('button',name='準備中').is_disabled();page.get_by_role('button',name='Git Commit',exact=True).click();page.wait_for_function("document.querySelector('#status').textContent==='実行確認待ち…'");packet=page.evaluate('window.frbTakeAction()');assert isinstance(packet,str);assert packet==page.evaluate('window.frbTakeAction()');envelope=json.loads(packet);assert envelope['stage']=='api.accepted' and envelope['sequence']==1;req=envelope['request'];assert req['snapshot']['title']=='変更したタイトル' and req['snapshot']['zip_path']==str(downloads/'日本語.zip');assert req['action']['show_progress'] and req['action']['show_completion'];assert doc.read_bytes()==original;page.evaluate("window.frbFinishAction({success:true,message:'テスト完了'})");assert page.get_by_role('button',name='Git Commit',exact=True).is_enabled();assert json.loads(page.evaluate('window.frbTakeAction()'))['request'] is None;page.keyboard.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'");assert json.loads(doc.read_text())['title']=='変更したタイトル';assert not errors,errors
   print('PASS browser: lock, Keyboarder Ex file filtering + keyboard selection, unsaved snapshot, action result, Ctrl+S')
   b.close()
 finally: child.terminate();child.wait()
