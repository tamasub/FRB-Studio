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


def choose_definition(grid,label,name):
 trigger=grid.get_by_role('button',name=label,exact=True)
 trigger.click()
 popup=grid.locator('.frb-wls-history-popup')
 popup.get_by_role('button',name=name,exact=True).click()
 assert not popup.count()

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
  grid.get_by_label('pv 表示形式').select_option('integer_data_bar');assert grid.locator('.frb-data-row .frb-data-bar').count()==2;wait_file('pv','format_ref','integer_data_bar')
  grid.get_by_label('pv 表示形式').select_option('integer');wait_file('pv','format_ref','integer');assert grid.locator('.frb-data-row .frb-data-bar').count()==0
  grid.get_by_label('engagement 表示形式').select_option('duration_hms');assert '09:36:48' in row.inner_text();v=wait_file('engagement','format_ref','duration_hms');assert len(v['fields'])==5
  grip=grid.get_by_label('engagement 列幅変更');grip.scroll_into_view_if_needed();r=grip.bounding_box();page.mouse.move(r['x']+2,r['y']+5);page.mouse.down();page.mouse.move(r['x']+42,r['y']+5,steps=5);page.mouse.up();page.wait_for_timeout(300);v=json.loads(next((data/'ViewDefs').glob('*.json')).read_text());f=next(f for f in v['fields'] if f['field']=='engagement');assert f['width_source']=='user',f;w=f['width'];print('PASS UI format + drag persistence',w,flush=True)
  q=grid.get_by_role('textbox',name='超わがまま検索');q.fill('platform=Qiita');q.press('Enter')
  grid.get_by_role('button',name='検索履歴を保存').click();dialog=grid.get_by_role('dialog',name='検索履歴の保存');dialog.get_by_role('textbox',name='定義名称').fill('Qiitaだけ');dialog.get_by_role('button',name='保存',exact=True).click();dialog.wait_for(state='detached')
  q.fill('');q.press('Enter');choose_definition(grid,'検索履歴を選択','Qiitaだけ');assert q.input_value().strip()=='platform=Qiita' and grid.locator('.frb-data-row').count()==1,(q.input_value(),grid.locator('.frb-data-row').count(),grid.locator('.frb-data-message').inner_text(),errors)
  q.fill('');q.press('Enter');assert grid.locator('.frb-data-row').count()==2
  print('PASS search definition save and reuse',flush=True)
  grid.get_by_role('button',name='超わがまま集計',exact=True).click();assert '11:25:06' in row.inner_text(),row.inner_text();assert '1,227' in row.inner_text();grid.get_by_label('engagement 表示形式').select_option('duration_hours');assert '11.42 h' in row.inner_text();grid.get_by_role('button',name='platform ＋').click();assert '9.61 h' in row.inner_text()
  grid.get_by_label('pv 表示形式').select_option('ks_integer_data_bar');grid.get_by_role('checkbox',name='合計行',exact=True).check()
  bars=grid.locator('.frb-data-row .frb-data-bar');assert bars.count()==2;assert sorted(bars.all_inner_texts())==['0 KS','1 KS'];ends=sorted(bars.evaluate_all("es=>es.map(e=>parseFloat(e.style.getPropertyValue('--frb-bar-end')))"));assert ends[1]==100 and abs(ends[0]-202/1025*100)<1e-9
  assert grid.locator('.frb-agg-total .frb-data-bar').count()==0;assert bars.first.evaluate('e=>getComputedStyle(e).backgroundImage')!='none'
  assert bars.evaluate_all("es=>es.every(e=>{const s=getComputedStyle(e);return s.backgroundSize==='100% 65%'&&s.backgroundPosition==='50% 50%'})")
  print('PASS data bars use raw values, exclude total and center vertically',flush=True)
  grid.get_by_label('pv 表示形式').select_option('ks');grid.get_by_role('checkbox',name='合計行',exact=True).check();assert '1.227 KS' in grid.locator('.frb-agg-total').inner_text();assert '1.025 KS' in row.inner_text();assert grid.locator('.frb-data-row').count()==2
  grid.get_by_role('button',name='集計定義を保存').click();dialog=grid.get_by_role('dialog',name='集計定義の保存');dialog.get_by_role('textbox',name='定義名称').fill('サービス別時間');dialog.get_by_role('button',name='保存',exact=True).click();dialog.wait_for(state='detached')
  # Change axes, selected metrics and format, then restore all of them.
  grid.get_by_role('button',name='platform を削除').click();grid.get_by_label('engagement 表示形式').select_option('integer');grid.get_by_text('pv（SUM）',exact=True).click();grid.get_by_role('checkbox',name='合計行',exact=True).uncheck();choose_definition(grid,'集計定義を選択','サービス別時間');assert '9.61 h' in row.inner_text() and '1.025 KS' in row.inner_text();assert '1.227 KS' in grid.locator('.frb-agg-total').inner_text()
  grid.locator('.frb-data-row').first.click();grid.locator('.frb-data-row').first.locator('.frb-json-drill').click();assert '09:36:48' in row.inner_text();grid.get_by_role('button',name='戻る',exact=True).click();assert '9.61 h' in row.inner_text();grid.get_by_role('button',name='戻る',exact=True).click();assert '09:36:48' in row.inner_text();assert grid.get_by_role('button',name='値をコピー').is_visible();assert grid.locator('.frb-data-cols').is_visible();assert not errors,errors;print('PASS quick-dive aggregation, raw drill, back, distinct aggregate formats',flush=True)
 finally:stop(child,page)
 child,page,errors,info=start('treasure_explore')
 try:
  page.get_by_role('button',name='DB 全体').click();page.get_by_role('button',name='analytics').click();grid=page.locator('dialog.frb-treasure-explorer');row=grid.locator('.frb-data-row').first;row.wait_for();assert grid.locator('.frb-explorer-header-cell').count()==5;assert grid.get_by_label('engagement 表示形式').input_value()=='duration_hms';actual=grid.get_by_label('engagement 列幅変更').evaluate('e=>e.parentElement.getBoundingClientRect().width');assert abs(actual-w)<2,(actual,w);assert '09:36:48' in row.inner_text()
  q=grid.get_by_role('textbox',name='超わがまま検索');choose_definition(grid,'検索履歴を選択','Qiitaだけ');assert q.input_value().strip()=='platform=Qiita'
  grid.get_by_role('button',name='超わがまま集計',exact=True).click();choose_definition(grid,'集計定義を選択','サービス別時間');assert q.input_value().strip()=='platform=Qiita' and '9.61 h' in row.inner_text();assert grid.get_by_label('engagement 表示形式').input_value()=='duration_hours'
  q.fill('platform=Zenn');q.press('Enter');row.get_by_text('1.81 h',exact=True).wait_for();assert '1.81 h' in row.inner_text();assert '0.202 KS' in grid.locator('.frb-agg-total').inner_text();choose_definition(grid,'検索履歴を選択','Qiitaだけ');assert '9.61 h' in row.inner_text();assert grid.get_by_label('engagement 表示形式').input_value()=='duration_hours'
  grid.get_by_role('button',name='戻る',exact=True).click();assert '09:36:48' in row.inner_text();print('PASS named search and aggregate definitions persisted across host restart; independent selection, formats restored',flush=True)
  row.click();grid.get_by_role('button',name='表としてコピー').click();page.wait_for_function('frbQuickDiveState.done');assert '34608' in page.evaluate('frbQuickDiveState.text');assert not errors,errors;print('PASS treasure DB-only, shared ViewDef, raw copy',flush=True)
 finally:stop(child,page)
 # The new option must use registered captions without inheriting the Treasure projection.
 (data/'frb_treasure_box.json').write_text(json.dumps({'data_sources':[
  {'caption':'指定テーブル','data_type':'sqlite_table','url':str(db),'table':'analytics','columns':[{'field':'platform','caption':'サービス'},{'field':'pv','caption':'閲覧数'},{'field':'engagement','caption':'ENG時間'}]},
  {'caption':'別テーブル','data_type':'sqlite_table','url':str(db),'table':'empty','columns':[{'field':'platform','caption':'誤った名称'}]}
 ]},ensure_ascii=False),encoding='utf-8')
 child,page,errors,info=start('quick_dive')
 try:
  page.get_by_text('analytics',exact=True).click();grid=page.locator('.frb-airgrid-window').last;row=grid.locator('.frb-data-row').first;row.wait_for()
  toggle=grid.get_by_role('button',name='項目名表示切替');assert toggle.inner_text()=='field';assert grid.get_by_label('platform ソート').count()==1
  q=grid.get_by_role('textbox',name='超わがまま検索');q.fill('サービス=Qiita');q.press('Enter');page.wait_for_function("document.querySelectorAll('.frb-airgrid-window:last-of-type .frb-data-row').length===1");assert grid.locator('.frb-data-row').count()==1
  row.click();toggle.click();assert toggle.inner_text()=='caption';assert grid.get_by_label('サービス ソート').count()==1;assert grid.get_by_label('notes ソート').count()==1;assert grid.locator('.frb-explorer-header-cell').count()==5;assert row.get_attribute('aria-pressed')=='true';assert q.input_value().strip()=='サービス=Qiita'
  toggle.click();assert grid.get_by_label('platform ソート').count()==1;assert row.get_attribute('aria-pressed')=='true'
  q.fill('platform=Qiita');q.press('Enter');toggle.click();grid.get_by_role('button',name='超わがまま集計',exact=True).click();grid.get_by_role('button',name='サービス ＋').click();assert grid.get_by_label('ENG時間 表示形式').input_value()=='duration_hms'
  grid.get_by_label('ENG時間 表示形式').select_option('duration_hours');toggle.click();assert grid.get_by_label('platform ソート').count()==1;assert grid.get_by_label('engagement 表示形式').input_value()=='duration_hours';assert '9.61 h' in row.inner_text();assert q.input_value().strip()=='platform=Qiita'
  row.click();grid.locator('.frb-data-row').first.locator('.frb-json-drill').click();assert grid.get_by_label('platform ソート').count()==1;toggle.click();assert grid.get_by_label('サービス ソート').count()==1;grid.get_by_role('button',name='戻る',exact=True).click();assert grid.get_by_label('ENG時間 表示形式').input_value()=='duration_hours';grid.get_by_role('button',name='戻る',exact=True).click();assert grid.get_by_label('サービス ソート').count()==1;assert not errors,errors
  print('PASS field/caption toggle, alias searches, selection, raw columns, aggregation formats and drill/back',flush=True)
 finally:stop(child,page)
 child,page,errors,info=start('treasure_explore')
 try:
  page.get_by_role('button',name='指定テーブル').click();grid=page.locator('dialog.frb-treasure-explorer');grid.locator('.frb-data-row').first.wait_for();assert grid.get_by_label('サービス ソート').count()==1;assert grid.get_by_role('button',name='項目名表示切替').count()==0;assert not errors,errors;print('PASS Treasure caption and projection unchanged',flush=True)
 finally:stop(child,page)
 assert db.read_bytes()==before;print('PASS DB bytes unchanged',flush=True)
 browser.close()
