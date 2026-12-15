"""Real SQLite + registered CV + browser rendering, no live DB edits."""
from contextlib import closing
from pathlib import Path
import sqlite3
import os
import pytest
from .engine.work_expression import Expressions
from .host import ConsoleHost
from components.wagamama_graph.setup_ga_view import install

COMMAND="FRB_GA_DB.アクセス推移.グラフ.折線グラフ.X軸(取得日).Y軸(閲覧数,ENG.時間).グラフタイトル('GA ブログアクセス履歴')"

@pytest.fixture
def db(tmp_path,monkeypatch):
    path=tmp_path/'ga.db'
    with closing(sqlite3.connect(path)) as conn,conn:
        conn.executescript('''CREATE TABLE ga_access_snapshot(id INTEGER PRIMARY KEY,fetched_at TEXT);
        CREATE TABLE ga_access_detail(snapshot_id INTEGER,screenPageViews INTEGER,userEngagementDuration REAL);
        INSERT INTO ga_access_snapshot VALUES(1,'2026-12-09T16:00:00+00:00'),(2,'2026-12-13T13:48:10+00:00');
        INSERT INTO ga_access_detail VALUES(1,1000,36000),(1,219,4191),(2,1113,35968);''')
    assert install(path)==2 and install(path)==2
    old=Expressions.__init__
    def init(self,*args,**kwargs):
        old(self,*args,**kwargs)
        self.context_defs['FRB_GA_DB']['database']={'base':'absolute','path':str(path)}
    monkeypatch.setattr(Expressions,'__init__',init)
    return path

def test_compile_and_read(db):
    before=db.read_bytes();expr=Expressions();plan=expr.compile(COMMAND)
    assert plan['input']['action']['id']=='SQL.ReadView'
    assert plan['cv']==[{'condition':{'def_type':'GraphDef','id':'Graph.Configure'},'value':{'def_type':'ActionDef','id':'Graph.Display'}}]
    assert plan['input']['parameters']['graph']=={'type':'line','title':'GA ブログアクセス履歴','x':'取得日','y':['閲覧数','ENG.時間']}
    result=expr.run(COMMAND,None)
    assert result['columns']==['取得日','閲覧数','ENG.時間','件数']
    assert result['rows']==[['2026-12-10',1219,40191/3600,2],['2026-12-13',1113,35968/3600,1]]
    assert db.read_bytes()==before
    cat=expr.completion_catalog();m=cat['members'];k=cat['roots']['FRB_GA_DB'];assert list(m[k])==['アクセス推移'];k=m[k]['アクセス推移']['result'];k=m[k]['グラフ']['result'];k=m[k]['折線グラフ']['result'];assert m[k]['X軸']['fields']==result['columns'];k=m[k]['X軸']['result'];assert m[k]['Y軸']['fields']==['閲覧数','ENG.時間','件数']

@pytest.mark.parametrize('cmd',[COMMAND.replace('取得日','不明'),COMMAND.replace('閲覧数,ENG.時間','取得日'),COMMAND.replace('閲覧数,ENG.時間','閲覧数,閲覧数'),COMMAND.replace('折線グラフ','不明'),COMMAND.replace('グラフタイトル','タイトル'),COMMAND+'.X軸(取得日)',COMMAND.replace('Y軸(閲覧数,ENG.時間).','')])
def test_bad_command(db,cmd):
    before=db.read_bytes()
    with pytest.raises(ValueError): Expressions().run(cmd,None)
    assert db.read_bytes()==before

def test_missing_view_no_write(db):
    with closing(sqlite3.connect(db)) as c,c:c.execute('DROP VIEW ga_access_history')
    before=db.read_bytes()
    with pytest.raises(ValueError,match='SQL View'):Expressions().compile(COMMAND)
    assert db.read_bytes()==before

