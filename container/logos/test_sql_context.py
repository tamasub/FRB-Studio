"""SQL Context regression; real updates only on disposable SQLite copies."""
from pathlib import Path
import sqlite3
from contextlib import closing
import json
from unittest.mock import Mock
from urllib.request import Request,urlopen
import pytest
from .engine.work_expression import Expressions
from .host import ConsoleHost

COMMAND="FRB記事DB.テーブル更新.articles.カテゴリー.変換('bef','aft')"

@pytest.fixture(autouse=True)
def isolate_article_context(monkeypatch):
    original=Expressions.__init__
    def init(self,*args,**kwargs):
        original(self,*args,**kwargs)
        self.context_defs['FRB記事DB']['database']={'base':'user_home','relative':'Downloads/frb_articles_categorized.db'}
    monkeypatch.setattr(Expressions,'__init__',init)

@pytest.fixture
def db(tmp_path):
    downloads=tmp_path/'Downloads';downloads.mkdir()
    path=downloads/'frb_articles_categorized.db'
    with closing(sqlite3.connect(path)) as conn,conn:
        conn.executescript("CREATE TABLE articles(id INTEGER PRIMARY KEY,category TEXT NOT NULL, title TEXT, n INTEGER); CREATE TABLE other(name TEXT); INSERT INTO articles VALUES(1,'bef','one',1),(2,'bef','two',2),(3,'BEF','three',3),(4,'else','four',4);")
    return path

def rows(path):
    with closing(sqlite3.connect(path)) as conn: return conn.execute('SELECT * FROM articles ORDER BY id').fetchall()

def test_compile_and_completion_no_write(db):
    confirm=Mock(side_effect=AssertionError('preview must not confirm'))
    expr=Expressions(db.parent,sql_confirm=confirm); before=db.read_bytes()
    data=expr.compile(COMMAND)
    assert data=={'input':{'context':{'id':'FRB記事DB'},'action':{'def_type':'SQLDef','id':'SQL.Update'},'parameters':{'table':'articles','column':'category','before':'bef','after':'aft'}},'cv':[{'condition':{'def_type':'SQLDef','id':'SQL.Transform'},'value':{'def_type':'ActionDef','id':'SQL.Execute'}}]}
    cat=expr.completion_catalog(); assert cat['context_types']['ダウンロード']=='FileSystem' and cat['context_types']['全FRBリポジトリ']=='Git'
    root=cat['roots']['FRB記事DB']; m=cat['members']; assert list(m[root])==['テーブル更新']; table=m[root]['テーブル更新']['result']; assert set(m[table])=={'articles','other'}
    fields=m[table]['articles']['result']; assert set(m[fields])=={'カテゴリー','title'}; assert list(m[m[fields]['カテゴリー']['result']])==['変換']
    assert db.read_bytes()==before;confirm.assert_not_called()

@pytest.mark.parametrize('approved',[False,True])
def test_update(db,approved):
    confirm=Mock(return_value=approved);expr=Expressions(db.parent,sql_confirm=confirm);before=rows(db)
    result=expr.run(COMMAND,None); confirm.assert_called_once(); plan=confirm.call_args.args[0]
    assert plan['parameters']==['aft','bef'] and plan['count']==2 and 'WHERE' in plan['sql']
    assert result['rows']==[[2 if approved else 0]]
    assert rows(db)==([(1,'aft','one',1),(2,'aft','two',2),*before[2:]] if approved else before)
    if approved:
        confirm.reset_mock();assert expr.run(COMMAND,None)['rows']==[[0]];confirm.assert_not_called()

@pytest.mark.parametrize('cmd',[COMMAND.replace('articles','missing'),COMMAND.replace('カテゴリー','id'),COMMAND.replace('カテゴリー','n'),COMMAND.replace("'bef','aft'","'bef'"),COMMAND+'.実行',COMMAND.replace('テーブル更新','テーブル検索'),COMMAND.replace("'bef','aft'","'bef',123"),COMMAND.replace('articles','全FRBリポジトリ')])
def test_invalid_no_write(db,cmd):
    confirm=Mock();before=db.read_bytes();expr=Expressions(db.parent,sql_confirm=confirm)
    with pytest.raises(ValueError):expr.run(cmd,None)
    assert db.read_bytes()==before;confirm.assert_not_called()

