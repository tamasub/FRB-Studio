import tempfile, pathlib, json, subprocess, sqlite3, os, sys, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp);system=base/'launch/config';defs=base/'launch/defs/launch/options';user=base/'user';db=base/'file_index.db';system.mkdir(parents=True);defs.mkdir(parents=True)
 def dump(p,v):p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
 original=json.loads((root/'components/markdown_editor/tests/fixtures/forger_table_ime.json').read_text(encoding='utf-8'))
 # Two references to the same image: independent format identities.
 image='![画像](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh9sAAAAASUVORK5CYII=)'
 original['body']+='\n'+image+'\n\n'+image+'\n'
 target=base/'Forger Document.json';dump(target,original);original_bytes=target.read_bytes()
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
   page.add_script_tag(content='(()=>{'+combined+'\n})();');page.locator('#field_body .frb-grid').wait_for(timeout=10000)
   page.set_default_timeout(5000);assert target.read_bytes()==original_bytes
   cell=page.locator('#field_body .frb-grid [data-row="3"][data-col="0"]');cell.click();cdp=page.context.new_cdp_session(page)
   cdp.send('Input.imeSetComposition',{'text':'こうにゅうきんがく','selectionStart':9,'selectionEnd':9});cdp.send('Input.insertText',{'text':'購入金額'});page.keyboard.press('Control+s')
   page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
   saved=json.loads(target.read_text(encoding='utf-8'));expected=json.loads(original['body'].split('```frb-table\n')[1].split('\n```')[0]);expected['rows'][3][0]='購入金額';actual=json.loads(saved['body'].split('```frb-table\n')[1].split('\n```')[0]);assert actual==expected,(actual,expected);assert saved['view_def']==original['view_def']
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'");assert cell.get_attribute('title')=='購入金額'
   print('PASS: actual Forger Node host, selected-cell IME, Ctrl+S pending draft, disk JSON and reload',flush=True)
   button=page.get_by_role('button',name='箇条書き記号の設定');button.click();dialog=page.get_by_role('dialog',name='箇条書き記号の設定');dialog.get_by_role('textbox',name='Level 1',exact=True).fill('◆');dialog.get_by_role('button',name='適用').click();assert target.read_bytes()!=original_bytes and json.loads(target.read_text(encoding='utf-8'))==saved
   button.click();assert dialog.get_by_role('textbox',name='Level 1',exact=True).input_value()=='◆';dialog.get_by_role('button',name='標準に戻す').click();dialog.get_by_role('button',name='適用').click();assert not errors,errors
   print('PASS: real settings dialog, change/reset, unchanged file',flush=True)
   # Layout controls run through the same save/reload path. Markdown body is unchanged.
   cell.click(button='right');page.get_by_role('menuitem',name='表のサイズ・配置').click()
   layout=page.get_by_role('dialog',name='表のサイズ・配置')
   layout.get_by_label('表の幅（px または %）').fill('65%')
   layout.get_by_label('表全体の配置').select_option('center')
   layout.get_by_label('選択列の幅（px）').fill('180')
   layout.get_by_label('選択行の最小高さ（px）').fill('70')
   layout.get_by_label('選択セルの上下位置').select_option('bottom')
   layout.get_by_role('button',name='適用').click()
   grid=page.locator('#field_body .frb-grid-table').first
   assert grid.evaluate("e=>e.style.width")=='65%'
   assert cell.evaluate("e=>e.style.verticalAlign")=='bottom'
   images=page.locator('.frb-managed-image');assert images.count()==2
   images.first.click(button='right');image_dialog=page.get_by_role('dialog',name='画像のサイズ・配置')
   image_dialog.get_by_label('表示幅（px または %）').fill('120px')
   image_dialog.get_by_label('画像の配置').select_option('right')
   image_dialog.get_by_role('button',name='適用').click()
   assert images.first.evaluate("e=>e.style.width")=='120px'
   assert images.first.get_attribute('data-image-align')=='right'
   assert images.nth(1).get_attribute('data-image-align') is None
   page.keyboard.press('Control+s')
   page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
   formatted=json.loads(target.read_text(encoding='utf-8'));assert formatted['body']==saved['body']
   entries=formatted['document_layout']['entries'];assert len(entries)==2
   assert entries[0]['format']['width']=='65%' and entries[1]['format']=={'width':'120px','align':'right'}
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
   assert grid.evaluate("e=>e.style.width")=='65%'
   assert cell.evaluate("e=>e.style.verticalAlign")=='bottom'
   assert images.first.get_attribute('data-image-align')=='right'
   assert not errors,errors
   print('PASS: table/image layout UI, separate JSON metadata, unchanged body and reload',flush=True);b.close()
 finally:child.terminate();child.wait()
