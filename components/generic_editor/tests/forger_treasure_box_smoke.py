"""Actual Node host and Chromium: parent/child/grandchild/great-grandchild Object return contract."""
import json, os, pathlib, subprocess, tempfile, urllib.request, urllib.error, re
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3]
source=root/'tests/option_settings/fixtures/frb_treasure_box_inline_legacy.json'

def run_test(page, doc, original):
    page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
    parent=page.locator('#field_data_sources')
    before=doc.read_bytes()
    assert parent.locator('tbody tr').count()==1
    assert 'Qiita記事一覧' in parent.inner_text()
    parent.get_by_role('button',name='＋ 新規追加').click()
    child=page.locator('dialog[open]').last
    assert child.count()==1
    child.get_by_label('名称',exact=True).fill('キャンセル')
    child.get_by_role('button',name='Cancel').click()
    assert parent.locator('tbody tr').count()==1 and doc.read_bytes()==before
    assert not page.evaluate('JSON.parse(window.frbEditorTabState()).dirty')
    print('PASS: Cancel preserves parent, disk and clean state',flush=True)
    parent.get_by_role('button',name='＋ 新規追加').click()
    child.get_by_role('button',name='OK',exact=True).click()
    assert child.is_visible()  # required fields prevent return
    child.get_by_label('名称',exact=True).fill('Zenn記事一覧')
    child.get_by_label('URL / Path',exact=True).fill('https://example.invalid/zenn')
    child.get_by_label('Data Type',exact=True).fill('zenn_articles')
    nested=child.locator('.ge-object-array')
    nested.get_by_role('button',name='＋ 新規追加').click()
    assert page.locator('dialog[open]').count()==2
    grandchild=page.locator('dialog[open]').last
    grandchild.get_by_label('ラベル',exact=True).fill('孫からの戻り値')
    deep=grandchild.locator('.ge-object-array')
    deep.get_by_role('button',name='＋ 新規追加').click()
    assert page.locator('dialog[open]').count()==3
    great=page.locator('dialog[open]').last
    great.get_by_label('メモ',exact=True).fill('消えるひ孫')
    great.get_by_role('button',name='Cancel').click()
    assert deep.locator('tbody tr').count()==0 and doc.read_bytes()==before
    deep.get_by_role('button',name='＋ 新規追加').click()
    great.get_by_label('メモ',exact=True).fill('ひ孫からの戻り値')
    great.get_by_role('button',name='OK',exact=True).click()
    assert page.locator('dialog[open]').count()==2
    assert 'ひ孫からの戻り値' in deep.inner_text() and doc.read_bytes()==before
    grandchild.get_by_role('button',name='OK',exact=True).click()
    assert page.locator('dialog[open]').count()==1
    assert '孫からの戻り値' in nested.inner_text()
    # A parent save bridge while a child is open must accept only the child.
    page.evaluate('window.frbEditorSave()')
    assert page.locator('dialog[open]').count()==0
    assert parent.locator('tbody tr').count()==2 and doc.read_bytes()==before
    assert page.evaluate('JSON.parse(window.frbEditorTabState()).dirty')
    print('PASS: four levels share Generic Editor; great-grandchild Cancel/OK, recursive return, no disk write',flush=True)
    parent.locator('tbody tr').first.dblclick()
    child.get_by_label('名称',exact=True).fill('Qiita関連記事')
    child.get_by_role('button',name='OK',exact=True).click()
    parent.get_by_role('button',name='↓',exact=True).click()
    assert 'Zenn記事一覧' in parent.locator('tbody tr').first.inner_text()
    page.locator('#save').click()
    page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'")
    saved=json.loads(doc.read_text(encoding='utf8'))
    assert saved['view_def']==original['view_def'] and saved['unrelated']==original['unrelated']
    assert saved['data_sources'][0]['children']==[{'label':'孫からの戻り値','children':[{'memo':'ひ孫からの戻り値'}]}]
    assert saved['data_sources'][1]['caption']=='Qiita関連記事'
    assert saved['data_sources'][1]['unknown']=='keep'
    assert not page.evaluate('JSON.parse(window.frbEditorTabState()).dirty')
    page.locator('#reset').click()
    page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
    assert 'Zenn記事一覧' in parent.locator('tbody tr').first.inner_text()
    parent.locator('tbody tr').first.click()
    parent.get_by_role('button',name='削除').click()
    assert parent.locator('tbody tr').count()==1
    assert json.loads(doc.read_text(encoding='utf8'))==saved
    page.locator('#save').click()
    page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'")
    assert json.loads(doc.read_text(encoding='utf8'))['data_sources']==[saved['data_sources'][1]]
    print('PASS: row edit, ordering, delete, JSON persistence, reload and unrelated values preserved',flush=True)
    if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'])

