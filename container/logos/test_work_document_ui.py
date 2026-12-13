"""Browser smoke: definition order, explicit run/re-run and existing list UI."""
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from unittest.mock import Mock
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright, expect

studio = Path(__file__).resolve().parents[2]
launch = studio.parent/'FRB_Launch'
sys.path.insert(0, str(launch/'src'))
from logos_launch import open_host


def main():
    with TemporaryDirectory() as tmp:
        path=Path(tmp)/'work.json'
        commands=['Git.Status(FRB)', 'Git.Push(FRB)', 'Git.Unknown(FRB)']
        path.write_text(json.dumps({'type':'logos','version':'0.1','title':'任意の業務','blocks':[{'command':c} for c in commands]},ensure_ascii=False),encoding='utf8')
        runner=Mock(return_value={'columns':['結果'],'rows':[['mock']], 'trace':[], 'outcome':'success'})
        host=open_host(launch, tmp, git_runner=runner, document_path=path)
        try:
            def read(a):
                with urlopen(host.url+a,timeout=5) as r:return r.read().decode()
            def api(a,opts):
                body=opts.get('body'); req=Request(host.url+a,data=body.encode() if body else None,headers=opts.get('headers',{}),method=opts.get('method','GET'))
                try:
                    with urlopen(req,timeout=5) as r:return {'ok':True,'value':json.load(r)}
                except HTTPError as e:return {'ok':False,'value':json.load(e)}
            html=read('');scripts=re.findall(r'<script defer src="([^"]+)"></script>',html);styles=re.findall(r'<link rel="stylesheet" href="([^"]+)">',html)
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
                page=browser.new_page(viewport={'width':1100,'height':780});page.set_default_timeout(5000)
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.set_content(re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html));page.expose_function('testApi',api)
                page.evaluate('()=>{window.fetch=async(url,opts={})=>{const r=await window.testApi(url,opts);return {ok:r.ok,json:async()=>r.value};};}')
                for a in styles:page.add_style_tag(content=read(a))
                for a in scripts:page.add_script_tag(content=read(a))
                expect(page.locator('#command')).to_be_enabled()
                expect(page.locator('.logos-document-title')).to_have_text('任意の業務')
                blocks=page.locator('.entry');expect(blocks).to_have_count(3)
                assert page.locator('.command-text').all_text_contents()==commands
                expect(page.get_by_text('未実行',exact=True)).to_have_count(3)
                assert not page.locator('.logos-list').count()
                runner.assert_not_called(); assert json.loads(read('api/history'))['history']==[]
                blocks.nth(0).locator('.logos-block-run').click();expect(blocks.nth(0).locator('.done')).to_be_visible()
                runner.assert_called_once_with('status',{'repositories':['frb']})
                expect(blocks).to_have_count(3);expect(blocks.nth(0).locator('.logos-list')).to_have_count(1)
                assert '取得結果：' not in blocks.nth(0).inner_text()
                blocks.nth(0).locator('.logos-block-run').click();expect(blocks.nth(0).locator('.done')).to_be_visible()
                assert runner.call_count==2;expect(blocks.nth(0).locator('.logos-list')).to_have_count(1)
                expect(blocks.nth(1).get_by_text('未実行',exact=True)).to_be_visible()
                blocks.nth(2).locator('.logos-block-run').click();expect(blocks.nth(2).locator('.error')).to_be_visible()
                assert runner.call_count==2
                blocks.nth(2).get_by_role('button',name='エラーブロックを削除').click();expect(blocks).to_have_count(2)
                blocks.nth(1).locator('.logos-block-run').click();expect(blocks.nth(1).locator('.done')).to_be_visible()
                runner.assert_called_with('ready_push',{'repositories':['frb']})
                assert runner.call_count==3
                page.locator('#command').fill('Git.Status(FRB_Studio)');page.locator('#run').click();expect(blocks).to_have_count(3);expect(blocks.last.locator('.done')).to_be_visible()
                runner.assert_called_with('status',{'repositories':['studio']})
                assert not errors,errors
                assert [b['command'] for b in json.loads(path.read_text())['blocks']]==commands
                browser.close()
            print('PASS: JSON order, no auto-run, individual execution, rerun replaces result, error/delete, free input, no redundant count, file unchanged')
        finally:host.close()

if __name__=='__main__':main()
