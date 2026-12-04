"""Property spacing, explicit table source affordance and visible-line click contract."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script>')+'</script>',html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1300,'height':850});page.set_default_timeout(4000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
    def load(raw):
        page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.scrollTo(0,0)}',raw)
    def val():return page.evaluate('editor.getValue()')
    raw='---\ntitle: "sample"\n---\n\n# 01｜文章\n\n本文'
    load(raw);prop=page.locator('.frb-doc-properties');assert page.locator('.frb-properties-gap').count()==0
    assert val()==raw
    # Focus from a fresh preview; compare initial caret height with input/Backspace.
    page.evaluate('()=>{editor.cm.focus();editor.cm.setCursor(3,0)}');page.wait_for_timeout(80)
    caret=lambda:page.evaluate("()=>{const c=editor.cm.getCursor(),r=editor.cm.charCoords(c,'local');return r.bottom-r.top}")
    first=caret();page.keyboard.insert_text('A');page.keyboard.press('Backspace');assert val()==raw
    after=caret();assert first>=20 and abs(first-after)<=1,(first,after)
    page.evaluate('editor.blur()');assert val()==raw
    assert page.evaluate("parseFloat(getComputedStyle(document.querySelector('.frb-doc-properties')).marginBottom)")==2
    prop.locator('.frb-doc-properties-head').click();assert val()==raw
    print('PASS: normal-height editable gap, folding and source unchanged',flush=True)
    for raw in ['| アプリ | 世代 |\n| --- | ---: |\n| Forger | 4 |\n\n本文', '```frb-table\n'+json.dumps({'version':1,'rows':[['A','B'],['x','y']],'align':['left','right']})+'\n```\n\n本文']:
        load(raw);wrap=page.locator('.frb-table-interactive').first;button=wrap.get_by_role('button',name='表の原文を編集');page.mouse.move(0,0)
        page.wait_for_timeout(150);before=wrap.bounding_box();assert button.evaluate('e=>getComputedStyle(e).opacity')=='0'
        wrap.hover();page.wait_for_timeout(150);assert button.evaluate('e=>getComputedStyle(e).opacity')=='1';assert wrap.bounding_box()==before
        button.click();inp=wrap.locator('.frb-grid-source-input');inp.wait_for();assert val()==raw;inp.press('Escape');assert val()==raw
        page.evaluate('()=>{editor.cm.focus();editor.cm.setCursor(0,0)}');page.mouse.move(0,0);page.wait_for_timeout(150)
        assert wrap.locator('.frb-table-source-toggle').evaluate('e=>getComputedStyle(e).opacity')=='1'
    print('PASS: standard/rich table hover or caret, explicit source, cancel, unchanged geometry',flush=True)
    sample=Path(__file__).resolve().parents[4]/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json'
    raw=json.loads(sample.read_text(encoding='utf8'))['body'] if sample.exists() else '\n\n'.join('# H'+str(i)+' — 章' for i in range(80))
    load(raw);page.evaluate('editor.cm.scrollTo(0,1e6)');page.wait_for_timeout(250)
    for label in ['H2 — 章','H5 — 詳細'] if sample.exists() else ['H75 — 章','H77 — 章']:
        line=page.locator('.CodeMirror pre').filter(has_text=label).first;r=line.bounding_box();assert r
        expected=raw.split('\n').index(next(s for s in raw.split('\n') if label in s))
        page.mouse.click(r['x']+180,r['y']+r['height']/2);page.wait_for_timeout(100)
        assert page.evaluate('editor.cm.getCursor().line')==expected,(label,page.evaluate('editor.cm.getCursor()'))
        assert abs(line.bounding_box()['y']-r['y'])<=3,(label,r,line.bounding_box())
        assert val()==raw
    print('PASS: real mouse clicks on visible heading, caret correct and vertical position preserved',flush=True)
    assert not errors,errors;b.close()
