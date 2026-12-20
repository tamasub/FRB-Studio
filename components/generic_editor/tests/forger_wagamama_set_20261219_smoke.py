"""Actual UI smoke on an isolated SQLite and temporary document, never user data."""
import json, os, pathlib, sqlite3, subprocess, tempfile, urllib.parse, urllib.request, shutil
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    home=pathlib.Path(tmp)
    for name in ('config','UserConfig','UserData'): (home/name).mkdir()
    for name in ('format_def.json','view_def_defaults.json'):
        shutil.copyfile(root.parent/'FRB_Launch/config'/name,home/'config'/name)
    db=home/'ga.db'
    with sqlite3.connect(db) as conn:
        conn.execute('create table ga(city text, month text, pv integer)')
        conn.executemany('insert into ga values(?,?,?)',[('Akashi','2026-11',10),('Akashi','2026-12',20),('Kobe','2026-12',30)])
    (home/'UserData/frb_treasure_box.json').write_text(json.dumps({'data_sources':[{'caption':'GA','data_type':'sqlite_table','url':str(db),'table':'ga'},{'caption':'GA別定義','data_type':'sqlite_table','url':str(db),'table':'ga'}]},ensure_ascii=False),encoding='utf8')
    doc=home/'report.json';original=json.loads((root.parent/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json').read_text(encoding='utf8'))
    original['body']='# テスト\n';original.pop('document_layout',None)
    doc.write_text(json.dumps(original,ensure_ascii=False),encoding='utf8')
    child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(home/'config'),'--user-root',str(home/'UserConfig'),'--document',str(doc)],stdout=subprocess.PIPE,text=True,encoding='utf8')
    browser=None
    try:
        info=json.loads(child.stdout.readline());base=f'http://127.0.0.1:{info["port"]}';token=info['token']
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1100,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/?token='+token);page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
        page.evaluate("""async token=>{
          const request=async(endpoint,params={},options={})=>{const r=await fetch('/api/data/'+endpoint+'?'+new URLSearchParams(params),{...options,headers:{...options.headers,'X-FRB-Option-Token':token}});const data=await r.json();if(!r.ok)throw Error(data.message||data.error);return data;};
          window.request=request;window.registry=new FRBDataSource.Registry().register('treasure',new FRBDataSource.TreasureAdapter({request}));
          window.grid=new FRBWagamamaListSet.ListSet(registry);await grid.openTreasure(()=>{});await grid.openTreasureSource(grid.available[0]);
        }""",token)
        page.wait_for_function('grid.definitionRequest && grid.profile')
        dlg=page.locator('dialog.frb-data-explorer[open]')
        def save(label,name):
            dlg.get_by_role('button',name=label,exact=True).click()
            modal=page.locator('dialog.frb-wls-save-dialog[open]')
            modal.get_by_role('textbox',name='定義名称').fill(name)
            modal.get_by_role('button',name='保存',exact=True).click()
            modal.wait_for(state='detached')
        q=dlg.get_by_role('textbox',name='超わがまま検索');q.fill('city=Akashi');page.evaluate('grid.completion.close()');q.press('Enter')
        save('検索履歴を保存','明石のみ')
        assert not dlg.locator('.frb-wls-graph').is_visible()
        assert not dlg.locator('.frb-data-pager').is_visible()
        save('超わがままセット定義を保存','明石一覧')
        q.fill('');q.press('Enter')
        save('超わがままセット定義を保存','全件一覧')
        q.fill('city=Akashi');q.press('Enter')
        dlg.get_by_role('button',name='超わがまま集計',exact=True).click()
        dlg.get_by_role('button',name='month ＋',exact=True).click()
        # Configure the existing graph through its public component API,
        # then exercise the actual name registration and folding controls.
        page.evaluate("grid.graphPanel.show({type:'line',x:'month',y:['pv'],title:'閲覧数'})")
        dlg.get_by_role('button',name='集計定義',exact=True).click()
        save('集計定義を保存','月別')
        save('グラフ定義を保存','推移')
        save('超わがままセット定義を保存','明石分析')
        scope=page.evaluate('grid.definitionScope')
        result=page.evaluate("async()=>await request('explorer/sets',{name:'明石分析'})")
        assert result['definition']=={'name':'明石分析','initial_mode':'aggregate','search':'明石のみ','aggregate':'月別','graph':'推移','view':{'list_controls_expanded':False,'aggregate_definition_expanded':False,'result_expanded':False,'graph_expanded':True,'graph_definition_expanded':False},'sort':None}
        assert result['source_ref']['name']=='GA'
        assert result['aggregate']['view']=={'definition_expanded':False,'result_expanded':False}
        page.evaluate('grid.close(false)')
        # A named list is immediately a compact grid, with no internal title,
        # search chrome, graph or needless one-page pager. Hover toggles chrome.
        list_raw='# タイトルは枠外\n\n```logos\n超わがままセット(明石一覧)\n```\n'
        page.locator('#field_body .CodeMirror').evaluate('(e,value)=>e.CodeMirror.setValue(value)',list_raw)
        list_widget=page.locator('.frb-logos-block[data-frb-logos-mode=live-preview]')
        list_widget.locator('.frb-data-row').first.wait_for()
        assert list_widget.locator('.frb-data-row').count()==2
        assert list_widget.get_attribute('title')=='```logos\n超わがままセット(明石一覧)\n```'
        assert page.locator('#field_body .CodeMirror').evaluate('e=>e.CodeMirror.getValue()')==list_raw
        assert not list_widget.get_by_text('明石一覧',exact=True).count()
        assert not list_widget.locator('.frb-data-search').is_visible()
        assert not list_widget.locator('.frb-data-controls').is_visible()
        assert not list_widget.locator('.frb-wls-graph').is_visible()
        assert not list_widget.locator('.frb-data-pager').is_visible()
        list_widget.locator('.frb-data-list').hover()
        list_widget.get_by_role('button',name='抽出条件・検索件数を表示').click()
        assert list_widget.get_by_role('textbox',name='超わがまま検索').input_value()=='city=Akashi'
        assert list_widget.locator('.frb-data-controls').is_visible()
        list_widget.get_by_role('button',name='抽出条件・検索件数を隠す').click()
        assert not list_widget.locator('.frb-data-search').is_visible()
        list_widget.locator('.frb-data-list').hover()
        list_widget.get_by_role('button',name='抽出条件・検索件数を表示').click()
        list_widget.get_by_role('button',name='超わがまま集計',exact=True).click()
        assert list_widget.locator('.frb-wls-graph').is_visible()
        assert not list_widget.locator('.frb-wls-list-controls-toggle').is_visible()
        list_widget.get_by_role('button',name='戻る',exact=True).click()
        assert not list_widget.locator('.frb-wls-graph').is_visible()
        raw='# テスト\n\n```logos\n超わがままセット(明石分析)\n```\n'
        page.locator('#field_body .CodeMirror').evaluate('(e,value)=>e.CodeMirror.setValue(value)',raw)
        widget=page.locator('.frb-logos-block[data-frb-logos-mode=live-preview]')
        widget.locator('svg[role=img]').wait_for(timeout=15000)
        assert widget.get_attribute('title')=='```logos\n超わがままセット(明石分析)\n```'
        assert widget.locator('.frb-agg-layout').count()==0
        assert widget.locator('.frb-data-list').evaluate("e=>e.classList.contains('frb-wls-result-folded')")
        page.get_by_role('button',name='原文',exact=True).click()
        logos=page.locator('.frb-logos-block .logos-editor-input');logos.wait_for()
        assert logos.input_value()=='超わがままセット(明石分析)'
        assert page.locator('.frb-logos-block .logos-command-tools button').count()==3
        logos.fill('超わがままセット(別名)')
        assert '超わがままセット(別名)' in page.locator('#field_body .CodeMirror').evaluate('e=>e.CodeMirror.getValue()')
        logos.fill('超わがままセット(明石分析)')
        page.get_by_role('button',name='Live Preview',exact=True).click()
        widget.locator('svg[role=img]').wait_for()
        assert page.locator('#field_body .CodeMirror').evaluate('e=>e.CodeMirror.getValue()')==raw
        changed=dict(result['graph'],title='同名更新')
        page.evaluate("async ([scope,definition])=>await request('explorer/definitions',{scope},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'graph',definition})})",[scope,changed])
        widget.hover();widget.get_by_role('button',name='最新の定義とデータで更新').click()
        widget.get_by_text('同名更新',exact=True).wait_for()
        # Explicit outer layout, no write into the referenced component asset.
        widget.hover();widget.get_by_role('button',name='コンポーネントのサイズ・配置').click()
        layout=page.get_by_role('dialog',name='コンポーネントのサイズ・配置')
        layout.get_by_role('textbox',name='幅（px または %）').fill('80%')
        layout.get_by_role('textbox',name='高さ（px）').fill('400px')
        layout.get_by_role('combobox',name='配置').select_option('center')
        layout.get_by_role('button',name='適用').click()
        page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('保存しました')")
        actual=json.loads(doc.read_text(encoding='utf8'))
        assert actual['body']==raw
        assert actual['document_layout']['entries'][0]['format']=={'width':'80%','height':'400px','align':'center'}
        assert actual['document_layout']['entries'][0]['kind']=='component'
        assert not errors,errors
        print('PASS: graph / aggregate / set registration, Logos source, live refresh and independent outer layout')
    finally:
        if browser:browser.close()
        child.terminate();child.wait(timeout=10)
