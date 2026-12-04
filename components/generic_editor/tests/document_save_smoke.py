import tempfile, pathlib, json, subprocess, sqlite3, os, sys, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp);system=base/'launch/config';defs=base/'launch/defs/launch/options';user=base/'user';db=base/'file_index.db';system.mkdir(parents=True);defs.mkdir(parents=True)
 def dump(p,v):p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
 fields=[{'field':'title','caption':'タイトル','type':'text'},{'field':'body','caption':'本文','type':'textarea'},{'field':'note','caption':'備考','type':'markdown-editor'},{'field':'help','caption':'ヘルプ','type':'textarea','readonly':True,'edit':{'readonly':True},'defaultValue':'help'}]
 dump(defs/'options_registry.json',{'options':[{'id':'markdown_demo','caption':'Markdown保存実験','dataFile':'markdown_demo.json','viewDef':'defs/launch/options/markdown_view_def.json'}]});dump(defs/'markdown_view_def.json',{'editor':'generic_editor','views':[{'sections':[{'type':'form','dataPath':'$','fields':fields}]}]})
 body='---\ntitle: FRB維新\ndatasource: '+json.dumps(str(db),ensure_ascii=False)+'\n---\n\n# 日本語😀\n\n<box>\n**承認**\n</box>\n\n<fieldset>\n<legend>動作制約</legend>\n- 元の本文\n</fieldset>\n\n<dl>\n  <dt>元の用語</dt>\n  <dd>元の説明</dd>\n</dl>\n\n<details open><summary>JSONサンプル</summary>\n\n```json\n{\n  "read_only": true\n}\n```\n\n</details>\n\n| 項目 | 内容 |\n| --- | --- |\n| 1 | 原文 |\n\n'
 original={'view_def':str(defs/'markdown_view_def.json'),'title':'FRB','body':body,'note':'**備考**\r\n- [ ] 保存','hidden':{'keep':[1,2]}}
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
   combined=combined.replace('const qs = new URLSearchParams(location.search);',"const qs = new URLSearchParams('editor_heights='+encodeURIComponent(JSON.stringify({body:460})));" )
   page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('.ge-markdown-host .CodeMirror').nth(1).wait_for(timeout=30000)
   assert page.locator('#field_body').evaluate('e=>e.style.height')=='';assert page.locator('#field_note').evaluate('e=>e.style.height')==''
   page.evaluate("document.documentElement.dataset.theme='dark'");page.wait_for_function("[...document.querySelectorAll('.frb-markdown-editor')].every(e=>e.dataset.theme==='dark')");assert page.locator('#field_body .CodeMirror').first.evaluate('e=>getComputedStyle(e).backgroundColor')!='rgb(255, 255, 255)';page.evaluate("document.documentElement.dataset.theme='light'");page.wait_for_function("[...document.querySelectorAll('.frb-markdown-editor')].every(e=>e.dataset.theme==='light')");
   assert target.read_bytes()==original_bytes;print('PASS: actual Generic Editor mounts two Markdown fields, no write on open',flush=True)
   title=page.locator('#field_title');toolbar=page.locator('.forge-document-title>.ge-markdown-bar');prop=page.locator('#field_body .frb-doc-properties-head');tr=title.bounding_box();br=toolbar.bounding_box();pr=prop.bounding_box();assert tr['y']<=br['y'] and br['y']+br['height']<=tr['y']+tr['height'],(tr,br)
   assert 0<=pr['y']-(tr['y']+tr['height'])<=20,(tr,pr);assert page.locator('#field_note>.ge-markdown-bar').count()==1
   print('PASS: compact title-to-properties gap, mode buttons share title row; ordinary fields unchanged',flush=True)
   # Multi-field ViewDef: responsive field sizes, no manual handles, no DataJSON change.
   host=page.locator('#field_body');note=page.locator('#field_note')
   for field in [host,note]:assert field.evaluate("e=>e.style.height===''&&getComputedStyle(e).resize==='none'")
   before_height=host.bounding_box()['height'];page.set_viewport_size({'width':1280,'height':1100});page.wait_for_timeout(100);assert host.bounding_box()['height']>before_height
   page.set_viewport_size({'width':1280,'height':900});page.wait_for_timeout(100)
   state=page.evaluate('window.frbEditorCloseState()');assert state['editorHeights']=={} and not state['dirty'] and not state['saving'];assert target.read_bytes()==original_bytes
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert host.evaluate("e=>e.style.height===''&&getComputedStyle(e).resize==='none'")
   assert page.evaluate('window.frbEditorCloseState().editorHeights')=={};print('PASS: multi-field responsive automatic heights, legacy preference ignored, reload, unchanged DataJSON',flush=True)

   page.evaluate('''()=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;cm.setCursor(cm.lastLine(),0);cm.focus()}''');page.keyboard.press('/');page.locator('.frb-slash-item').filter(has_text='データソースを探索').click();page.locator('.frb-data-choices button').filter(has_text='Launch Index').click();page.locator('.frb-data-choices button').filter(has_text='files').click();page.locator('.frb-data-row').wait_for();page.locator('.frb-data-row').click();page.get_by_role('button',name='表として挿入').click();page.wait_for_function("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().includes('テスト.md')");print('PASS: real SQLite through shared slash/data explorer',flush=True)
   # Edit a grid cell, then click save without Enter.
   page.locator('#field_body .frb-grid td').first.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('変更済み');page.keyboard.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");saved=json.loads(target.read_text());assert saved['note']==original['note'];assert 'テスト.md' in saved['body'] and '変更済み' in saved['body'];assert saved['title']=='FRB';assert saved['hidden']==original['hidden'];assert saved['view_def']==original['view_def'];assert 'help' not in saved;assert '<box>' in saved['body'];assert not page.evaluate('window.frbEditorCloseState().dirty');print('PASS: pending cell commit, JSON persistence, CRLF and UTF-8 exact; saved state clean',flush=True)
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue()") == saved['body'];assert page.locator('.ge-markdown-host .CodeMirror').count()==2;assert page.locator('.frb-data-explorer').count()==1;assert not errors,errors;print('PASS: reload same source, no duplicate command surface',flush=True)
   # Actual Forger host: shared source icon, native drag selection and pending fieldset save.
   bodyhost=page.locator('#field_body');bar=page.locator('.forge-document-title .ge-markdown-bar');source=bar.get_by_role('button',name='原文',exact=True)
   assert source.locator('svg path').get_attribute('d')==bodyhost.locator('.frb-layout-edit svg path').first.get_attribute('d')
   source.click();page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.scrollTo(0,0)")
   coords=page.evaluate("()=>{const cm=document.querySelector('#field_body .CodeMirror').CodeMirror;return [cm.charCoords({line:0,ch:0},'window'),cm.charCoords({line:0,ch:3},'window')]}")
   x,y=coords;page.mouse.move(x['left']+1,(x['top']+x['bottom'])/2);page.mouse.down();page.mouse.move(y['left']+1,(y['top']+y['bottom'])/2,steps=10);page.mouse.up();assert page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.getSelection()")=='---'
   bar.get_by_role('button',name='Live Preview').click();field=bodyhost.locator('.frb-layout-fieldset');field.locator('legend span').click();field.locator('input').fill('保存済みタイトル');field.locator('input').press('Enter')
   field.locator('.frb-fieldset-body').click();page.keyboard.press('Control+a');page.keyboard.insert_text('- 保存済み本文');assert target.read_bytes()!=original_bytes and '保存済みタイトル' not in json.loads(target.read_text())['body'];page.keyboard.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
   final=json.loads(target.read_text());assert final['body']==saved['body'].replace('動作制約','保存済みタイトル').replace('- 元の本文','- 保存済み本文');assert final['hidden']==original['hidden'] and final['note']==original['note'];assert not errors,errors
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert field.locator('legend').inner_text()=='保存済みタイトル';assert '保存済み本文' in field.inner_text();print('PASS: shared source icon, real mouse selection, fieldset pending edit save/reload and unrelated JSON preservation',flush=True)
   # A one-click Box edit and a definition-list field use the same actual save path.
   box=bodyhost.locator('.frb-layout-box .frb-layout-text').first;box.click();assert box.locator('.frb-markdown-compact').count()==1;page.keyboard.press('Control+a');page.keyboard.insert_text('**承認済み**');page.keyboard.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");box_saved=json.loads(target.read_text());assert box_saved['body']==final['body'].replace('**承認**','**承認済み**');assert box_saved['hidden']==original['hidden']
   bodyhost.locator('dd').first.click();inp=bodyhost.get_by_role('textbox',name='説明',exact=True);inp.fill('保存済みの説明');inp.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");dl_saved=json.loads(target.read_text());assert dl_saved['body']==box_saved['body'].replace('元の説明','保存済みの説明');assert dl_saved['hidden']==original['hidden'] and dl_saved['note']==original['note']
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert bodyhost.locator('dd').first.inner_text()=='保存済みの説明';assert not errors,errors;print('PASS: one-click Box and definition-list pending edits saved and reloaded through Forger',flush=True)
   # Exact Forger save path: edited code body, no fence changes, keep other JSON fields.
   page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.setOption('viewportMargin',Infinity)");
   detail=bodyhost.locator('.frb-html-preview').filter(has=page.locator('details'));code=detail.locator('.frb-detail-code');code.scroll_into_view_if_needed();before_rect=detail.bounding_box();code.click();inp=code.locator('textarea');assert inp.input_value()=='{\n  "read_only": true\n}';after=detail.bounding_box();assert all(abs(before_rect[k]-after[k])<=1 for k in ['width','height']),(before_rect,after);inp.fill('{\n  "read_only": false\n}');inp.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')");detail_saved=json.loads(target.read_text());assert detail_saved['body']==dl_saved['body'].replace('"read_only": true','"read_only": false');assert detail_saved['hidden']==original['hidden'] and detail_saved['note']==original['note'];page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");page.evaluate("document.querySelector('#field_body .CodeMirror').CodeMirror.setOption('viewportMargin',Infinity)");assert '"read_only": false' in code.inner_text();assert not errors,errors;print('PASS: details code-only pending Ctrl+S, exact fences, dimensions, reload and unrelated JSON preserved',flush=True)
   if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'],full_page=True)
   b.close()
  assert hashlib.sha256(db.read_bytes()).hexdigest()==before;assert not (user/'markdown_demo.json').exists();print('PASS: source DB unchanged; no User override created',flush=True)
 finally:child.terminate();child.wait()