def test_literals_and_no_confirmation(db):
    with pytest.raises(ValueError,match='確認機能'):Expressions(db.parent).run(COMMAND,None)
    text="a'）．，、：,(); DROP TABLE articles; --"
    cmd=COMMAND.replace("'aft'","'"+text.replace("'","''")+"'")
    expr=Expressions(db.parent,sql_confirm=lambda _:True);assert expr.run(cmd,None)['rows']==[[2]];assert rows(db)[0][1]==text

def test_missing_db_no_create(tmp_path):
    expr=Expressions(tmp_path,sql_confirm=lambda _:True)
    with pytest.raises(ValueError,match='DBファイル'):expr.run(COMMAND,None)
    assert not list(tmp_path.iterdir())
    assert 'FRB記事DB' in expr.completion_catalog()['roots']

def test_http(db,monkeypatch):
    monkeypatch.setenv('USERPROFILE',str(db.parent.parent));confirm=Mock(return_value=True);git=Mock(side_effect=AssertionError('SQL is not Git'))
    root=Path(__file__).resolve().parents[3]/'FRB_Launch'/'config'
    h=ConsoleHost(root,git_runner=git,sql_confirm=confirm)
    try:
        def post(route):
            with urlopen(Request(h.url+route,data=json.dumps({'command':COMMAND}).encode(),headers={'Content-Type':'application/json'}),timeout=5) as r:return json.load(r)
        assert post('api/compile')['format']=='LogosData';confirm.assert_not_called()
        assert post('api/run')['rows']==[[2]];confirm.assert_called_once();git.assert_not_called()
    finally:h.close()


def test_sql_browser_completion_preview_and_update(db,monkeypatch):
    import os,re
    from playwright.sync_api import sync_playwright,expect
    monkeypatch.setenv('USERPROFILE',str(db.parent.parent))
    confirm=Mock(return_value=True); git=Mock(side_effect=AssertionError('SQL is not Git'))
    root=Path(__file__).resolve().parents[3]/'FRB_Launch'/'config'
    h=ConsoleHost(root,git_runner=git,sql_confirm=confirm)
    try:
        def read(path):
            with urlopen(h.url+path,timeout=5) as r:return r.read().decode()
        def api(path,opts):
            req=Request(h.url+path,data=opts['body'].encode() if opts.get('body') else None,headers=opts.get('headers',{}),method=opts.get('method','GET'))
            try:
                with urlopen(req,timeout=5) as r:return {'ok':True,'value':json.load(r)}
            except HTTPError as e:return {'ok':False,'value':json.load(e)}
        html=read(''); scripts=re.findall(r'<script defer src="([^"]+)"></script>',html); styles=re.findall(r'<link rel="stylesheet" href="([^"]+)">',html)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1100,'height':780});page.set_default_timeout(5000)
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_content(re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html));page.expose_function('testApi',api)
            page.evaluate('()=>{window.fetch=async(url,opts={})=>{const r=await window.testApi(url,opts);return {ok:r.ok,json:async()=>r.value};};}')
            for a in styles:page.add_style_tag(content=read(a))
            for a in scripts:page.add_script_tag(content=read(a))
            command=page.locator('#command');expect(command).to_be_enabled();popup=page.locator('#logos-completion')
            def choose(label):
                expect(popup).to_be_visible();popup.get_by_role('option').filter(has=page.get_by_text(label,exact=True)).click()
            command.press('Control+Space');choose('FRB記事DB');choose('テーブル更新');choose('articles');choose('カテゴリー');choose('変換()')
            assert command.input_value()=="FRB記事DB.テーブル更新.articles.カテゴリー.変換("
            command.press_sequentially("'bef','aft')");assert command.input_value()==COMMAND
            page.locator('#preview-json').click();expect(page.locator('#prompt-preview .logos-preview-json')).to_be_visible()
            assert json.loads(page.locator('#prompt-preview .logos-preview-json').inner_text())['cv'][0]['condition']['id']=='SQL.Transform'
            page.locator('#preview-cv').click();expect(page.locator('#prompt-preview .logos-cv-pair')).to_have_count(1)
            assert 'SQL.Execute' in page.locator('#prompt-preview').inner_text();confirm.assert_not_called()
            page.locator('#run').click();expect(page.locator('.entry .done')).to_have_text('✓ SQL更新完了')
            assert rows(db)[0][1]=='aft';confirm.assert_called_once();git.assert_not_called();assert not errors,errors
            browser.close()
    finally:h.close()
