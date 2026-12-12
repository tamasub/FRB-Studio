"""Qiita comparison 09, document code geometry and offline syntax coloring."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1400,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
    page.add_style_tag(content='.frb-markdown-editor > .CodeMirror{font-size:13px;}')
    def source(s):page.evaluate('s=>{editor.setValue(s);editor.blur();editor.cm.scrollTo(0,0);editor.cm.refresh()}',s)
    def actual():return page.evaluate('editor.getValue()')
    def style(sel):return page.locator(sel).first.evaluate('e=>{const s=getComputedStyle(e);return {h:e.getBoundingClientRect().height,top:e.getBoundingClientRect().top,pt:s.paddingTop,pb:s.paddingBottom,pl:s.paddingLeft,rad:s.borderRadius,bg:s.backgroundColor,color:s.color,line:s.lineHeight}}')
    text='## 09. 親項目なしの箇条書き\n\n- 半角0個\n\n - 半角1個\n\n  - 半角2個\n\n   - 半角3個\n\n    - 半角4個\n\n通常文\n\n次の段落'
    source(text); assert actual()==text
    items=page.locator('pre.frb-structured-list');assert items.count()==4
    tops=items.evaluate_all('es=>es.map(e=>e.getBoundingClientRect().top)');gaps=[round(b-a,2) for a,b in zip(tops,tops[1:])]
    assert all(22<=x<=28 for x in gaps),gaps
    assert page.locator('pre.frb-list-gap').count()==3
    code=style('pre.frb-indented-code');assert code['rad']=='7px' and code['bg']=='rgb(32, 34, 33)' and float(code['pt'][:-2])>=9 and float(code['pl'][:-2])>=12,code
    assert page.locator('pre.frb-indented-code').inner_text()=='- 半角4個'
    print('PASS: case09 gap px',gaps,'code height',code['h'],'radius',code['rad'])
    page.evaluate('editor.focus();editor.cm.setCursor(3,0)');assert page.locator('pre.frb-list-gap').count()==2
    page.keyboard.insert_text('new');assert actual().split('\n')[3]=='new';page.evaluate('editor.cm.undo()');assert actual()==text
    print('PASS: compressed blank line is still editable; undo restores exact source')
    text='```json\n{\n  "name": "日本語 <img src=x onerror=alert(1)>",\n  "version": 1,\n  "read_only": true,\n  "value": null\n}\n```\n\n<details open><summary>JSON</summary>\n\n```json\n{"name":"日本語","read_only":true}\n```\n\n</details>\n\n```python\nprint("hello")\n```\n\n```unknown-language\nraw\n```'
    source(text);assert actual()==text
    assert page.locator('pre.frb-fenced .frb-code-token-string').count()>=2
    assert page.locator('pre.frb-fenced .frb-code-token-number').count()==1
    assert page.locator('pre.frb-fenced .frb-code-token-null').count()==1
    assert page.locator('.frb-detail-code .frb-code-token-boolean').count()==1
    assert page.locator('.frb-detail-code .frb-code-token-string').inner_text()=='"日本語"'
    assert page.locator('.frb-detail-code img,pre.frb-fenced img').count()==0
    assert style('.frb-code-token-string')['color']!=style('.frb-code-token-boolean')['color']
    assert style('pre.frb-fenced-start')['rad']=='7px 7px 0px 0px'
    assert page.locator('pre.frb-fence-hidden').count()==6
    assert page.evaluate('editor.cm.historySize().undo')==0
    print('PASS: JSON/details/Python highlighting; unknown language fallback; safe literal HTML; unchanged source/history')
    page.evaluate('editor.setMode("source")');assert actual()==text and page.locator('.frb-code-token-string,pre.frb-fenced').count()==0
    page.evaluate('editor.setMode("live-preview")');assert actual()==text
    empty='<details open><summary>空</summary>\n</details>';source(empty);assert actual()==empty and page.locator('.frb-details-body .frb-detail-text').count()==1
    assert style('.frb-details-body .frb-detail-text')['h']>0
    assert not errors,errors
    print('PASS: source-mode isolation; no browser errors');b.close()
