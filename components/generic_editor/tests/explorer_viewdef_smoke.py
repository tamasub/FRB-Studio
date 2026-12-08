import tempfile,pathlib,json,subprocess,sqlite3,shutil,os,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
import re
def mount(browser,child,query):
 info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}';headers={'X-FRB-Option-Token':info['token']}
 page=browser.new_page(viewport={'width':1200,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def http(path,method='GET',body=None):
  req=urllib.request.Request(origin+path,headers={**headers,'Content-Type':'application/json'},data=body.encode('utf8') if body else None,method=method)
  try: res=urllib.request.urlopen(req,timeout=15)
  except urllib.error.HTTPError as e: res=e
  return {'status':res.code,'body':res.read().decode('utf8')}
 page.expose_function('hostRequest',http)
 source=re.sub(r'<script type="module" src="/editor.js"></script>','',http('/')['body']).replace('<link rel="stylesheet" href="/editor.css"/>','<style>'+http('/editor.css')['body']+'</style>');page.set_content(source)
 page.evaluate("()=>{window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
 manifest=http('/markdown_assets.mjs')['body']; styles=json.loads(re.search(r'markdownStyles = (\[.*?\]);',manifest,re.S).group(1));scripts=json.loads(re.search(r'markdownScripts = (\[.*?\]);',manifest,re.S).group(1))
 assets={}
 for url in styles+scripts:
  response=http(url)
  if response['status']>=400 and url.endswith('/mermaid.min.js'):continue
  assert response['status']==200,(url,response['status']);assets[url]=response['body']
 page.evaluate("""assets=>{const append=document.head.append.bind(document.head);document.head.append=(node)=>{if(node.tagName==='SCRIPT'&&node.getAttribute('src')?.startsWith('/')){const code=assets[node.getAttribute('src')];if(code===undefined){node.onerror();return;}const script=document.createElement('script');script.textContent=code;append(script);node.onload();}else if(node.tagName==='LINK'&&node.getAttribute('href')?.startsWith('/')){const style=document.createElement('style');style.textContent=assets[node.getAttribute('href')];append(style);node.onload();}else append(node);};}""",assets)
 combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/quick_dive.mjs','/editor.js']);combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';')
 combined=combined.replace('const qs = new URLSearchParams(location.search);','const qs = new URLSearchParams('+json.dumps(query)+');')
 page.add_script_tag(content='(()=>{'+combined+'\n})();');return page,errors,http


with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
 base=pathlib.Path(tmp);config=base/'config';user=base/'UserConfig';data=base/'UserData';folder=base/'folder'
 for x in [config,user,data,folder]:x.mkdir()
 for name in ['format_def.json','view_def_defaults.json']:shutil.copy(root.parent/'FRB_Launch/config'/name,config/name)
 db=base/'日本語.db'
 with sqlite3.connect(db) as conn:
  conn.execute('CREATE TABLE analytics(platform TEXT,pv INTEGER,engagement INTEGER,day DATE,notes TEXT)');conn.executemany('INSERT INTO analytics VALUES(?,?,?,?,?)',[('Qiita',1025,34608,'2026-12-08','日本語の長い文字列'),('Zenn',202,6498,'2026-12-07','test')]);conn.execute('CREATE TABLE empty(id INTEGER)')
 before=db.read_bytes();(data/'frb_treasure_box.json').write_text(json.dumps({'data_sources':[{'caption':'DB 全体','data_type':'sqlite_table','url':str(db)},{'caption':'指定テーブル','data_type':'sqlite_table','url':str(db),'table':'analytics'}]},ensure_ascii=False),encoding='utf-8')
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 def start(mode):
  child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(config),'--user-root',str(user),'--'+('quick-dive' if mode=='quick_dive' else 'treasure-folder'),str(db if mode=='quick_dive' else folder)],stdout=subprocess.PIPE,text=True)
  page,errors,http=mount(browser,child,mode+'=1');page.set_default_timeout(5000);page.wait_for_function('window.frbQuickDiveState?.ready===true',timeout=15000);return child,page,errors,http
 def stop(child,page):page.close();child.terminate();child.wait(timeout=5)
 def wait_file(field,key,value):
  for i in range(100):
   files=list((data/'ViewDefs').glob('*.json'))
   if files:
    v=json.loads(files[0].read_text());f=next((f for f in v['fields'] if f['field']==field),{})
    if f.get(key)==value:return v
   time.sleep(.03)
  raise AssertionError((field,key,value,files, v if files else None))
 child,page,errors,info=start('quick_dive')
 try:
  page.get_by_text('analytics',exact=True).click();grid=page.locator('.frb-airgrid-window').last;row=grid.locator('.frb-data-row').first;row.wait_for();assert grid.locator('.frb-explorer-header-cell').count()==5;assert '1,025' in row.inner_text() and '2026/12/08' in row.inner_text(),row.inner_text();print('PASS all columns, standard numeric/date format',flush=True)
  grid.get_by_label('engagement 表示形式').select_option('duration_hms');assert '09:36:48' in row.inner_text();v=wait_file('engagement','format_ref','duration_hms');assert len(v['fields'])==5
  grip=grid.get_by_label('engagement 列幅変更');grip.scroll_into_view_if_needed();r=grip.bounding_box();page.mouse.move(r['x']+2,r['y']+5);page.mouse.down();page.mouse.move(r['x']+42,r['y']+5,steps=5);page.mouse.up();page.wait_for_timeout(300);v=json.loads(next((data/'ViewDefs').glob('*.json')).read_text());f=next(f for f in v['fields'] if f['field']=='engagement');assert f['width_source']=='user',f;w=f['width'];print('PASS UI format + drag persistence',w,flush=True)
  grid.get_by_role('button',name='超わがまま集計',exact=True).click();assert '11:25:06' in row.inner_text(),row.inner_text();assert '1,227' in row.inner_text();grid.get_by_label('engagement 表示形式').select_option('duration_hours');assert '11.42 h' in row.inner_text();grid.get_by_role('button',name='platform ＋').click();assert '9.61 h' in row.inner_text();grid.locator('.frb-data-row').first.click();grid.get_by_role('button',name='選択行の素データを掘る').click();assert '09:36:48' in row.inner_text();grid.get_by_role('button',name='‹ 前の一覧へ').click();assert '9.61 h' in row.inner_text();grid.get_by_role('button',name='‹ 前の一覧へ').click();assert '09:36:48' in row.inner_text();assert grid.get_by_role('button',name='値をコピー').is_visible();assert grid.locator('.frb-data-cols').is_visible();assert not errors,errors;print('PASS quick-dive aggregation, raw drill, back, distinct aggregate formats',flush=True)
 finally:stop(child,page)
 child,page,errors,info=start('treasure_explore')
 try:
  page.get_by_role('button',name='DB 全体').click();page.get_by_role('button',name='analytics').click();grid=page.locator('dialog.frb-treasure-explorer');row=grid.locator('.frb-data-row').first;row.wait_for();assert grid.locator('.frb-explorer-header-cell').count()==5;assert grid.get_by_label('engagement 表示形式').input_value()=='duration_hms';actual=grid.get_by_label('engagement 列幅変更').evaluate('e=>e.parentElement.getBoundingClientRect().width');assert abs(actual-w)<2,(actual,w);assert '09:36:48' in row.inner_text();row.click();grid.get_by_role('button',name='表としてコピー').click();page.wait_for_function('frbQuickDiveState.done');assert '34608' in page.evaluate('frbQuickDiveState.text');assert not errors,errors;print('PASS treasure DB-only, shared ViewDef, raw copy',flush=True)
 finally:stop(child,page)
 assert db.read_bytes()==before;print('PASS DB bytes unchanged',flush=True)
 browser.close()
