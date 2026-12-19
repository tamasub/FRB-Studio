"""Forger JSON plain-table mouse resize against real Node host."""
import tempfile, pathlib, json, subprocess, sqlite3, os, sys, urllib.request, urllib.error, hashlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp);system=base/'launch/config';defs=base/'launch/defs/launch/options';user=base/'user';db=base/'file_index.db';system.mkdir(parents=True);defs.mkdir(parents=True)
 def dump(p,v):p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
 original=json.loads((root/'components/markdown_editor/tests/fixtures/forger_table_ime.json').read_text(encoding='utf-8'))
 # Plain Markdown table in a JSON document; source never changes for resize.
 original['body']='前の文章\n\n| 項目 | 値 | 備考 |\n| --- | --- | --- |\n| A | 100 | test |\n| B | 200 | other |\n\n後の文章'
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
   table=page.locator('#field_body .frb-grid-table').first
   grid=page.locator('#field_body .frb-grid').first
   def geometry():
    return table.evaluate("""t=>({width:t.getBoundingClientRect().width,height:t.getBoundingClientRect().height,cols:[...t.rows[0].cells].map(c=>c.getBoundingClientRect().width),rows:[...t.rows].map(r=>r.getBoundingClientRect().height)})""")
   def source():return page.locator('#field_body .CodeMirror').first.evaluate('e=>e.CodeMirror.getValue()')
   def near(a,b,tolerance=3):assert abs(a-b)<=tolerance,(a,b)
   def handle(axis,index=0):return grid.locator(f'.frb-grid-resize-handle[data-axis="{axis}"][data-index="{index}"]')
   def drag(axis,index,dx,dy,cancel=False):
    h=handle(axis,index);h.scroll_into_view_if_needed();r=h.bounding_box();assert r
    x=r['x']+r['width']/2;y=r['y']+r['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y+dy,steps=8)
    assert grid.evaluate("e=>e.classList.contains('frb-grid-resizing')")
    assert source()==original['body'];assert target.read_bytes()==original_bytes
    if cancel:page.keyboard.press('Escape')
    page.mouse.up();page.wait_for_timeout(150)
   def history(redo=False):
    page.locator('#field_body .CodeMirror').first.evaluate('e=>e.CodeMirror.'+('redo' if redo else 'undo')+'()')
    page.wait_for_timeout(100)
   # Select-all is one click and does not dirty the document.
   grid.locator('table').hover();grid.get_by_role('button',name='表全体を選択').click()
   assert grid.locator('.frb-grid-selected').count()==9
   assert source()==original['body'];assert target.read_bytes()==original_bytes
   before=geometry();drag('col',1,60,0);cols=geometry()
   near(cols['cols'][1],before['cols'][1]+60);near(cols['cols'][0],before['cols'][0]);near(cols['cols'][2],before['cols'][2])
   drag('row',1,0,40);rows=geometry();near(rows['rows'][1],cols['rows'][1]+40)
   near(rows['cols'][1],cols['cols'][1]);near(rows['rows'][0],cols['rows'][0])
   drag('table',0,90,70);whole=geometry();near(whole['width'],rows['width']+90);near(whole['height'],rows['height']+70,5)
   history();near(geometry()['width'],rows['width']);near(geometry()['height'],rows['height'])
   history(True);near(geometry()['width'],whole['width']);near(geometry()['height'],whole['height'],5)
   drag('col',0,45,0,cancel=True);near(geometry()['width'],whole['width']);assert source()==original['body']
   page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
   saved=json.loads(target.read_text(encoding='utf-8'));assert saved['body']==original['body'];assert saved['view_def']==original['view_def']
   entry=saved['document_layout']['entries'][0];assert entry['kind']=='table'
   assert entry['format']['width'].endswith('px');assert len(entry['format']['sizes']['cols'])==3;assert len(entry['format']['sizes']['rows'])==3
   page.locator('#reset').click();page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
   near(geometry()['width'],whole['width']);near(geometry()['height'],whole['height'],5);assert source()==original['body'];assert not errors,errors
   print('PASS: select-all, column/row/corner drag, cancel, undo/redo, save and reload with byte-identical Markdown body',flush=True)
   # Same shared editor in ordinary Markdown and read-only JSON.
   for opts in ({'value':original['body']},{'value':original['body'],'documentLayout':{'version':1,'entries':[]},'readOnly':True}):
    page.evaluate("""options=>{const host=document.createElement('div');host.id='resize-control-check';Object.assign(host.style,{position:'fixed',inset:'20px',background:'white',zIndex:99999});document.body.append(host);window.checkEditor=new FRBMarkdownEditor(options);checkEditor.mount(host);}""",opts)
    check=page.locator('#resize-control-check')
    check.locator('.frb-grid-table').wait_for();assert check.locator('.frb-grid-resize-handle').count()==0
    check.locator('table').hover();check.get_by_role('button',name='表全体を選択').click();assert check.locator('.frb-grid-selected').count()==9
    page.evaluate("()=>{checkEditor.destroy();document.querySelector('#resize-control-check').remove()}")
   assert not errors,errors
   print('PASS: ordinary Markdown and read-only JSON expose select-all without resize handles',flush=True)
   # Verify live row resize crosses a configurable Forger cap and Undo removes it.
   page.evaluate("""options=>{const host=document.createElement('div');host.id='resize-control-check';Object.assign(host.style,{position:'fixed',inset:'20px',background:'white',zIndex:99999});document.body.append(host);window.checkEditor=new FRBMarkdownEditor(options);checkEditor.mount(host);}""",{'value':original['body'],'documentLayout':{'version':1,'entries':[]},'tableScrollHeight':180})
   check=page.locator('#resize-control-check');scroll=check.locator('.frb-grid-scroll');scroll.wait_for()
   assert scroll.evaluate("e=>getComputedStyle(e).overflowY")=='hidden'
   h=check.locator('.frb-grid-resize-handle[data-axis="row"][data-index="1"]');h.scroll_into_view_if_needed();r=h.bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y+180,steps=8)
   assert scroll.evaluate("e=>e.classList.contains('frb-grid-height-capped')&&e.clientHeight<=180")
   page.mouse.up();assert scroll.evaluate("e=>getComputedStyle(e).overflowY")=='auto'
   page.evaluate("checkEditor.cm.undo()")
   page.wait_for_function("document.querySelector('#resize-control-check .frb-grid-scroll')?.classList.contains('frb-grid-height-capped')===false")
   assert scroll.evaluate("e=>getComputedStyle(e).overflowY")=='hidden';assert page.evaluate("checkEditor.getValue()")==original['body']
   page.evaluate("()=>{checkEditor.destroy();document.querySelector('#resize-control-check').remove()}")
   assert not errors,errors
   print('PASS: live drag crosses host-configured height limit, Undo removes limit',flush=True)
   b.close()
 finally:child.terminate();child.wait()