def run_id_test(page, doc, original):
    page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
    parent=page.locator('#field_data_sources')
    before=doc.read_bytes()
    assert parent.get_by_role('button',name='＋ 新規追加').is_disabled()
    parent.locator('tbody tr').first.dblclick()
    child=page.locator('dialog[open]').last
    assert 'Data Source' in child.locator('.ge-child-heading').inner_text()
    nested=child.locator('.ge-object-array')
    assert nested.get_by_role('button',name='＋ 新規追加').is_disabled()
    nested.locator('tbody tr').first.dblclick()
    grand=page.locator('dialog[open]').last
    assert 'Grandchild' in grand.locator('.ge-child-heading').inner_text()
    deep=grand.locator('.ge-object-array')
    deep.locator('tbody tr').first.dblclick()
    great=page.locator('dialog[open]').last
    assert page.locator('dialog[open]').count()==3
    assert 'Great-grandchild' in great.locator('.ge-child-heading').inner_text()
    great.get_by_label('メモ',exact=True).fill('消えるひ孫')
    great.get_by_role('button',name='Cancel').click()
    assert '消えるひ孫' not in deep.inner_text()
    deep.locator('tbody tr').first.dblclick()
    great.get_by_label('メモ',exact=True).fill('横からつまんだひ孫！！')
    great.get_by_role('button',name='OK',exact=True).click()
    assert '横からつまんだひ孫！！' in deep.inner_text()
    # The same array can contain items with different ViewDefs.
    deep.locator('tbody tr').nth(1).dblclick()
    other=page.locator('dialog[open]').last
    assert 'Grandchild' in other.locator('.ge-child-heading').inner_text()
    other.get_by_label('ラベル',exact=True).fill('同じIDを別階層で再利用')
    other.locator('.ge-object-array tbody tr').first.dblclick()
    leaf=page.locator('dialog[open]').last
    assert page.locator('dialog[open]').count()==4
    leaf.get_by_label('メモ',exact=True).fill('さらに深いところ')
    leaf.get_by_role('button',name='OK',exact=True).click()
    other.get_by_role('button',name='OK',exact=True).click()
    grand.get_by_role('button',name='OK',exact=True).click()
    child.get_by_role('button',name='OK',exact=True).click()
    assert page.locator('dialog[open]').count()==0
    assert doc.read_bytes()==before
    assert page.evaluate('JSON.parse(window.frbEditorTabState()).dirty')
    page.locator('#save').click()
    page.wait_for_function("document.querySelector('#status').textContent==='保存しました。'")
    saved=json.loads(doc.read_text(encoding='utf8'))
    expected=json.loads(json.dumps(original));items=expected['data_sources'][0]['children'][0]['children']
    items[0]['memo']='横からつまんだひ孫！！';items[1]['label']='同じIDを別階層で再利用';items[1]['children'][0]['memo']='さらに深いところ'
    assert saved==expected
    page.locator('#reset').click()
    page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
    parent.locator('tbody tr').first.dblclick()
    child.locator('.ge-object-array tbody tr').first.dblclick()
    assert '横からつまんだひ孫！！' in page.locator('dialog[open]').last.inner_text()
    print('PASS: flat ID definitions, mixed/reused IDs at multiple depths (5 levels), Cancel/OK, parent-only save and reload',flush=True)
    if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'])

