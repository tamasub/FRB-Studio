"""Browser regression: shared candidate UI and bounded Wagamama width; never commits."""
import os
import re
import json
from urllib.request import Request, urlopen
from pathlib import Path
import sys
from unittest.mock import Mock
from playwright.sync_api import sync_playwright, expect
studio=Path(__file__).resolve().parents[2]
launch=studio.parent/'FRB_Launch'
sys.path.insert(0,str(launch/'src'))
sys.path.insert(0,str(studio/'container'))
from logos.host import ConsoleHost
from logos.operations import get_articles

runner=Mock(side_effect=AssertionError('completion must not execute Git'))
host=ConsoleHost(launch/'config',get_articles,git_runner=runner)
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1150,'height':820});page.set_default_timeout(4000)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def read(path):
            with urlopen(host.url+path,timeout=5) as res: return res.read()
        def api(path,options):
            data=options.get('body')
            req=Request(host.url+path,data=data.encode() if data else None,headers=options.get('headers',{}),method=options.get('method','GET'))
            with urlopen(req,timeout=5) as res:return json.load(res)
        html=read('').decode();scripts=re.findall(r'<script defer src="([^"]+)"></script>',html);styles=re.findall(r'<link rel="stylesheet" href="([^"]+)">',html)
        page.set_content(re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html));page.expose_function('testApi',api)
        page.evaluate('()=>{window.fetch=async(url,opts={})=>({ok:true,json:async()=>window.testApi(url,opts)});}')
        for a in styles:page.add_style_tag(content=read(a).decode())
        for a in scripts:page.add_script_tag(content=read(a).decode())
        command=page.locator('#command');expect(command).to_be_enabled()
        popup=page.locator('#logos-completion');filter=popup.locator('.studio-smart-search-candidate-filter')
        def select(label):
            expect(popup).to_be_visible();option=popup.get_by_role('option').filter(has=page.get_by_text(label,exact=True));expect(option).to_have_count(1);option.click()
        command.press('Control+Space');expect(popup).to_be_visible();assert popup.bounding_box()['width']<=481
        select('全FRBリポジトリ');select('Git.Commit()');select('ダウンロード');select('files');select('最新ZIPファイル名');select('RETURN');command.press_sequentially(')')
        assert command.input_value()=='全FRBリポジトリ.Git.Commit(ダウンロード.files.最新ZIPファイル名.RETURN)',command.input_value()
        assert not page.locator('.entry').count();runner.assert_not_called()
        command.fill('FRB.Git.Statu');command.press('Control+Space');select('Git.Status');assert command.input_value()=='FRB.Git.Status'
        command.fill('FRB.Git.');command.click(button='right');expect(popup).to_be_visible();filter.press('Escape');assert command.input_value()=='FRB.Git.';expect(command).to_be_focused()
        command.fill('FRB');command.press_sequentially('．');expect(popup).to_be_visible();select('Git.Status');assert command.input_value()=='FRB．Git.Status'
        command.fill('Git');command.evaluate("e=>{e.dispatchEvent(new CompositionEvent('compositionstart'));e.value+='.';e.setSelectionRange(e.value.length,e.value.length);e.dispatchEvent(new InputEvent('input',{inputType:'insertText',data:'.',isComposing:true}));}");expect(popup).to_be_hidden();command.evaluate("e=>e.dispatchEvent(new CompositionEvent('compositionend'))")
        command.fill('');command.press_sequentially('/');assert command.input_value()=='/';expect(popup).to_be_hidden()
        command.fill('ブログ.Qiita.全記事.');command.press('Control+Space');assert '記事更新' not in popup.inner_text();select('一覧表示');select('タイトル');command.press_sequentially(',');select('タグ');command.press_sequentially(')');command.press('Enter');expect(page.locator('.entry .done')).to_have_count(1)
        q=page.get_by_role('textbox',name='超わがまま検索');q.press('/');candidate=page.locator('.studio-smart-search-suggestions:visible');expect(candidate).to_be_visible();assert candidate.bounding_box()['width']<=481;assert q.bounding_box()['width']>candidate.bounding_box()['width']
        q.press('Escape')
        command.fill('Git.Push(FRB)');page.locator('#favorite').click();expect(page.locator('#command-notice')).to_have_text('コマンドを登録しました')
        command.fill('');page.locator('#command-history').click();select('Git.Push(FRB)');assert command.input_value()=='Git.Push(FRB)';runner.assert_not_called()
        page.locator('#capability-tree').click();tree=page.locator('.logos-capability-popup');expect(tree).to_be_visible();tree.locator('summary').filter(has_text=re.compile('^FRB ')).click();tree.get_by_role('button',name='Git.Push',exact=True).first.click();assert command.input_value()=='FRB.Git.Push';runner.assert_not_called()
        command.fill('Git.Unknown(FRB)');command.press('Enter');expect(page.get_by_role('button',name='エラーブロックを削除')).to_be_visible();page.get_by_role('button',name='エラーブロックを削除').click();expect(page.locator('.entry')).to_have_count(1)
        saved=json.loads(read('api/history'));assert saved['favorites']==['Git.Push(FRB)'];assert saved['history'][0]=='Git.Unknown(FRB)'
        # Delete a saved row without selecting it or closing the popup. Arrow history follows storage.
        command.fill('未実行の入力');page.locator('#command-history').click();expect(popup).to_be_visible()
        filter.fill('Git.Push');popup.get_by_role('button',name='Git.Push(FRB) を削除（登録・履歴）').click()
        expect(popup.get_by_role('option')).to_have_count(0);expect(popup).to_be_visible();assert command.input_value()=='未実行の入力'
        assert json.loads(read('api/history'))['favorites']==[]
        filter.fill('');popup.get_by_role('button',name='Git.Unknown(FRB) を削除（登録・履歴）').click();expect(popup.get_by_role('option')).to_have_count(1)
        assert 'Git.Unknown(FRB)' not in json.loads(read('api/history'))['history'];filter.press('Escape');command.press('ArrowUp');assert command.input_value().startswith('ブログ.')
        # A completed block is removable, but its command remains in persisted history.
        page.get_by_role('button',name='実行済みブロックを削除').click();expect(page.locator('.entry')).to_have_count(0)
        assert json.loads(read('api/history'))['history'][0].startswith('ブログ.')
        page.set_viewport_size({'width':360,'height':600});command.fill('FRB.');command.press('Control+Space');expect(popup).to_be_visible();b=popup.bounding_box();assert b['x']>=0 and b['x']+b['width']<=360
        # Standalone Editor instances in a modal: no Console IDs or execution transport.
        filter.press('Escape');page.set_viewport_size({'width':1150,'height':820})
        page.evaluate("""catalog=>{
          const dialog=document.createElement('dialog');dialog.id='editor-contract-dialog';dialog.style.width='min(850px,90vw)';
          const form=document.createElement('form');dialog.append(form);
          const roots=['editor-contract-a','editor-contract-b'].map(id=>{
            const root=document.createElement('div');root.id=id;form.append(root);return root;
          });
          document.body.append(dialog);dialog.showModal();
          window.editorContract={changes:[],commits:[],formSubmits:0};
          form.addEventListener('submit',e=>{e.preventDefault();window.editorContract.formSubmits++;});
          window.editorContract.instances=roots.map((root,i)=>FRBLogosEditor.mount(root,{
            catalog,initialValue:i?'FRB.Git.Statu':'FRB.',
            onChange:value=>window.editorContract.changes.push([i,value]),
            ...(i?{}:{onSubmit:value=>window.editorContract.commits.push(value)})
          }));
        }""",json.loads(read('api/config'))['completion'])
        modal=page.locator('#editor-contract-dialog')
        a=modal.locator('#editor-contract-a input');b=modal.locator('#editor-contract-b input')
        assert a.get_attribute('aria-controls')!=b.get_attribute('aria-controls')
        assert a.get_attribute('id') is None and b.get_attribute('id') is None
        expect(modal.locator('#editor-contract-a button[aria-label="コマンドを登録"]')).to_be_disabled()
        a.press('Control+Space');modal_popup=modal.locator('#'+a.get_attribute('aria-controls'));expect(modal_popup).to_be_visible()
        modal_popup.get_by_role('option').filter(has=page.get_by_text('Git.Status',exact=True)).click()
        assert a.input_value()=='FRB.Git.Status' and b.input_value()=='FRB.Git.Statu'
        a.press('Enter');b.press('Enter')
        assert page.evaluate('editorContract.commits')==['FRB.Git.Status']
        assert page.evaluate('editorContract.formSubmits')==0
        assert page.evaluate('editorContract.changes')==[[0,'FRB.Git.Status']]
        modal.locator('#editor-contract-b button[aria-label="能力ツリー"]').click()
        expect(modal.locator('.logos-capability-popup')).to_be_visible()
        page.evaluate('editorContract.instances.forEach(editor=>editor.destroy())')
        assert modal.locator('input,.logos-capability-popup,.frb-choice-combo').count()==0
        page.evaluate('document.getElementById("editor-contract-dialog").close();document.getElementById("editor-contract-dialog").remove()')
        assert not errors,errors;runner.assert_not_called();browser.close()
    print('PASS: shared candidates, nested Git composition, Qiita read-only, cursor replacement, right click, Escape, slash literal, bounded widths, no execution')
finally:host.close()
