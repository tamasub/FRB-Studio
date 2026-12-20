"""Real Chromium regression. Run with Playwright installed and CHROMIUM_PATH
pointing at an installed Chromium/Chrome executable. Uses a local fixture
with the actual Markdown Editor, CodeMirror, registry, TextBox & layout manager.
The host value-validation port is a simple stub; no user data or API writes.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, json

base = Path(__file__).resolve().parents[1]
html = (base / 'experiment.html').read_text(encoding='utf8')
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m:
              '<style>' + (base / m[1]).read_text(encoding='utf8') + '</style>' if (base / m[1]).exists() else '', html)
html = re.sub(r'<script src="([^"]+)"></script>', lambda m:
              '<script>' + (base / m[1]).read_text(encoding='utf8').replace('</script', '<\\/script') + '</script>' if (base / m[1]).exists() else '', html)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1600, 'height': 1200})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content(html)
    for script in ['../editor_contract/field_registry.js', '../editor_contract/string_field.js',
                   '../text_box/text_box.js', '../component_layout_manager/component_layout_manager.js']:
        page.add_script_tag(path=str(base / script))
    for css in ['../editor_contract/string_field.css', '../component_layout_manager/component_layout_manager.css']:
        page.add_style_tag(path=str(base / css))
    page.evaluate("""()=>{window.FRBLogosSingleItemCheck={assertValue:({value})=>value};
      editor.options.fieldComponentHost={read:()=> 'value',write(){},subscribe:()=>()=>{},check(){},onError:console.log};
      editor.cm.setOption('viewportMargin',Infinity)}""")

    def field(name, **extra):
        return '```textbox\n' + json.dumps(dict(type='text',dataPath='$.data',field=name,caption=name,size='M',**extra),
                                               ensure_ascii=False,indent=2) + '\n```'

    original = field('A') + '\n\n' + field('B') + '\n\nnormal'
    def load(raw):
        page.evaluate('v=>{editor.setValue(v);editor.blur()}', raw)
        page.locator('.frb-layout-document-handle').first.wait_for()

    def boundary():
        handle = page.locator('.frb-layout-document-handle').first
        assert handle.evaluate('e=>e.tagName==="SPAN" && e.tabIndex<0')
        handle.click(force=True)
        page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')

    def raw():
        return page.evaluate('editor.getValue()')

    def commit():
        page.evaluate('editor.commitPendingEdits()')

    load(original)
    boundary()
    assert page.evaluate('document.activeElement===editor._inlineEdit.editor.cm.getInputField()')
    page.keyboard.insert_text('最初の文章')
    page.keyboard.press('Enter')
    page.keyboard.insert_text('次の行')
    assert page.evaluate('editor._inlineEdit.editor.getValue()') == '最初の文章\n次の行'
    commit()
    assert '"text_after"' not in raw() and 'frb-markdown-flow\n最初の文章\n次の行' in raw()
    assert field('A') in raw() and field('B') in raw()
    saved=raw()
    load(saved)
    page.locator('.frb-document-markdown-run').first.click()
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    assert page.evaluate('editor._inlineEdit.editor.getValue()') == '最初の文章\n次の行'
    page.keyboard.press('Control+a')
    page.keyboard.press('Backspace')
    commit()
    assert 'frb-markdown-flow' not in raw() and field('A') in raw() and field('B') in raw()
    print('PASS: native caret, Markdown insertion, Enter, reopen, remove empty run',flush=True)

    load(original)
    boundary()
    page.keyboard.press('Enter')
    assert '"break_after": true' in raw()
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    page.keyboard.press('Delete')
    assert '"break_after"' not in raw()
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    commit()
    print('PASS: empty document position Enter/Delete without fake focus',flush=True)

    legacy=field('A',text_after='aaaa\n\n',break_after=True)+'\n\n'+field('B')
    load(legacy)
    assert '"text_after"' not in raw() and 'aaaa\n\n' in raw()
    assert 'frb-markdown-flow break-after' in raw()
    assert not errors,errors
    print('PASS: legacy migration',flush=True)
    browser.close()
