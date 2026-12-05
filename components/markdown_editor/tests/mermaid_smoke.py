"""Real Studio Mermaid bundle; actual rendering, source fidelity, and invalid source."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ (base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1450,'height':1100});errors=[];requests=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url))
    if os.environ.get('FRB_TEST_FILE'):
        page.goto((base/'experiment.html').as_uri())
    else:page.set_content(html)
    page.evaluate("editor.cm.setOption('viewportMargin',Infinity)")
    page.locator('#mermaid').click()
    page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length===4",timeout=30000)
    assert page.locator('.frb-layout-diagram svg').count()==4
    assert page.evaluate('editor.getValue()===mermaidSample && changes===0')
    assert page.locator('.frb-layout-diagram svg').evaluate_all('(ss)=>new Set(ss.map(s=>s.id)).size===4')
    assert page.locator('.frb-grid .frb-layout-diagram[data-state=ready]').count()==1
    print('PASS: actual Mermaid flowchart, sequence, state, class in document, Box and cell; source unchanged')
    if os.environ.get('FRB_SCREENSHOT'):page.screenshot(path=os.environ['FRB_SCREENSHOT'])
    page.locator('.frb-layout-widget').first.hover();page.locator('.frb-layout-edit').first.click()
    assert page.evaluate('editor.getValue()===mermaidSample')
    assert page.locator('.frb-layout-diagram').count()==4
    assert page.locator('.frb-bounded-source-input').is_visible()
    page.locator('.frb-bounded-source-input').press('Escape')
    page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length===4")
    print('PASS: fenced source editing and preview restoration')
    page.evaluate('editor.setValue("```mermaid\\ninvalid syntax !\\n```");editor.blur()')
    page.locator('.frb-diagram-fallback').wait_for()
    assert page.evaluate('editor.getValue().includes("invalid syntax !")')
    page.evaluate("(v)=>{editor.setValue(v);editor.blur()}", '<diagram>\n%%{init: {securityLevel: "loose"}}%%\nflowchart TD\nA-->B\n</diagram>')
    assert page.locator('.frb-diagram-fallback').count()==1
    page.evaluate("(v)=>{editor.setValue(v);editor.blur()}", '<diagram>\nflowchart TD\nA@{img: "https://example.com/a.png"}\n</diagram>')
    assert page.locator('.frb-diagram-fallback').count()==1
    assert not [r for r in requests if r.startswith(('http:','https:'))],requests
    print('PASS: invalid syntax/config/external image fallback, source intact, no HTTP requests')
    page.evaluate('editor.setValue(mermaidSample);editor.blur()')
    page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length===4")
    assert page.evaluate('editor.getValue()===mermaidSample')
    assert not errors,errors
    legacy='<diagram>\nA[旧形式] --> B[互換]\n</diagram>'
    page.evaluate('(v)=>{editor.setValue(v);editor.blur()}',legacy)
    page.locator('.frb-layout-diagram[data-state=ready]').wait_for()
    assert page.evaluate('editor.getValue()')==legacy
    assert not errors,errors
    print('PASS: recovery, reload and legacy headerless graph without source mutation')
    browser.close()
