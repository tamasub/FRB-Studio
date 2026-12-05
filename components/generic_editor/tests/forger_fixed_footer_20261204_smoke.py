import tempfile, pathlib, json, subprocess, sqlite3, os, sys, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp);system=base/'launch/config';defs=base/'launch/defs/launch/options';user=base/'user';db=base/'file_index.db';system.mkdir(parents=True);defs.mkdir(parents=True)
 def dump(p,v):p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
 fields=[{'field':'title','caption':'タイトル','type':'text'},{'field':'body','caption':'本文','type':'markdown-editor'}]
 dump(defs/'options_registry.json',{'options':[{'id':'markdown_demo','caption':'Markdown保存実験','dataFile':'markdown_demo.json','viewDef':'defs/launch/options/markdown_view_def.json'}]});dump(defs/'markdown_view_def.json',{'editor':'generic_editor','views':[{'sections':[{'type':'form','dataPath':'$','fields':fields}]}]})
 body='---\ntitle: FRB維新\ndatasource: '+json.dumps(str(db),ensure_ascii=False)+'\n---\n\n# 日本語😀\n\n<box>\n**承認**\n</box>\n\n<fieldset>\n<legend>動作制約</legend>\n- 元の本文\n</fieldset>\n\n<dl>\n  <dt>元の用語</dt>\n  <dd>元の説明</dd>\n</dl>\n\n<details open><summary>JSONサンプル</summary>\n\n```json\n{\n  "read_only": true\n}\n```\n\n</details>\n\n| 項目 | 内容 |\n| --- | --- |\n| 1 | 原文 |\n\n'
 original=json.loads((root.parent/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json').read_text(encoding='utf8'));body=original['body']
 if os.environ.get('FRB_INLINE_VIEWDEF')=='1':
  definition=defs/'markdown_view_def.json';original['view_def']=json.loads(definition.read_text(encoding='utf8'));definition.unlink()
 target=base/'研究 100%.json';dump(target,original);original_bytes=target.read_bytes()
 with sqlite3.connect(db) as c:
  c.execute('create table files(path text,name text,name_fold text,directory text,extension text,root_key text)');c.execute('insert into files values (?,?,?,?,?,?)',('C:/テスト.md','テスト.md','テスト.md','C:/','.md','C:'))
 before=hashlib.sha256(db.read_bytes()).hexdigest();env=dict(os.environ,FRB_DATA_PYTHON=sys.executable)
 child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(system),'--user-root',str(user),'--data-source-db',str(db),'--document',str(target)],stdout=subprocess.PIPE,env=env,text=True)
 try:
  info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';url=origin+'/?token='+info['token'];headers={'X-FRB-Option-Token':info['token']}
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:print('BROWSER',m.text[:300],flush=True) if m.type=='error' else None)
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
   # Simulate the native host's persisted preference query on a fresh page.
   combined=combined.replace('const qs = new URLSearchParams(location.search);',"const qs = new URLSearchParams('editor_heights='+encodeURIComponent(JSON.stringify({body:1500})));" )
   page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('.ge-markdown-host .CodeMirror').first.wait_for(timeout=30000)
   assert page.evaluate("document.documentElement.dataset.documentLayout")=='single-body'
   host=page.locator('#field_body');save=page.locator('#save');reset=page.locator('#reset');cm=host.locator('.CodeMirror').first
   assert page.locator('#field_title').count()==0
   def assert_fixed():
    result=page.evaluate("""()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}};return {vh:innerHeight,y:scrollY,root:document.documentElement.scrollHeight,body:rect('#field_body'),save:rect('#save'),footer:rect('footer'),fields:rect('#fields'),title:rect('main>.heading')}}""")
    assert result['root']<=result['vh']+1 and result['y']==0,result
    assert result['save']['top']>=0 and result['save']['bottom']<=result['vh'] and result['body']['bottom']<=result['footer']['top']+1,result
    assert result['title']['top']>=0 and result['body']['height']>40,result
    assert abs(result['body']['bottom']-result['fields']['bottom'])<=2,result
    assert save.evaluate("e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e}")
    return result
   for w,h in [(800,820),(730,580),(480,420),(400,320),(1100,950)]:
    page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(120);before=assert_fixed()
    cm.evaluate('e=>e.CodeMirror.scrollTo(0,0)');r=cm.bounding_box();page.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2);page.mouse.wheel(0,10000);page.wait_for_timeout(150)
    after=assert_fixed();assert abs(after['save']['top']-before['save']['top'])<=1 and abs(after['title']['top']-before['title']['top'])<=1,(before,after)
    assert cm.evaluate('e=>e.CodeMirror.getScrollInfo().top')>0
    assert host.evaluate("e=>e.style.height===''&&getComputedStyle(e).resize==='none'")
   assert page.evaluate('window.frbEditorCloseState().editorHeights')=={}
   print('PASS: actual Showcase; legacy 1500px preference ignored; body fills remaining height across 5 viewport sizes; title and clickable Save/Reload fixed',flush=True)
   page.set_viewport_size({'width':780,'height':700});page.wait_for_timeout(100)
   cm.evaluate('e=>e.CodeMirror.scrollTo(0,1e6)');page.wait_for_timeout(150)
   first=cm.locator('pre.CodeMirror-line').filter(has_text='H2 — 章').first;last=cm.locator('pre.CodeMirror-line').filter(has_text='H5 — 詳細').first
   a,z=first.bounding_box(),last.bounding_box();before=assert_fixed();top=cm.evaluate('e=>e.CodeMirror.getScrollInfo().top')
   page.mouse.move(a['x']+9,a['y']+a['height']/2);page.mouse.down();page.mouse.move(z['x']+80,z['y']+z['height']/2,steps=12);page.mouse.up();page.wait_for_timeout(300)
   assert 'H3' in cm.evaluate('e=>e.CodeMirror.getSelection()')
   assert abs(first.bounding_box()['y']-a['y'])<=3 and abs(cm.evaluate('e=>e.CodeMirror.getScrollInfo().top')-top)<=3
   assert_fixed();assert not page.evaluate('window.frbEditorCloseState().dirty') and target.read_bytes()==original_bytes
   print('PASS: actual Forger host drag selection remains visible, no document change',flush=True)
   # Right-click near bottom while caret remains at top; menu must not scroll or disappear.
   cm.evaluate("e=>{const c=e.CodeMirror;c.setCursor(0,0);c.focus();c.scrollTo(0,1e6)}");page.wait_for_timeout(250)
   last=cm.locator('pre.CodeMirror-line').filter(has_text='H5 — 詳細').first
   r=last.bounding_box();top=cm.evaluate('e=>e.CodeMirror.getScrollInfo().top');cursor=cm.evaluate('e=>e.CodeMirror.getCursor()')
   page.mouse.click(r['x']+180,r['y']+r['height']/2,button='right');page.wait_for_timeout(300)
   assert page.locator('.frb-popup-main').is_visible();assert abs(cm.evaluate('e=>e.CodeMirror.getScrollInfo().top')-top)<=2;assert abs(last.bounding_box()['y']-r['y'])<=2
   assert cm.evaluate('e=>e.CodeMirror.getCursor()')==cursor and target.read_bytes()==original_bytes
   page.keyboard.press('Escape');assert not page.locator('.frb-popup-main').count();assert_fixed()
   print('PASS: right-click bottom with distant caret, menu stays visible, viewport and source unchanged',flush=True)
   cm.evaluate('e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),0);c.focus()}');page.keyboard.insert_text('検証用本文');assert_fixed();save.click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");assert '検証用本文' in json.loads(target.read_text())['body'];assert not page.evaluate('window.frbEditorCloseState().dirty')
   reset.click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert_fixed();assert host.evaluate("e=>e.style.height===''&&getComputedStyle(e).resize==='none'");assert not errors,errors
   print('PASS: actual button save/reload after scroll; persisted body, auto height, clean close',flush=True)
   b.close()
 finally:child.terminate();child.wait()
