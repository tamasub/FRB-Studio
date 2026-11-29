"""Semantic layout composition and source preservation, Chromium via inline local assets."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ (base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html);page.evaluate("editor.cm.setOption('viewportMargin',Infinity)");page.locator('#layout').click()
    original=page.evaluate('editor.getValue()');assert original==page.evaluate('layoutSample')
    assert page.locator('.frb-layout-column').count()==1 and page.locator('.frb-layout-row').count()==1
    page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length===2")
    assert page.locator('.frb-layout-box').count()==4 and page.locator('.frb-layout-diagram svg').count()==2
    assert page.locator('.frb-layout-row > .frb-layout-box').count()==2
    assert page.locator('.frb-layout-column .frb-grid-preview').count()==1
    assert page.locator('.frb-grid:not(.frb-grid-preview) .frb-layout-box').count()==1
    assert page.locator('.frb-layout-column .flowchart-link').count()==2
    assert page.evaluate('changes===0 && document.querySelector("#raw").value===layoutSample')
    if os.environ.get('FRB_LAYOUT_SCREENSHOT'):page.screenshot(path=os.environ['FRB_LAYOUT_SCREENSHOT'])
    print('PASS: all four components, nested table and box, graph edges, no source mutation')
    page.locator('.frb-layout-widget').first.hover();page.locator('.frb-layout-edit').first.click()
    assert page.locator('.frb-layout-column').count()==0
    assert page.evaluate('editor.getValue()')==original
    page.evaluate('editor.cm.setCursor({line:4,ch:0})');page.keyboard.insert_text('追加 ')
    assert '追加 ' in page.evaluate('editor.getValue()')
    page.keyboard.press('Control+z');assert page.evaluate('editor.getValue()')==original
    page.locator('#raw').click();assert page.locator('.frb-layout-column').count()==1
    print('PASS: source editing, undo, passive display restoration')
    for kind in ['box','row','column','diagram']:
        page.locator('#insert-component').select_option(kind)
        assert page.evaluate(f'editor.getValue().includes(FRBLayoutCore.templates.{kind})')
    changed=page.evaluate('editor.getValue()');page.evaluate('editor.setValue(editor.getValue());editor.blur()');assert page.evaluate('editor.getValue()')==changed
    page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length>=3")
    assert page.locator('.frb-layout-diagram svg').count()>=3
    standard=page.evaluate('editor.exportStandardMarkdown()');assert '<box>' not in standard and '<row>' not in standard and '<column>' not in standard and '<diagram>' not in standard and '```mermaid' in standard and 'frb-table' not in standard
    assert page.evaluate('editor.getValue()')==changed
    print('PASS: add all components, reload, standard export without modifying canonical source')
    page.evaluate('editor.setValue(layoutSample);editor.blur()')
    cell=page.locator('.frb-grid:not(.frb-grid-preview) > .frb-grid-scroll > .frb-grid-layout > table > tbody > tr > [data-row="1"][data-col="1"]')
    cell.click(position={'x':6,'y':6});page.keyboard.press('F2');assert page.locator('.frb-markdown-compact .frb-component-picker').count()==1
    page.locator('.frb-markdown-compact .frb-component-picker').select_option('row')
    assert page.evaluate('editor.getValue()')==original
    assert '<row>' in page.evaluate('editor._grids[0].editing.component.getValue()')
    page.keyboard.press('Enter');assert '<row>' in json.loads(page.evaluate('editor.getValue()').split('```frb-table\n')[1].split('\n```')[0])['rows'][1][1]
    page.keyboard.press('Control+z');assert page.evaluate('editor.getValue()')==original
    print('PASS: insert component inside cell, scoped commit and undo')
    page.evaluate('editor.setValue("<box>\\n<script>alert(1)</script>\\n<img src=x onerror=alert(1)>\\n</box>\\n\\n```text\\n<row>\\n</row>\\n```\\n\\n<diagram>\\ninvalid syntax !\\n</diagram>");editor.blur()')
    assert page.locator('.frb-layout-box script,.frb-layout-box img').count()==0
    assert '<script>alert(1)</script>' in page.locator('.frb-layout-box').inner_text()
    page.locator('.frb-diagram-fallback').wait_for()
    assert page.locator('.frb-layout-row').count()==0 and page.locator('.frb-diagram-fallback').count()==1
    page.evaluate('editor.setValue("<box>\\n<row>\\n不完全\\n</box>");editor.blur()');assert page.locator('.frb-layout-box').count()==0 and '不完全' in page.evaluate('editor.getValue()')
    print('PASS: inert untrusted text, fenced code, unsupported graph fallback, malformed source preserved')
    page.evaluate('editor.setValue(layoutSample);editor.blur()');page.locator('#readonly').check();assert page.locator('#insert-component').is_disabled();assert page.evaluate('editor.insertComponent("box")') is False;assert page.evaluate('editor.getValue()')==original
    page.locator('#theme').click();assert page.locator('.frb-layout-box').first.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(37, 40, 48)'
    print('PASS: read-only and dark theme')
    assert not errors,errors
    browser.close()
