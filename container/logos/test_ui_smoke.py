"""Browser UI smoke with actual HTTP data, using an injected transport.
Run from FRB_Studio: python container/logos/test_ui_smoke.py
Needs Playwright and Chromium (CHROMIUM_PATH optional).
No external Qiita access, no Qt/Windows verification.
"""
import json
import os
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright, expect

studio = Path(__file__).resolve().parents[2]
launch = studio.parent/'FRB_Launch'
sys.path.insert(0, str(launch/'src'))
from logos_launch import open_host


def main():
    host = open_host(launch, launch/'not-used-by-sample')
    try:
        def read(path):
            with urlopen(host.url+path, timeout=5) as res: return res.read()
        def api(path, options):
            data = options.get('body')
            req = Request(host.url+path, data=data.encode() if data else None,
                          headers=options.get('headers',{}), method=options.get('method','GET'))
            with urlopen(req,timeout=5) as res: return json.load(res)
        html=read('').decode(); scripts=re.findall(r'<script defer src="([^"]+)"></script>',html)
        styles=re.findall(r'<link rel="stylesheet" href="([^"]+)">',html)
        html=re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1100,'height':780}); page.set_default_timeout(5000)
            errors=[]; page.on('pageerror',lambda e: errors.append(str(e)))
            page.set_content(html); page.expose_function('testApi',api)
            page.evaluate('''()=>{window.fetch=async(url,opts={})=>({ok:true,json:async()=>window.testApi(url,opts)});}''')
            for a in styles: page.add_style_tag(content=read(a).decode())
            for a in scripts: page.add_script_tag(content=read(a).decode())
            page.locator('#preview-json').click();expect(page.locator('#prompt-preview .logos-preview-json')).to_be_visible()
            assert '旧実行経路' in page.locator('#prompt-preview').inner_text()
            assert 'steps' in json.loads(page.locator('#prompt-preview .logos-preview-json').inner_text())
            page.locator('#preview-cv').click();expect(page.locator('#prompt-preview')).to_contain_text('CV構造はありません')
            assert page.locator('.entry').count()==0
            page.locator('#run').click(); page.wait_for_selector('.frb-json-result-row')
            assert page.locator('.frb-json-result-row').count()==4
            assert page.evaluate('FRBWagamamaListSet.ListSet===FRBDataExplorer.DataExplorer')
            assert 'FRB, ESP32' in page.locator('.frb-json-result-row').first.inner_text()
            assert page.locator('.frb-json-result-row').first.evaluate('e=>e.getBoundingClientRect().height')==24
            assert page.locator('.frb-json-result-row').first.evaluate('e=>getComputedStyle(e).fontSize')=='12px'
            page.locator('.frb-json-result-row').first.click(button='right')
            menu=page.get_by_role('menuitem',name='行をコピー（Markdown表）'); assert menu.is_visible()
            page.evaluate('window.copied=null; FRBPopupUI.copyText=text=>{window.copied=text}')
            menu.click(); assert 'FRB, ESP32' in page.evaluate('window.copied')
            page.locator('.frb-data-row').first.click()
            output=page.get_by_role('button',name='出力方法');before=page.locator('.frb-data-list').bounding_box();output.click()
            popup=page.locator('.frb-wls-output-popup');popup.get_by_role('button',name='TSV（Excel用）').wait_for()
            assert not popup.get_by_role('button',name='Markdownリンク').count()
            assert page.locator('.frb-data-list').bounding_box()==before
            page.evaluate('FRBMarkdownCore.copyText=async text=>{window.outputText=text;return true;}')
            popup.get_by_role('button',name='TSV（Excel用）').click();page.wait_for_function('typeof outputText==="string"')
            assert 'FRB, ESP32' in page.evaluate('outputText') and page.locator('.frb-data-row').count()==4
            page.get_by_role('button',name='解除',exact=True).click()
            q=page.get_by_role('textbox',name='超わがまま検索')
            # Real Logos result list: select two distinct titles using the common combo.
            grid_before=page.locator('.frb-data-list').bounding_box();q.fill('タイトル='); popup=page.locator('.frb-choice-combo:visible')
            expect(popup).to_be_visible(); checks=popup.get_by_role('checkbox'); assert checks.count()>=2
            assert page.locator('.frb-data-list').bounding_box()==grid_before
            assert popup.evaluate('e=>getComputedStyle(e).position')=='fixed'
            assert popup.locator('.studio-smart-search-option-list').evaluate('e=>e.clientHeight>=Math.min(e.scrollHeight,72)')
            labels=popup.locator('[data-multi-value]>span'); first=labels.nth(0).inner_text();second=labels.nth(1).inner_text()
            labels.nth(0).click(); labels.nth(1).click();assert checks.nth(0).is_checked() and checks.nth(1).is_checked()
            assert labels.nth(0).evaluate('e=>getComputedStyle(e).textAlign')=='left'
            popup.get_by_role('button',name='複数選択を確定').click();q.press('Enter');expect(page.locator('.frb-json-result-row')).to_have_count(2)
            q.focus();q.press('End');q.press('/');expect(popup).to_be_visible();assert popup.get_by_role('checkbox',name=first+' を複数選択').is_checked() and popup.get_by_role('checkbox',name=second+' を複数選択').is_checked()
            popup.locator('.studio-smart-search-candidate-filter').press('Escape')
            q.fill('タグ=ESP32'); q.press('Enter')
            expect(page.locator('.frb-json-result-row')).to_have_count(1)
            page.get_by_role('button',name='超わがまま集計').click()
            assert page.locator('.frb-json-result-row').first.inner_text().strip().startswith('1')
            toggle=page.get_by_role('button',name='集計定義',exact=True);toggle.click();assert not page.locator('.frb-agg-layout').count();toggle.click();assert page.locator('.frb-agg-layout').is_visible()
            assert page.locator('.frb-agg-bar').bounding_box()['y']<q.bounding_box()['y']
            page.get_by_role('button',name='戻る',exact=True).click()
            expect(page.locator('.frb-json-result-row')).to_have_count(1)
            command=page.locator('#command'); command.fill('ブログ.Qiita.全記事.一覧表示(タイトル)'); command.press('Enter')
            page.wait_for_function("document.querySelectorAll('.entry .done').length === 2")
            assert page.locator('.entry').count()==2
            assert page.locator('.entry').last.locator('.frb-json-result-row').count()==4
            command.press('ArrowUp'); assert command.input_value()=='ブログ.Qiita.全記事.一覧表示(タイトル)'
            assert not errors,errors
            browser.close()
        print('PASS: Logos shared list, search, aggregate, back, history, two independent results')
    finally: host.close()

if __name__=='__main__': main()