with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
    d=pathlib.Path(d);doc=d/'FRB Treasure Box.json'
    id_mode=os.environ.get('FRB_ID_REFERENCE')=='1'
    if id_mode:
        original=json.loads((root.parent/'FRB_Launch/examples/FRBTreasureBoxGreatGrandchild_横からつまめ.json').read_text(encoding='utf8'))
        original['data_sources'][0]['children'][0]['children'].append({'view_def_id':'grandchild','label':'別種の行','children':[{'view_def_id':'great_grandchild','memo':'再利用'}]})
        original['data_sources'][0]['unknown']='keep'
    else:
        original=json.loads(source.read_text(encoding='utf8'))
        # Extra child field only for recursive verification, not part of shipped template.
        array=original['view_def']['views'][0]['sections'][0]['fields'][0]
        array['item_view_def']['views'][0]['sections'][0]['fields'].append({
            'field':'children','caption':'子データ','type':'objectArray','columns':[{'field':'label','caption':'ラベル'}],
            'new_item':{'label':''},'item_view_def':{'editor':'generic_editor','app':{'name':'Grandchild'},'views':[{'sections':[{'type':'form','dataPath':'$','fields':[{'field':'label','caption':'ラベル','type':'text','edit':{'required':True}}]}]}]}})
        grand=array['item_view_def']['views'][0]['sections'][0]['fields'][-1]
        grand['new_item']['children']=[]
        grand['item_view_def']['views'][0]['sections'][0]['fields'].append({
            'field':'children','caption':'ひ孫データ','type':'objectArray','columns':[{'field':'memo','caption':'メモ'}],
            'new_item':{'memo':''},'item_view_def':{'editor':'generic_editor','app':{'name':'Great-grandchild'},'views':[{'sections':[{'type':'form','dataPath':'$','fields':[{'field':'memo','caption':'メモ','type':'text','edit':{'required':True}}]}]}]}})
        array['new_item']['children']=[]
        original['data_sources'][0].update(children=[],unknown='keep')
    original['unrelated']={'日本語':[1,2]}
    doc.write_text(json.dumps(original,ensure_ascii=False),encoding='utf8')
    child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(d),'--user-root',str(d),'--document',str(doc)],stdout=subprocess.PIPE,text=True)
    try:
        info=json.loads(child.stdout.readline());origin=f'http://127.0.0.1:{info["port"]}'
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        # Use the same HTTP bridge as existing Forger smoke tests. This also
        # works in sandboxes that isolate Chromium from the Node loopback.
        headers={'X-FRB-Option-Token':info['token'],'Content-Type':'application/json'}
        def http(path,method='GET',body=None):
            req=urllib.request.Request(origin+path,headers=headers,data=body.encode('utf8') if body else None,method=method)
            try: res=urllib.request.urlopen(req,timeout=10)
            except urllib.error.HTTPError as e: res=e
            return {'status':res.code,'body':res.read().decode('utf8')}
        page.expose_function('hostRequest',http)
        html=http('/')['body'].replace('<script type="module" src="/editor.js"></script>','').replace('<link rel="stylesheet" href="/editor.css"/>','<style>'+http('/editor.css')['body']+'</style>')
        page.set_content(html)
        page.evaluate("()=>{window.fetch=async(url,opts={})=>{const r=await window.hostRequest(url,opts.method||'GET',opts.body||null);return {ok:r.status<400,status:r.status,json:async()=>JSON.parse(r.body)}}}")
        combined='\n'.join(http(x)['body'] for x in ['/field_contract.mjs','/markdown_assets.mjs','/markdown_field.mjs','/editor.js'])
        combined=re.sub(r'^import .*?;\s*$', '',combined,flags=re.M).replace('export ','').replace("const token = qs.get('token');",'const token = '+json.dumps(info['token'])+';')
        page.add_script_tag(content='(()=>{'+combined+'\n})();')
        (run_id_test if id_mode else run_test)(page,doc,original)
        assert not errors,errors
        browser.close()
    finally:child.terminate();child.wait()