def test_browser(db):
    from playwright.sync_api import sync_playwright,expect
    from unittest.mock import Mock
    before=db.read_bytes();git=Mock(side_effect=AssertionError('not Git'));root=Path(__file__).resolve().parents[3]/'FRB_Launch'/'config'
    host=ConsoleHost(root,git_runner=git)
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=browser.new_page(viewport={'width':1100,'height':780});page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            import re,json
            from urllib.request import Request,urlopen
            def read(path):
                with urlopen(host.url+path,timeout=5) as res:return res.read().decode()
            def api(path,opts):
                body=opts.get('body');req=Request(host.url+path,data=body.encode() if body else None,headers=opts.get('headers',{}),method=opts.get('method','GET'))
                with urlopen(req,timeout=5) as res:return json.load(res)
            html=read('');scripts=re.findall(r'<script defer src="([^"]+)"></script>',html);styles=re.findall(r'<link rel="stylesheet" href="([^"]+)">',html)
            page.set_content(re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html));page.expose_function('testApi',api);page.evaluate("()=>{window.fetch=async(url,opts={})=>({ok:true,json:async()=>window.testApi(url,opts)})}")
            for a in styles:page.add_style_tag(content=read(a))
            for a in scripts:page.add_script_tag(content=read(a))
            cmd=page.locator('#command');expect(cmd).to_be_enabled();cmd.fill(COMMAND)
            page.locator('#preview-json').click();expect(page.locator('#prompt-preview .logos-preview-json')).to_be_visible();assert 'Graph.Configure' in page.locator('#prompt-preview').inner_text()
            page.locator('#run').click();expect(page.locator('.entry .done')).to_be_visible();entry=page.locator('.entry');expect(entry.locator('.frb-wagamama-graph svg')).to_be_visible();assert entry.locator('.frb-wagamama-graph svg circle').count()==4
            assert entry.locator('.frb-wls-graph').count()==1;assert not entry.locator('.frb-data-list').is_visible();assert not entry.locator('.frb-wls-graph-options').is_visible();assert 'GA ブログアクセス履歴' in entry.locator('.frb-graph-title').inner_text()
            entry.locator('.frb-wls-result-toggle').click();expect(entry.locator('.frb-data-list')).to_be_visible()
            entry.get_by_role('button',name='超わがまま集計').click();expect(entry.locator('.frb-agg-layout')).to_be_visible()
            entry.get_by_role('button',name='取得日 ＋',exact=True).click();entry.get_by_role('button',name='グラフ',exact=True).click();expect(entry.locator('.frb-wls-graph-options')).to_be_visible()
            entry.get_by_label('X軸',exact=True).select_option('取得日');entry.locator('.frb-wls-graph-options input[type=checkbox]').evaluate_all('(els)=>els.forEach(e=>e.checked=e.value==="閲覧数"||e.value==="ENG.時間")');entry.get_by_role('button',name='表示',exact=True).click();expect(entry.locator('.frb-wagamama-graph svg')).to_be_visible();assert entry.locator('.frb-wagamama-graph svg circle').count()==4
            entry.locator('.frb-wls-result-toggle').click();assert not entry.locator('.frb-data-list').is_visible();entry.get_by_role('button',name='集計定義',exact=True).click();assert not entry.locator('.frb-agg-layout').count();expect(entry.locator('.frb-wagamama-graph svg')).to_be_visible()
            page.evaluate('''()=>{const host=document.createElement('div');host.id='standalone';document.body.append(host);FRBWagamamaGraph.render(host,{rows:[{x:'A',y:2},{x:'B',y:4}],fields:[{field:'x'},{field:'y'}],graph:{type:'bar',x:'x',y:['y'],title:'独立'}})}''');expect(page.locator('#standalone svg rect')).to_have_count(2)
            # Actual Treasure Box dialog path using the same ListSet component and data-source adapter contract.
            page.evaluate("""async()=>{const fields=[{field:'day',caption:'取得日',type:'text'},{field:'views',caption:'閲覧数',type:'number'}],rows=[{day:'2026-12-10',views:1219},{day:'2026-12-13',views:1113}];const source={name:'GAテスト',type:'sqlite_table',table:'ga_access_history'};window.treasureGraph=new FRBWagamamaListSet.ListSet({get:()=>({sources:async()=>[source],snapshot:async()=>({rows,fields,visibleFields:fields})})});await treasureGraph.openTreasure(()=>{});await treasureGraph.openTreasureSource(source)}""")
            dialog=page.locator('dialog.frb-treasure-explorer');expect(dialog).to_be_visible();dialog.get_by_role('button',name='超わがまま集計').click();dialog.get_by_role('button',name='取得日 ＋',exact=True).click();dialog.get_by_role('button',name='グラフ',exact=True).click();dialog.get_by_label('X軸',exact=True).select_option('day');dialog.locator('.frb-wls-graph-options input[type=checkbox]').evaluate_all('(els)=>els.forEach(e=>e.checked=e.value==="views")');dialog.get_by_role('button',name='表示',exact=True).click();expect(dialog.locator('.frb-wagamama-graph svg')).to_be_visible();dialog.locator('.frb-wls-result-toggle').click();expect(dialog.locator('.frb-data-list')).not_to_be_visible();assert dialog.locator('.frb-wls-graph').count()==1
            assert not errors,errors;browser.close()
    finally:host.close()
    assert db.read_bytes()==before;git.assert_not_called()
