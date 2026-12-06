"""Document-only GitHub Pages-style rendering; preserve source and compact editors."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re
base = Path(__file__).resolve().parent.parent
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1150,'height':850})
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    html=(base/'experiment.html').read_text(encoding='utf-8')
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
    html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
    page.set_content(html)
    page.add_style_tag(content='.frb-markdown-editor > .CodeMirror{font-size:13px;} .frb-markdown-editor{--frb-code:#ffffff;}')
    source='# 大見出し\n\n## 中見出し\n\n### 小見出し\n\n本文\n\n---\n\n```bat\npy -3.15 --version\nupdate_python_env.bat --no-build\n    indented\n```\n\n本文 `inline`\n'
    page.evaluate('s=>{editor.setValue(s);editor.blur();editor.cm.scrollTo(0,0)}',source)
    page.locator('pre.frb-rule').wait_for()
    def style(sel):
        return page.locator(sel).first.evaluate('e=>{const s=getComputedStyle(e);return {image:s.backgroundImage,size:s.backgroundSize,position:s.backgroundPosition,padding:s.paddingBottom,color:s.backgroundColor}}')
    rule=style('pre.frb-rule'); assert rule['size'].endswith('4px') and '225, 228, 232' in rule['image'],rule
    for h in (1,2):
        s=style(f'pre.frb-heading-{h}'); assert s['size'].endswith('1px') and s['position']=='50% 100%' and '234, 236, 239' in s['image'],s
    assert style('pre.frb-heading-3')['image']=='none'
    assert page.locator('pre.frb-fenced').count()==5
    for s in page.locator('pre.frb-fenced').evaluate_all('es=>es.map(e=>({image:getComputedStyle(e).backgroundImage,size:getComputedStyle(e).backgroundSize}))'):
        assert '246, 248, 250' in s['image'] and s['size'].endswith('100%'),s
    assert style('span.frb-code')['image']=='none'
    assert page.evaluate('editor.getValue()')==source and page.evaluate('editor.cm.historySize().undo')==0
    page.screenshot(path='/tmp/frb_github_style_test.png')
    page.evaluate("editor.root.dataset.theme='dark'")
    assert '48, 61, 56' in style('pre.frb-fenced')['image']
    page.evaluate("editor.root.dataset.theme='light';editor.root.classList.add('frb-markdown-compact')")
    assert style('pre.frb-heading-2')['image']=='none' and style('pre.frb-rule')['size'].endswith('1px')
    assert style('pre.frb-fenced')['image']=='none'
    page.evaluate("editor.root.classList.remove('frb-markdown-compact');editor.setMode('source')")
    assert page.locator('pre.frb-rule,pre.frb-fenced,pre.frb-heading-2').count()==0
    assert page.evaluate('editor.getValue()')==source
    assert not errors,errors
    print('PASS: major heading lines, 4px rule, independent fence background, dark mode, compact/source isolation, unchanged source')
    browser.close()
